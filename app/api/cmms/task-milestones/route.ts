import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import {
    taskMilestones,
    tickets,
    taskStatusAuditLog,
    taskDependencies
} from '@/db/schema/cmms';
import { eq, and, desc } from 'drizzle-orm';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';

// Validation schemas
const createTaskMilestoneSchema = z.object({
    taskId: z.string().uuid(),
    name: z.string().max(255),
    description: z.string().optional(),
    targetDate: z.string().datetime(),
    status: z.enum(['not_started', 'in_progress', 'waiting_validation', 'validated', 'failed']).default('not_started'),
    completionPercentage: z.number().min(0).max(100).default(0),
    deliverables: z.array(z.object({
        id: z.string(),
        name: z.string(),
        required: z.boolean().default(true),
        completed: z.boolean().default(false),
        description: z.string().optional(),
    })).optional(),
    isCritical: z.boolean().default(false),
    sequence: z.number().min(1).default(1),
    dependencies: z.array(z.string().uuid()).optional(),
});

const updateTaskMilestoneSchema = z.object({
    name: z.string().max(255).optional(),
    description: z.string().optional(),
    targetDate: z.string().datetime().optional(),
    actualDate: z.string().datetime().optional(),
    status: z.enum(['not_started', 'in_progress', 'waiting_validation', 'validated', 'failed']).optional(),
    completionPercentage: z.number().min(0).max(100).optional(),
    deliverables: z.array(z.object({
        id: z.string(),
        name: z.string(),
        required: z.boolean(),
        completed: z.boolean(),
        description: z.string().optional(),
    })).optional(),
    isCritical: z.boolean().optional(),
    sequence: z.number().min(1).optional(),
    dependencies: z.array(z.string().uuid()).optional(),
});

// GET all task milestones
export async function GET(request: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { searchParams } = new URL(request.url);
        const taskId = searchParams.get('taskId');
        const status = searchParams.get('status');
        const isCritical = searchParams.get('isCritical');
        const overdue = searchParams.get('overdue');

        let whereConditions = [];

        if (taskId) {
            whereConditions.push(eq(taskMilestones.taskId, taskId));
        }

        if (status) {
            whereConditions.push(eq(taskMilestones.status, status as any));
        }

        if (isCritical !== null) {
            whereConditions.push(eq(taskMilestones.isCritical, isCritical === 'true'));
        }

        const milestones = await db
            .select({
                id: taskMilestones.id,
                taskId: taskMilestones.taskId,
                name: taskMilestones.name,
                description: taskMilestones.description,
                targetDate: taskMilestones.targetDate,
                actualDate: taskMilestones.actualDate,
                status: taskMilestones.status,
                completionPercentage: taskMilestones.completionPercentage,
                deliverables: taskMilestones.deliverables,
                isCritical: taskMilestones.isCritical,
                sequence: taskMilestones.sequence,
                dependencies: taskMilestones.dependencies,
                completedBy: taskMilestones.completedBy,
                createdAt: taskMilestones.createdAt,
                updatedAt: taskMilestones.updatedAt,
            })
            .from(taskMilestones)
            .where(whereConditions.length > 0 ? and(...whereConditions) : undefined)
            .orderBy(taskMilestones.sequence, taskMilestones.targetDate);

        // Filter overdue milestones if requested
        let filteredMilestones = milestones;
        if (overdue === 'true') {
            const now = new Date();
            filteredMilestones = milestones.filter(milestone => {
                const targetDate = new Date(milestone.targetDate);
                return targetDate < now && !['validated', 'failed'].includes(milestone.status);
            });
        }

        // Calculate additional metrics
        const milestonesWithMetrics = filteredMilestones.map(milestone => {
            const targetDate = new Date(milestone.targetDate);
            const now = new Date();
            const daysRemaining = Math.ceil((targetDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
            const isOverdue = daysRemaining < 0 && !['validated', 'failed'].includes(milestone.status);

            // Check deliverables completion
            let deliverablesCompleted = 0;
            let totalDeliverables = 0;
            if (milestone.deliverables && Array.isArray(milestone.deliverables)) {
                totalDeliverables = milestone.deliverables.length;
                deliverablesCompleted = milestone.deliverables.filter((d: any) => d.completed).length;
            }

            return {
                ...milestone,
                metrics: {
                    daysRemaining,
                    isOverdue,
                    deliverablesCompleted,
                    totalDeliverables,
                    deliverablesCompletionRate: totalDeliverables > 0 ? (deliverablesCompleted / totalDeliverables) * 100 : 100,
                },
            };
        });

        return NextResponse.json(milestonesWithMetrics);
    } catch (error) {
        console.error('Error fetching task milestones:', error);
        return NextResponse.json(
            { error: 'Failed to fetch task milestones' },
            { status: 500 }
        );
    }
}

// POST create new task milestone
export async function POST(request: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json();
        const validatedData = createTaskMilestoneSchema.parse(body);

        // Check if the task exists
        const task = await db
            .select()
            .from(tickets)
            .where(eq(tickets.id, validatedData.taskId))
            .limit(1);

        if (!task.length) {
            return NextResponse.json(
                { error: 'Task not found' },
                { status: 404 }
            );
        }

        // Validate milestone dependencies if provided
        if (validatedData.dependencies && validatedData.dependencies.length > 0) {
            const existingMilestones = await db
                .select({ id: taskMilestones.id })
                .from(taskMilestones)
                .where(and(
                    eq(taskMilestones.taskId, validatedData.taskId),
                    inArray(taskMilestones.id, validatedData.dependencies)
                ));

            if (existingMilestones.length !== validatedData.dependencies.length) {
                return NextResponse.json(
                    { error: 'One or more milestone dependencies not found' },
                    { status: 404 }
                );
            }
        }

        // Create the milestone
        const [newMilestone] = await db
            .insert(taskMilestones)
            .values({
                ...validatedData,
                targetDate: new Date(validatedData.targetDate),
                updatedBy: currentUser.id,
            })
            .returning();

        // Create audit log entry
        await db.insert(taskStatusAuditLog).values({
            taskId: validatedData.taskId,
            entityType: 'task_milestone',
            entityId: newMilestone.id,
            field: 'milestone_created',
            oldValue: null,
            newValue: JSON.stringify({
                name: validatedData.name,
                targetDate: validatedData.targetDate,
                sequence: validatedData.sequence,
                isCritical: validatedData.isCritical,
            }),
            changeReason: 'Task milestone created',
            changeType: 'manual',
            userId: currentUser.id,
            ipAddress: request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown',
            userAgent: request.headers.get('user-agent') || 'unknown',
            metadata: {
                milestoneName: validatedData.name,
                sequence: validatedData.sequence,
                isCritical: validatedData.isCritical,
                dependencies: validatedData.dependencies,
            },
        });

        return NextResponse.json(newMilestone, { status: 201 });
    } catch (error) {
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: 'Validation failed', details: error.errors },
                { status: 400 }
            );
        }

        console.error('Error creating task milestone:', error);
        return NextResponse.json(
            { error: 'Failed to create task milestone' },
            { status: 500 }
        );
    }
}

