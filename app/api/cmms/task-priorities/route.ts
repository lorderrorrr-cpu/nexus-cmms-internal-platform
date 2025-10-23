import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import {
    taskPriorities,
    tickets,
    taskStatusAuditLog,
    taskDependencies,
    userProfiles
} from '@/db/schema/cmms';
import { eq, and, desc, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';

// Priority score mapping
const PRIORITY_SCORES = {
    critical: 100,
    high: 75,
    medium: 50,
    low: 25,
};

// Validation schemas
const createTaskPrioritySchema = z.object({
    taskId: z.string().uuid(),
    priority: z.enum(['critical', 'high', 'medium', 'low']),
    reason: z.string().optional(),
    autoEscalationRule: z.string().max(255).optional(),
});

const updateTaskPrioritySchema = z.object({
    priority: z.enum(['critical', 'high', 'medium', 'low']).optional(),
    reason: z.string().optional(),
    escalationLevel: z.number().min(0).max(10).optional(),
    autoEscalationRule: z.string().max(255).optional(),
});

const bulkUpdatePrioritySchema = z.object({
    taskIds: z.array(z.string().uuid()),
    priority: z.enum(['critical', 'high', 'medium', 'low']),
    reason: z.string().optional(),
});

// GET all task priorities
export async function GET(request: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { searchParams } = new URL(request.url);
        const taskId = searchParams.get('taskId');
        const priority = searchParams.get('priority');
        const escalationLevel = searchParams.get('escalationLevel');
        const sortBy = searchParams.get('sortBy') || 'priorityScore'; // priorityScore, createdAt, escalationLevel
        const sortOrder = searchParams.get('sortOrder') || 'desc';

        let whereConditions = [];

        if (taskId) {
            whereConditions.push(eq(taskPriorities.taskId, taskId));
        }

        if (priority) {
            whereConditions.push(eq(taskPriorities.priority, priority as any));
        }

        if (escalationLevel !== null) {
            const level = parseInt(escalationLevel);
            if (!isNaN(level)) {
                whereConditions.push(eq(taskPriorities.escalationLevel, level));
            }
        }

        let orderByClause;
        const orderDirection = sortOrder === 'asc' ? 'asc' : 'desc';

        switch (sortBy) {
            case 'priorityScore':
                orderByClause = orderDirection === 'asc'
                    ? taskPriorities.priorityScore
                    : desc(taskPriorities.priorityScore);
                break;
            case 'escalationLevel':
                orderByClause = orderDirection === 'asc'
                    ? taskPriorities.escalationLevel
                    : desc(taskPriorities.escalationLevel);
                break;
            case 'createdAt':
                orderByClause = orderDirection === 'asc'
                    ? taskPriorities.createdAt
                    : desc(taskPriorities.createdAt);
                break;
            default:
                orderByClause = desc(taskPriorities.priorityScore);
        }

        const priorities = await db
            .select({
                id: taskPriorities.id,
                taskId: taskPriorities.taskId,
                priority: taskPriorities.priority,
                previousPriority: taskPriorities.previousPriority,
                priorityScore: taskPriorities.priorityScore,
                reason: taskPriorities.reason,
                escalationLevel: taskPriorities.escalationLevel,
                escalatedAt: taskPriorities.escalatedAt,
                escalatedBy: taskPriorities.escalatedBy,
                autoEscalationRule: taskPriorities.autoEscalationRule,
                createdAt: taskPriorities.createdAt,
                updatedAt: taskPriorities.updatedAt,
                updatedBy: taskPriorities.updatedBy,
            })
            .from(taskPriorities)
            .where(whereConditions.length > 0 ? and(...whereConditions) : undefined)
            .orderBy(orderByClause);

        return NextResponse.json(priorities);
    } catch (error) {
        console.error('Error fetching task priorities:', error);
        return NextResponse.json(
            { error: 'Failed to fetch task priorities' },
            { status: 500 }
        );
    }
}

