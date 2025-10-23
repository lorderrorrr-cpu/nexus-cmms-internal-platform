import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { taskStatusProgress, taskStatusAuditLog } from '@/db/schema/cmms';
import { eq, desc, and } from 'drizzle-orm';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';

// Validation schemas
const createTaskStatusProgressSchema = z.object({
    taskId: z.string().uuid(),
    status: z.enum(['pending', 'in_progress', 'completed', 'blocked', 'cancelled']),
    previousStatus: z.enum(['pending', 'in_progress', 'completed', 'blocked', 'cancelled']).optional(),
    completionPercentage: z.number().min(0).max(100).default(0),
    milestone: z.string().max(255).optional(),
    milestoneDescription: z.string().optional(),
    estimatedCompletionDate: z.string().datetime().optional(),
    notes: z.string().optional(),
    metadata: z.record(z.any()).optional(),
});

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

// GET all task status progress entries
export async function GET(request: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { searchParams } = new URL(request.url);
        const taskId = searchParams.get('taskId');
        const status = searchParams.get('status');

        let whereConditions = [];

        if (taskId) {
            whereConditions.push(eq(taskStatusProgress.taskId, taskId));
        }

        if (status) {
            whereConditions.push(eq(taskStatusProgress.status, status as any));
        }

        const progressEntries = await db
            .select()
            .from(taskStatusProgress)
            .where(whereConditions.length > 0 ? and(...whereConditions) : undefined)
            .orderBy(desc(taskStatusProgress.createdAt));

        return NextResponse.json(progressEntries);
    } catch (error) {
        console.error('Error fetching task status progress:', error);
        return NextResponse.json(
            { error: 'Failed to fetch task status progress' },
            { status: 500 }
        );
    }
}

// POST create new task status progress entry
export async function POST(request: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json();
        const validatedData = createTaskStatusProgressSchema.parse(body);

        // Create the status progress entry
        const [newProgress] = await db
            .insert(taskStatusProgress)
            .values({
                ...validatedData,
                updatedBy: currentUser.id,
                estimatedCompletionDate: validatedData.estimatedCompletionDate ? new Date(validatedData.estimatedCompletionDate) : undefined,
            })
            .returning();

        // Create audit log entry
        await db.insert(taskStatusAuditLog).values({
            taskId: validatedData.taskId,
            entityType: 'task_status_progress',
            entityId: newProgress.id,
            field: 'status',
            oldValue: validatedData.previousStatus || null,
            newValue: validatedData.status,
            changeReason: 'Task status progress created',
            changeType: 'manual',
            userId: currentUser.id,
            ipAddress: request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown',
            userAgent: request.headers.get('user-agent') || 'unknown',
            metadata: {
                completionPercentage: validatedData.completionPercentage,
                milestone: validatedData.milestone,
            },
        });

        return NextResponse.json(newProgress, { status: 201 });
    } catch (error) {
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: 'Validation failed', details: error.errors },
                { status: 400 }
            );
        }

        console.error('Error creating task status progress:', error);
        return NextResponse.json(
            { error: 'Failed to create task status progress' },
            { status: 500 }
        );
    }
}