// POST bulk update milestones or update milestone sequence
export async function PUT(request: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json();
        const { operation, data } = body;

        if (operation === 'update_sequence') {
            const { taskId, milestones } = data;

            if (!taskId || !Array.isArray(milestones)) {
                return NextResponse.json(
                    { error: 'Task ID and milestones array are required' },
                    { status: 400 }
                );
            }

            const updatedMilestones = [];

            for (const milestone of milestones) {
                const { id, sequence } = milestone;

                const [updated] = await db
                    .update(taskMilestones)
                    .set({
                        sequence,
                        updatedAt: new Date(),
                        updatedBy: currentUser.id,
                    })
                    .where(and(
                        eq(taskMilestones.id, id),
                        eq(taskMilestones.taskId, taskId)
                    ))
                    .returning();

                updatedMilestones.push(updated);
            }

            // Create audit log entry
            await db.insert(taskStatusAuditLog).values({
                taskId: taskId,
                entityType: 'task_milestone',
                entityId: taskId, // Using taskId as entityId for bulk operations
                field: 'milestone_sequence_updated',
                oldValue: 'previous_sequence',
                newValue: JSON.stringify(milestones.map(m => ({ id: m.id, sequence: m.sequence }))),
                changeReason: 'Milestone sequence reordered',
                changeType: 'manual',
                userId: currentUser.id,
                ipAddress: request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown',
                userAgent: request.headers.get('user-agent') || 'unknown',
                metadata: {
                    bulkUpdate: true,
                    milestonesUpdated: milestones.length,
                },
            });

            return NextResponse.json({
                message: `Updated sequence for ${updatedMilestones.length} milestones`,
                milestones: updatedMilestones,
            });
        }

        if (operation === 'bulk_update') {
            const { milestoneIds, updates } = data;

            if (!Array.isArray(milestoneIds) || !updates) {
                return NextResponse.json(
                    { error: 'Milestone IDs array and updates are required' },
                    { status: 400 }
                );
            }

            const updateData = { ...updates };
            if (updateData.targetDate) {
                updateData.targetDate = new Date(updateData.targetDate);
            }
            if (updateData.actualDate) {
                updateData.actualDate = new Date(updateData.actualDate);
            }

            const [updatedMilestones] = await db
                .update(taskMilestones)
                .set({
                    ...updateData,
                    updatedAt: new Date(),
                    updatedBy: currentUser.id,
                })
                .where(inArray(taskMilestones.id, milestoneIds))
                .returning();

            // Create audit log entry
            await db.insert(taskStatusAuditLog).values({
                taskId: updatedMilestones[0]?.taskId || 'unknown',
                entityType: 'task_milestone',
                entityId: milestoneIds[0], // Use first milestone ID as representative
                field: 'milestone_bulk_updated',
                oldValue: 'previous_values',
                newValue: JSON.stringify(updates),
                changeReason: 'Bulk milestone update',
                changeType: 'manual',
                userId: currentUser.id,
                ipAddress: request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown',
                userAgent: request.headers.get('user-agent') || 'unknown',
                metadata: {
                    bulkUpdate: true,
                    milestonesUpdated: updatedMilestones.length,
                    updates,
                },
            });

            return NextResponse.json({
                message: `Updated ${updatedMilestones.length} milestones`,
                milestones: updatedMilestones,
            });
        }

        return NextResponse.json(
            { error: 'Invalid operation. Use update_sequence or bulk_update.' },
            { status: 400 }
        );
    } catch (error) {
        console.error('Error bulk updating milestones:', error);
        return NextResponse.json(
            { error: 'Failed to bulk update milestones' },
            { status: 500 }
        );
    }
}

