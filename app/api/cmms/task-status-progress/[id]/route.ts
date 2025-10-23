import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { taskStatusProgress, taskStatusAuditLog } from '@/db/schema/cmms';
import { eq, and } from 'drizzle-orm';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';

const updateTaskStatusProgressSchema = z.object({
    status: z.enum(['pending', 'in_progress', 'completed', 'blocked', 'cancelled']).optional(),
    completionPercentage: z.number().min(0).max(100).optional(),
    milestone: z.string().max(255).optional(),
    milestoneDescription: z.string().optional(),
    estimatedCompletionDate: z.string().datetime().optional(),
    actualCompletionDate: z.string().datetime().optional(),
    notes: z.string().optional(),
    metadata: z.record(z.any()).optional(),
});

// GET single task status progress entry
export async function GET(
    request: NextRequest,
    { params }: { params: { id: string } }
) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const progressEntry = await db
            .select()
            .from(taskStatusProgress)
            .where(eq(taskStatusProgress.id, params.id))
            .limit(1);

        if (!progressEntry.length) {
            return NextResponse.json({ error: 'Task status progress not found' }, { status: 404 });
        }

        return NextResponse.json(progressEntry[0]);
    } catch (error) {
        console.error('Error fetching task status progress:', error);
        return NextResponse.json(
            { error: 'Failed to fetch task status progress' },
            { status: 500 }
        );
    }
}

// PUT update task status progress entry
export async function PUT(
    request: NextRequest,
    { params }: { params: { id: string } }
) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // Check if the entry exists
        const existingEntry = await db
            .select()
            .from(taskStatusProgress)
            .where(eq(taskStatusProgress.id, params.id))
            .limit(1);

        if (!existingEntry.length) {
            return NextResponse.json({ error: 'Task status progress not found' }, { status: 404 });
        }

        const body = await request.json();
        const validatedData = updateTaskStatusProgressSchema.parse(body);

        // Track changes for audit log
        const changes: any[] = [];
        const current = existingEntry[0];

        if (validatedData.status && validatedData.status !== current.status) {
            changes.push({
                field: 'status',
                oldValue: current.status,
                newValue: validatedData.status,
            });
        }

        if (validatedData.completionPercentage !== undefined && validatedData.completionPercentage !== current.completionPercentage) {
            changes.push({
                field: 'completionPercentage',
                oldValue: current.completionPercentage,
                newValue: validatedData.completionPercentage,
            });
        }

        if (validatedData.milestone !== undefined && validatedData.milestone !== current.milestone) {
            changes.push({
                field: 'milestone',
                oldValue: current.milestone,
                newValue: validatedData.milestone,
            });
        }

        // Update the status progress entry
        const [updatedProgress] = await db
            .update(taskStatusProgress)
            .set({
                ...validatedData,
                updatedAt: new Date(),
                updatedBy: currentUser.id,
                estimatedCompletionDate: validatedData.estimatedCompletionDate ? new Date(validatedData.estimatedCompletionDate) : undefined,
                actualCompletionDate: validatedData.actualCompletionDate ? new Date(validatedData.actualCompletionDate) : undefined,
            })
            .where(eq(taskStatusProgress.id, params.id))
            .returning();

        // Create audit log entries for all changes
        for (const change of changes) {
            await db.insert(taskStatusAuditLog).values({
                taskId: current.taskId,
                entityType: 'task_status_progress',
                entityId: params.id,
                field: change.field,
                oldValue: change.oldValue,
                newValue: change.newValue,
                changeReason: 'Task status progress updated',
                changeType: 'manual',
                userId: currentUser.id,
                ipAddress: request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown',
                userAgent: request.headers.get('user-agent') || 'unknown',
                metadata: {
                    allUpdates: validatedData,
                },
            });
        }

        return NextResponse.json(updatedProgress);
    } catch (error) {
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: 'Validation failed', details: error.errors },
                { status: 400 }
            );
        }

        console.error('Error updating task status progress:', error);
        return NextResponse.json(
            { error: 'Failed to update task status progress' },
            { status: 500 }
        );
    }
}

// DELETE task status progress entry
export async function DELETE(
    request: NextRequest,
    { params }: { params: { id: string } }
) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // Check if the entry exists
        const existingEntry = await db
            .select()
            .from(taskStatusProgress)
            .where(eq(taskStatusProgress.id, params.id))
            .limit(1);

        if (!existingEntry.length) {
            return NextResponse.json({ error: 'Task status progress not found' }, { status: 404 });
        }

        // Delete the status progress entry
        await db.delete(taskStatusProgress).where(eq(taskStatusProgress.id, params.id));

        // Create audit log entry
        await db.insert(taskStatusAuditLog).values({
            taskId: existingEntry[0].taskId,
            entityType: 'task_status_progress',
            entityId: params.id,
            field: 'deleted',
            oldValue: JSON.stringify(existingEntry[0]),
            newValue: null,
            changeReason: 'Task status progress deleted',
            changeType: 'manual',
            userId: currentUser.id,
            ipAddress: request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown',
            userAgent: request.headers.get('user-agent') || 'unknown',
        });

        return NextResponse.json({ message: 'Task status progress deleted successfully' });
    } catch (error) {
        console.error('Error deleting task status progress:', error);
        return NextResponse.json(
            { error: 'Failed to delete task status progress' },
            { status: 500 }
        );
    }
}