// POST create new task priority
export async function POST(request: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json();
        const validatedData = createTaskPrioritySchema.parse(body);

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

        // Check if priority already exists for this task
        const existingPriority = await db
            .select()
            .from(taskPriorities)
            .where(eq(taskPriorities.taskId, validatedData.taskId))
            .limit(1);

        if (existingPriority.length) {
            return NextResponse.json(
                { error: 'Priority already exists for this task. Use PUT to update.' },
                { status: 409 }
            );
        }

        // Create the priority with score
        const priorityScore = PRIORITY_SCORES[validatedData.priority];
        const [newPriority] = await db
            .insert(taskPriorities)
            .values({
                ...validatedData,
                priorityScore,
                updatedBy: currentUser.id,
            })
            .returning();

        // Create audit log entry
        await db.insert(taskStatusAuditLog).values({
            taskId: validatedData.taskId,
            entityType: 'task_priority',
            entityId: newPriority.id,
            field: 'priority_assigned',
            oldValue: null,
            newValue: JSON.stringify({
                priority: validatedData.priority,
                priorityScore,
                reason: validatedData.reason,
            }),
            changeReason: 'Task priority assigned',
            changeType: 'manual',
            userId: currentUser.id,
            ipAddress: request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown',
            userAgent: request.headers.get('user-agent') || 'unknown',
            metadata: {
                priority: validatedData.priority,
                priorityScore,
                autoEscalationRule: validatedData.autoEscalationRule,
            },
        });

        return NextResponse.json(newPriority, { status: 201 });
    } catch (error) {
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: 'Validation failed', details: error.errors },
                { status: 400 }
            );
        }

        console.error('Error creating task priority:', error);
        return NextResponse.json(
            { error: 'Failed to create task priority' },
            { status: 500 }
        );
    }
}

// PUT bulk update task priorities
export async function PUT(request: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json();
        const { operation, data } = body;

        if (operation === 'bulk_update') {
            const validatedData = bulkUpdatePrioritySchema.parse(data);
            const priorityScore = PRIORITY_SCORES[validatedData.priority];

            // Get existing priorities for these tasks
            const existingPriorities = await db
                .select()
                .from(taskPriorities)
                .where(inArray(taskPriorities.taskId, validatedData.taskIds));

            const existingTaskIds = new Set(existingPriorities.map(p => p.taskId));
            const newTaskIds = validatedData.taskIds.filter(id => !existingTaskIds.has(id));

            const results = [];

            // Update existing priorities
            if (existingPriorities.length > 0) {
                const updatedPriorities = await db
                    .update(taskPriorities)
                    .set({
                        priority: validatedData.priority,
                        priorityScore,
                        reason: validatedData.reason,
                        updatedAt: new Date(),
                        updatedBy: currentUser.id,
                    })
                    .where(inArray(taskPriorities.taskId, existingPriorities.map(p => p.taskId)))
                    .returning();

                results.push(...updatedPriorities);

                // Create audit log entries for updates
                for (const priority of existingPriorities) {
                    await db.insert(taskStatusAuditLog).values({
                        taskId: priority.taskId,
                        entityType: 'task_priority',
                        entityId: priority.id,
                        field: 'priority_bulk_updated',
                        oldValue: JSON.stringify({
                            priority: priority.priority,
                            priorityScore: priority.priorityScore,
                        }),
                        newValue: JSON.stringify({
                            priority: validatedData.priority,
                            priorityScore,
                        }),
                        changeReason: 'Bulk priority update',
                        changeType: 'manual',
                        userId: currentUser.id,
                        ipAddress: request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown',
                        userAgent: request.headers.get('user-agent') || 'unknown',
                        metadata: {
                            bulkUpdate: true,
                            reason: validatedData.reason,
                        },
                    });
                }
            }

            // Create new priorities for tasks without existing priorities
            if (newTaskIds.length > 0) {
                const newPriorities = [];
                for (const taskId of newTaskIds) {
                    newPriorities.push({
                        taskId,
                        priority: validatedData.priority,
                        priorityScore,
                        reason: validatedData.reason,
                        updatedBy: currentUser.id,
                    });
                }

                const createdPriorities = await db
                    .insert(taskPriorities)
                    .values(newPriorities)
                    .returning();

                results.push(...createdPriorities);

                // Create audit log entries for new priorities
                for (const priority of createdPriorities) {
                    await db.insert(taskStatusAuditLog).values({
                        taskId: priority.taskId,
                        entityType: 'task_priority',
                        entityId: priority.id,
                        field: 'priority_bulk_created',
                        oldValue: null,
                        newValue: JSON.stringify({
                            priority: validatedData.priority,
                            priorityScore,
                        }),
                        changeReason: 'Bulk priority creation',
                        changeType: 'manual',
                        userId: currentUser.id,
                        ipAddress: request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown',
                        userAgent: request.headers.get('user-agent') || 'unknown',
                        metadata: {
                            bulkCreate: true,
                            reason: validatedData.reason,
                        },
                    });
                }
            }

            return NextResponse.json({
                message: `Updated ${existingPriorities.length} and created ${newTaskIds.length} task priorities`,
                results,
                totalProcessed: validatedData.taskIds.length,
            });
        }

        return NextResponse.json(
            { error: 'Invalid operation. Use bulk_update operation.' },
            { status: 400 }
        );
    } catch (error) {
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: 'Validation failed', details: error.errors },
                { status: 400 }
            );
        }

        console.error('Error bulk updating task priorities:', error);
        return NextResponse.json(
            { error: 'Failed to bulk update task priorities' },
            { status: 500 }
        );
    }
}