// POST complete milestone with deliverables validation
export async function POST(request: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json();
        const { milestoneId, deliverables, completionNotes, status = 'validated' } = body;

        if (!milestoneId) {
            return NextResponse.json(
                { error: 'Milestone ID is required' },
                { status: 400 }
            );
        }

        // Get the milestone
        const milestone = await db
            .select()
            .from(taskMilestones)
            .where(eq(taskMilestones.id, milestoneId))
            .limit(1);

        if (!milestone.length) {
            return NextResponse.json(
                { error: 'Milestone not found' },
                { status: 404 }
            );
        }

        const currentMilestone = milestone[0];

        // Validate deliverables if provided
        let validationPassed = true;
        let validationResults = [];

        if (deliverables && Array.isArray(deliverables)) {
            const requiredDeliverables = deliverables.filter(d => d.required);
            const completedRequired = requiredDeliverables.filter(d => d.completed);

            if (completedRequired.length !== requiredDeliverables.length) {
                validationPassed = false;
                status = 'waiting_validation';
            }

            validationResults = deliverables.map(d => ({
                id: d.id,
                name: d.name,
                required: d.required,
                completed: d.completed,
                notes: d.notes,
            }));
        }

        // Update the milestone
        const [updatedMilestone] = await db
            .update(taskMilestones)
            .set({
                status,
                actualDate: new Date(),
                completionPercentage: validationPassed ? 100 : currentMilestone.completionPercentage,
                deliverables: deliverables || currentMilestone.deliverables,
                completedBy: currentUser.id,
                updatedAt: new Date(),
                updatedBy: currentUser.id,
            })
            .where(eq(taskMilestones.id, milestoneId))
            .returning();

        // Create audit log entry
        await db.insert(taskStatusAuditLog).values({
            taskId: currentMilestone.taskId,
            entityType: 'task_milestone',
            entityId: milestoneId,
            field: 'milestone_completed',
            oldValue: JSON.stringify({
                status: currentMilestone.status,
                completionPercentage: currentMilestone.completionPercentage,
            }),
            newValue: JSON.stringify({
                status,
                completionPercentage: updatedMilestone.completionPercentage,
                actualDate: updatedMilestone.actualDate,
            }),
            changeReason: completionNotes || 'Milestone marked as completed',
            changeType: 'manual',
            userId: currentUser.id,
            ipAddress: request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown',
            userAgent: request.headers.get('user-agent') || 'unknown',
            metadata: {
                deliverables: validationResults,
                validationPassed,
                completionNotes,
            },
        });

        return NextResponse.json({
            message: 'Milestone completion processed',
            milestone: updatedMilestone,
            validationPassed,
            validationResults,
            status,
        });
    } catch (error) {
        console.error('Error completing milestone:', error);
        return NextResponse.json(
            { error: 'Failed to complete milestone' },
            { status: 500 }
        );
    }
}