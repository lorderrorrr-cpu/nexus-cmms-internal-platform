import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { taskDependencies, tickets, taskStatusAuditLog } from '@/db/schema/cmms';
import { eq, and, or } from 'drizzle-orm';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';

// Validation schemas
const createTaskDependencySchema = z.object({
    taskId: z.string().uuid(),
    dependsOnTaskId: z.string().uuid(),
    dependencyType: z.enum(['finish_to_start', 'start_to_start', 'finish_to_finish', 'start_to_finish']).default('finish_to_start'),
    description: z.string().optional(),
});

const updateTaskDependencySchema = z.object({
    dependencyType: z.enum(['finish_to_start', 'start_to_start', 'finish_to_finish', 'start_to_finish']).optional(),
    description: z.string().optional(),
    isActive: z.boolean().optional(),
});

// GET all task dependencies
export async function GET(request: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { searchParams } = new URL(request.url);
        const taskId = searchParams.get('taskId');
        const dependsOnTaskId = searchParams.get('dependsOnTaskId');
        const isActive = searchParams.get('isActive');

        let whereConditions = [];

        if (taskId) {
            whereConditions.push(eq(taskDependencies.taskId, taskId));
        }

        if (dependsOnTaskId) {
            whereConditions.push(eq(taskDependencies.dependsOnTaskId, dependsOnTaskId));
        }

        if (isActive !== null) {
            whereConditions.push(eq(taskDependencies.isActive, isActive === 'true'));
        }

        const dependencies = await db
            .select({
                id: taskDependencies.id,
                taskId: taskDependencies.taskId,
                dependsOnTaskId: taskDependencies.dependsOnTaskId,
                dependencyType: taskDependencies.dependencyType,
                description: taskDependencies.description,
                isActive: taskDependencies.isActive,
                createdAt: taskDependencies.createdAt,
                createdBy: taskDependencies.createdBy,
            })
            .from(taskDependencies)
            .where(whereConditions.length > 0 ? and(...whereConditions) : undefined)
            .orderBy(taskDependencies.createdAt);

        return NextResponse.json(dependencies);
    } catch (error) {
        console.error('Error fetching task dependencies:', error);
        return NextResponse.json(
            { error: 'Failed to fetch task dependencies' },
            { status: 500 }
        );
    }
}

// POST create new task dependency
export async function POST(request: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json();
        const validatedData = createTaskDependencySchema.parse(body);

        // Check for circular dependencies
        if (validatedData.taskId === validatedData.dependsOnTaskId) {
            return NextResponse.json(
                { error: 'Task cannot depend on itself' },
                { status: 400 }
            );
        }

        // Check if both tasks exist
        const [task, dependsOnTask] = await Promise.all([
            db.select().from(tickets).where(eq(tickets.id, validatedData.taskId)).limit(1),
            db.select().from(tickets).where(eq(tickets.id, validatedData.dependsOnTaskId)).limit(1),
        ]);

        if (!task.length) {
            return NextResponse.json(
                { error: 'Task not found' },
                { status: 404 }
            );
        }

        if (!dependsOnTask.length) {
            return NextResponse.json(
                { error: 'Dependent task not found' },
                { status: 404 }
            );
        }

        // Check if dependency already exists
        const existingDependency = await db
            .select()
            .from(taskDependencies)
            .where(
                and(
                    eq(taskDependencies.taskId, validatedData.taskId),
                    eq(taskDependencies.dependsOnTaskId, validatedData.dependsOnTaskId),
                    eq(taskDependencies.isActive, true)
                )
            )
            .limit(1);

        if (existingDependency.length) {
            return NextResponse.json(
                { error: 'Dependency already exists' },
                { status: 409 }
            );
        }

        // Create the dependency
        const [newDependency] = await db
            .insert(taskDependencies)
            .values({
                ...validatedData,
                createdBy: currentUser.id,
            })
            .returning();

        // Create audit log entry
        await db.insert(taskStatusAuditLog).values({
            taskId: validatedData.taskId,
            entityType: 'task_dependency',
            entityId: newDependency.id,
            field: 'dependency_created',
            oldValue: null,
            newValue: JSON.stringify({
                dependsOnTaskId: validatedData.dependsOnTaskId,
                dependencyType: validatedData.dependencyType,
            }),
            changeReason: 'Task dependency created',
            changeType: 'manual',
            userId: currentUser.id,
            ipAddress: request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown',
            userAgent: request.headers.get('user-agent') || 'unknown',
            metadata: {
                dependsOnTaskId: validatedData.dependsOnTaskId,
                dependencyType: validatedData.dependencyType,
                description: validatedData.description,
            },
        });

        return NextResponse.json(newDependency, { status: 201 });
    } catch (error) {
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: 'Validation failed', details: error.errors },
                { status: 400 }
            );
        }

        console.error('Error creating task dependency:', error);
        return NextResponse.json(
            { error: 'Failed to create task dependency' },
            { status: 500 }
        );
    }
}

// DELETE bulk delete task dependencies (for cleanup)
export async function DELETE(request: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { searchParams } = new URL(request.url);
        const taskId = searchParams.get('taskId');
        const dependsOnTaskId = searchParams.get('dependsOnTaskId');

        if (!taskId && !dependsOnTaskId) {
            return NextResponse.json(
                { error: 'Must provide taskId or dependsOnTaskId for deletion' },
                { status: 400 }
            );
        }

        let whereConditions = [];

        if (taskId) {
            whereConditions.push(
                or(
                    eq(taskDependencies.taskId, taskId),
                    eq(taskDependencies.dependsOnTaskId, taskId)
                )
            );
        }

        if (dependsOnTaskId) {
            whereConditions.push(
                or(
                    eq(taskDependencies.taskId, dependsOnTaskId),
                    eq(taskDependencies.dependsOnTaskId, dependsOnTaskId)
                )
            );
        }

        const deletedDependencies = await db
            .delete(taskDependencies)
            .where(and(...whereConditions))
            .returning();

        // Create audit log entries
        for (const dependency of deletedDependencies) {
            await db.insert(taskStatusAuditLog).values({
                taskId: dependency.taskId,
                entityType: 'task_dependency',
                entityId: dependency.id,
                field: 'dependency_deleted',
                oldValue: JSON.stringify(dependency),
                newValue: null,
                changeReason: 'Task dependency deleted',
                changeType: 'manual',
                userId: currentUser.id,
                ipAddress: request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown',
                userAgent: request.headers.get('user-agent') || 'unknown',
            });
        }

        return NextResponse.json({
            message: `Deleted ${deletedDependencies.length} task dependencies`,
            deletedCount: deletedDependencies.length,
        });
    } catch (error) {
        console.error('Error deleting task dependencies:', error);
        return NextResponse.json(
            { error: 'Failed to delete task dependencies' },
            { status: 500 }
        );
    }
}