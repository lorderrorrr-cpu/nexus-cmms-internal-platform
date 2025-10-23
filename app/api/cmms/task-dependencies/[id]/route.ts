import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { taskDependencies, taskStatusAuditLog } from '@/db/schema/cmms';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';

const updateTaskDependencySchema = z.object({
    dependencyType: z.enum(['finish_to_start', 'start_to_start', 'finish_to_finish', 'start_to_finish']).optional(),
    description: z.string().optional(),
    isActive: z.boolean().optional(),
});

// GET single task dependency
export async function GET(
    request: NextRequest,
    { params }: { params: { id: string } }
) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const dependency = await db
            .select()
            .from(taskDependencies)
            .where(eq(taskDependencies.id, params.id))
            .limit(1);

        if (!dependency.length) {
            return NextResponse.json({ error: 'Task dependency not found' }, { status: 404 });
        }

        return NextResponse.json(dependency[0]);
    } catch (error) {
        console.error('Error fetching task dependency:', error);
        return NextResponse.json(
            { error: 'Failed to fetch task dependency' },
            { status: 500 }
        );
    }
}

// PUT update task dependency
export async function PUT(
    request: NextRequest,
    { params }: { params: { id: string } }
) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // Check if the dependency exists
        const existingDependency = await db
            .select()
            .from(taskDependencies)
            .where(eq(taskDependencies.id, params.id))
            .limit(1);

        if (!existingDependency.length) {
            return NextResponse.json({ error: 'Task dependency not found' }, { status: 404 });
        }

        const body = await request.json();
        const validatedData = updateTaskDependencySchema.parse(body);

        // Track changes for audit log
        const changes: any[] = [];
        const current = existingDependency[0];

        if (validatedData.dependencyType && validatedData.dependencyType !== current.dependencyType) {
            changes.push({
                field: 'dependencyType',
                oldValue: current.dependencyType,
                newValue: validatedData.dependencyType,
            });
        }

        if (validatedData.isActive !== undefined && validatedData.isActive !== current.isActive) {
            changes.push({
                field: 'isActive',
                oldValue: current.isActive,
                newValue: validatedData.isActive,
            });
        }

        // Update the dependency
        const [updatedDependency] = await db
            .update(taskDependencies)
            .set(validatedData)
            .where(eq(taskDependencies.id, params.id))
            .returning();

        // Create audit log entries for all changes
        for (const change of changes) {
            await db.insert(taskStatusAuditLog).values({
                taskId: current.taskId,
                entityType: 'task_dependency',
                entityId: params.id,
                field: change.field,
                oldValue: change.oldValue?.toString(),
                newValue: change.newValue?.toString(),
                changeReason: 'Task dependency updated',
                changeType: 'manual',
                userId: currentUser.id,
                ipAddress: request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown',
                userAgent: request.headers.get('user-agent') || 'unknown',
                metadata: {
                    allUpdates: validatedData,
                    dependsOnTaskId: current.dependsOnTaskId,
                },
            });
        }

        return NextResponse.json(updatedDependency);
    } catch (error) {
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: 'Validation failed', details: error.errors },
                { status: 400 }
            );
        }

        console.error('Error updating task dependency:', error);
        return NextResponse.json(
            { error: 'Failed to update task dependency' },
            { status: 500 }
        );
    }
}

// DELETE task dependency
export async function DELETE(
    request: NextRequest,
    { params }: { params: { id: string } }
) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // Check if the dependency exists
        const existingDependency = await db
            .select()
            .from(taskDependencies)
            .where(eq(taskDependencies.id, params.id))
            .limit(1);

        if (!existingDependency.length) {
            return NextResponse.json({ error: 'Task dependency not found' }, { status: 404 });
        }

        // Delete the dependency
        await db.delete(taskDependencies).where(eq(taskDependencies.id, params.id));

        // Create audit log entry
        await db.insert(taskStatusAuditLog).values({
            taskId: existingDependency[0].taskId,
            entityType: 'task_dependency',
            entityId: params.id,
            field: 'dependency_deleted',
            oldValue: JSON.stringify(existingDependency[0]),
            newValue: null,
            changeReason: 'Task dependency deleted',
            changeType: 'manual',
            userId: currentUser.id,
            ipAddress: request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown',
            userAgent: request.headers.get('user-agent') || 'unknown',
        });

        return NextResponse.json({ message: 'Task dependency deleted successfully' });
    } catch (error) {
        console.error('Error deleting task dependency:', error);
        return NextResponse.json(
            { error: 'Failed to delete task dependency' },
            { status: 500 }
        );
    }
}