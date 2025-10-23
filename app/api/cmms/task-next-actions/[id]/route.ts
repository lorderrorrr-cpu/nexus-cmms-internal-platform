import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import {
    taskNextActions,
    taskStatusAuditLog
} from '@/db/schema/cmms';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';

const updateTaskNextActionSchema = z.object({
    actionTitle: z.string().max(255).optional(),
    actionDescription: z.string().optional(),
    priority: z.enum(['critical', 'high', 'medium', 'low']).optional(),
    targetUserId: z.string().uuid().optional(),
    dueDate: z.string().datetime().optional(),
    isCompleted: z.boolean().optional(),
    metadata: z.record(z.any()).optional(),
});

// GET single task next action
export async function GET(
    request: NextRequest,
    { params }: { params: { id: string } }
) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const nextAction = await db
            .select()
            .from(taskNextActions)
            .where(eq(taskNextActions.id, params.id))
            .limit(1);

        if (!nextAction.length) {
            return NextResponse.json({ error: 'Task next action not found' }, { status: 404 });
        }

        return NextResponse.json(nextAction[0]);
    } catch (error) {
        console.error('Error fetching task next action:', error);
        return NextResponse.json(
            { error: 'Failed to fetch task next action' },
            { status: 500 }
        );
    }
}

// PUT update task next action
export async function PUT(
    request: NextRequest,
    { params }: { params: { id: string } }
) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // Check if the next action exists
        const existingNextAction = await db
            .select()
            .from(taskNextActions)
            .where(eq(taskNextActions.id, params.id))
            .limit(1);

        if (!existingNextAction.length) {
            return NextResponse.json({ error: 'Task next action not found' }, { status: 404 });
        }

        const body = await request.json();
        const validatedData = updateTaskNextActionSchema.parse(body);

        // Handle completion specifically
        const updateData: any = { ...validatedData };
        if (validatedData.isCompleted === true && !existingNextAction[0].isCompleted) {
            updateData.completedAt = new Date();
            updateData.completedBy = currentUser.id;
        } else if (validatedData.isCompleted === false && existingNextAction[0].isCompleted) {
            updateData.completedAt = null;
            updateData.completedBy = null;
        }

        updateData.dueDate = validatedData.dueDate ? new Date(validatedData.dueDate) : undefined;

        // Track changes for audit log
        const changes: any[] = [];
        const current = existingNextAction[0];

        if (validatedData.isCompleted !== undefined && validatedData.isCompleted !== current.isCompleted) {
            changes.push({
                field: 'isCompleted',
                oldValue: current.isCompleted,
                newValue: validatedData.isCompleted,
            });
        }

        if (validatedData.priority && validatedData.priority !== current.priority) {
            changes.push({
                field: 'priority',
                oldValue: current.priority,
                newValue: validatedData.priority,
            });
        }

        // Update the next action
        const [updatedNextAction] = await db
            .update(taskNextActions)
            .set({
                ...updateData,
                updatedAt: new Date(),
            })
            .where(eq(taskNextActions.id, params.id))
            .returning();

        // Create audit log entries for all changes
        for (const change of changes) {
            await db.insert(taskStatusAuditLog).values({
                taskId: current.taskId,
                entityType: 'task_next_action',
                entityId: params.id,
                field: change.field,
                oldValue: change.oldValue?.toString(),
                newValue: change.newValue?.toString(),
                changeReason: 'Task next action updated',
                changeType: 'manual',
                userId: currentUser.id,
                ipAddress: request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown',
                userAgent: request.headers.get('user-agent') || 'unknown',
                metadata: {
                    allUpdates: validatedData,
                    actionType: current.actionType,
                },
            });
        }

        return NextResponse.json(updatedNextAction);
    } catch (error) {
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: 'Validation failed', details: error.errors },
                { status: 400 }
            );
        }

        console.error('Error updating task next action:', error);
        return NextResponse.json(
            { error: 'Failed to update task next action' },
            { status: 500 }
        );
    }
}

// DELETE task next action
export async function DELETE(
    request: NextRequest,
    { params }: { params: { id: string } }
) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // Check if the next action exists
        const existingNextAction = await db
            .select()
            .from(taskNextActions)
            .where(eq(taskNextActions.id, params.id))
            .limit(1);

        if (!existingNextAction.length) {
            return NextResponse.json({ error: 'Task next action not found' }, { status: 404 });
        }

        // Delete the next action
        await db.delete(taskNextActions).where(eq(taskNextActions.id, params.id));

        // Create audit log entry
        await db.insert(taskStatusAuditLog).values({
            taskId: existingNextAction[0].taskId,
            entityType: 'task_next_action',
            entityId: params.id,
            field: 'next_action_deleted',
            oldValue: JSON.stringify(existingNextAction[0]),
            newValue: null,
            changeReason: 'Task next action deleted',
            changeType: 'manual',
            userId: currentUser.id,
            ipAddress: request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown',
            userAgent: request.headers.get('user-agent') || 'unknown',
        });

        return NextResponse.json({ message: 'Task next action deleted successfully' });
    } catch (error) {
        console.error('Error deleting task next action:', error);
        return NextResponse.json(
            { error: 'Failed to delete task next action' },
            { status: 500 }
        );
    }
}

// POST complete next action (shortcut for marking as completed)
export async function POST(
    request: NextRequest,
    { params }: { params: { id: string } }
) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // Check if the next action exists
        const existingNextAction = await db
            .select()
            .from(taskNextActions)
            .where(eq(taskNextActions.id, params.id))
            .limit(1);

        if (!existingNextAction.length) {
            return NextResponse.json({ error: 'Task next action not found' }, { status: 404 });
        }

        if (existingNextAction[0].isCompleted) {
            return NextResponse.json(
                { error: 'Next action is already completed' },
                { status: 400 }
            );
        }

        // Mark as completed
        const [completedAction] = await db
            .update(taskNextActions)
            .set({
                isCompleted: true,
                completedAt: new Date(),
                completedBy: currentUser.id,
                updatedAt: new Date(),
            })
            .where(eq(taskNextActions.id, params.id))
            .returning();

        // Create audit log entry
        await db.insert(taskStatusAuditLog).values({
            taskId: existingNextAction[0].taskId,
            entityType: 'task_next_action',
            entityId: params.id,
            field: 'action_completed',
            oldValue: 'false',
            newValue: 'true',
            changeReason: 'Next action marked as completed',
            changeType: 'manual',
            userId: currentUser.id,
            ipAddress: request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown',
            userAgent: request.headers.get('user-agent') || 'unknown',
            metadata: {
                actionType: existingNextAction[0].actionType,
                completedAt: completedAction.completedAt,
            },
        });

        return NextResponse.json({
            message: 'Next action completed successfully',
            action: completedAction,
        });
    } catch (error) {
        console.error('Error completing next action:', error);
        return NextResponse.json(
            { error: 'Failed to complete next action' },
            { status: 500 }
        );
    }
}