// POST automatic priority escalation based on SLA
export async function POST(request: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json();
        const { escalationRules } = body;

        if (!escalationRules || !Array.isArray(escalationRules)) {
            return NextResponse.json(
                { error: 'Escalation rules are required' },
                { status: 400 }
            );
        }

        const escalatedTasks = [];

        // Process each escalation rule
        for (const rule of escalationRules) {
            const { condition, newPriority, reason } = rule;

            // Build query based on condition
            let whereConditions = [];

            if (condition.overdueHours) {
                const overdueTime = new Date(Date.now() - condition.overdueHours * 60 * 60 * 1000);
                whereConditions.push(
                    `t.resolution_due_at < :overdueTime AND t.status NOT IN ('closed', 'approved')`
                );
            }

            if (condition.currentPriority) {
                whereConditions.push(`tp.priority = :currentPriority`);
            }

            if (condition.taskType) {
                whereConditions.push(`t.type = :taskType`);
            }

            if (whereConditions.length === 0) continue;

            // Find tasks matching the condition
            const tasksToEscalate = await db
                .select({
                    taskId: taskPriorities.taskId,
                    currentPriority: taskPriorities.priority,
                    currentPriorityScore: taskPriorities.priorityScore,
                    currentEscalationLevel: taskPriorities.escalationLevel,
                })
                .from(taskPriorities)
                .innerJoin(tickets, eq(taskPriorities.taskId, tickets.id))
                .where(whereConditions.join(' AND '));

            // Escalate each task
            for (const task of tasksToEscalate) {
                // Prevent infinite escalation
                if (task.currentEscalationLevel >= 5) continue;

                const newPriorityScore = PRIORITY_SCORES[newPriority];
                const newEscalationLevel = task.currentEscalationLevel + 1;

                const [escalatedPriority] = await db
                    .update(taskPriorities)
                    .set({
                        priority: newPriority,
                        priorityScore: newPriorityScore,
                        previousPriority: task.currentPriority,
                        escalationLevel: newEscalationLevel,
                        escalatedAt: new Date(),
                        escalatedBy: currentUser.id,
                        autoEscalationRule: reason,
                        updatedAt: new Date(),
                        updatedBy: currentUser.id,
                    })
                    .where(eq(taskPriorities.taskId, task.taskId))
                    .returning();

                escalatedTasks.push(escalatedPriority);

                // Create audit log entry
                await db.insert(taskStatusAuditLog).values({
                    taskId: task.taskId,
                    entityType: 'task_priority',
                    entityId: escalatedPriority.id,
                    field: 'automatic_escalation',
                    oldValue: JSON.stringify({
                        priority: task.currentPriority,
                        priorityScore: task.currentPriorityScore,
                        escalationLevel: task.currentEscalationLevel,
                    }),
                    newValue: JSON.stringify({
                        priority: newPriority,
                        priorityScore: newPriorityScore,
                        escalationLevel: newEscalationLevel,
                    }),
                    changeReason: reason,
                    changeType: 'automatic',
                    userId: currentUser.id,
                    ipAddress: request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown',
                    userAgent: request.headers.get('user-agent') || 'unknown',
                    metadata: {
                        autoEscalation: true,
                        rule: condition,
                        newPriority,
                    },
                });
            }
        }

        return NextResponse.json({
            message: `Automatically escalated ${escalatedTasks.length} tasks`,
            escalatedTasks,
        });
    } catch (error) {
        console.error('Error performing automatic escalation:', error);
        return NextResponse.json(
            { error: 'Failed to perform automatic escalation' },
            { status: 500 }
        );
    }
}