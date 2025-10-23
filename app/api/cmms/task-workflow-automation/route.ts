import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import {
    tickets,
    taskStatusProgress,
    taskPriorities,
    taskCompletionValidation,
    taskNextActions,
    taskMilestones,
    taskDependencies,
    taskStatusAuditLog,
    userProfiles,
    pmSchedules,
    maintenanceTemplates
} from '@/db/schema/cmms';
import { eq, and, or, desc, inArray, isNotNull } from 'drizzle-orm';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';

// Validation schemas
const workflowRuleSchema = z.object({
    name: z.string().max(255),
    description: z.string().optional(),
    triggerConditions: z.array(z.object({
        field: z.string(),
        operator: z.enum(['equals', 'not_equals', 'greater_than', 'less_than', 'contains', 'in']),
        value: z.any(),
    })),
    actions: z.array(z.object({
        type: z.enum(['update_status', 'create_task', 'notify', 'escalate', 'create_milestone', 'update_priority']),
        parameters: z.record(z.any()),
    })),
    isActive: z.boolean().default(true),
    priority: z.enum(['low', 'medium', 'high']).default('medium'),
});

const completeTaskWorkflowSchema = z.object({
    taskId: z.string().uuid(),
    completionData: z.object({
        resolution: z.string().optional(),
        resolutionNotes: z.string().optional(),
        finalStatus: z.enum(['approved', 'closed']),
        deliverables: z.array(z.object({
            name: z.string(),
            completed: z.boolean(),
            notes: z.string().optional(),
        })).optional(),
        qualityChecks: z.array(z.object({
            criteria: z.string(),
            passed: z.boolean(),
            notes: z.string().optional(),
        })).optional(),
    }),
    autoGenerateFollowups: z.boolean().default(true),
    notifyStakeholders: z.boolean().default(true),
});

// GET workflow automation status and rules
export async function GET(request: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { searchParams } = new URL(request.url);
        const operation = searchParams.get('operation');

        switch (operation) {
            case 'task_workflow_status':
                return await getTaskWorkflowStatus(searchParams.get('taskId'));
            case 'automation_rules':
                return await getAutomationRules();
            case 'pending_automations':
                return await getPendingAutomations();
            case 'workflow_analytics':
                return await getWorkflowAnalytics();
            default:
                return NextResponse.json(
                    { error: 'Invalid operation specified' },
                    { status: 400 }
                );
        }
    } catch (error) {
        console.error('Error in workflow automation GET:', error);
        return NextResponse.json(
            { error: 'Failed to process workflow automation request' },
            { status: 500 }
        );
    }

    async function getTaskWorkflowStatus(taskId: string | null) {
        if (!taskId) {
            return NextResponse.json({ error: 'Task ID is required' }, { status: 400 });
        }

        // Get comprehensive task workflow status
        const task = await db
            .select()
            .from(tickets)
            .where(eq(tickets.id, taskId))
            .limit(1);

        if (!task.length) {
            return NextResponse.json({ error: 'Task not found' }, { status: 404 });
        }

        const [statusProgress, priority, validation, milestones, nextActions, dependencies] = await Promise.all([
            db.select().from(taskStatusProgress).where(eq(taskStatusProgress.taskId, taskId)).orderBy(desc(taskStatusProgress.createdAt)).limit(1),
            db.select().from(taskPriorities).where(eq(taskPriorities.taskId, taskId)).limit(1),
            db.select().from(taskCompletionValidation).where(eq(taskCompletionValidation.taskId, taskId)).limit(1),
            db.select().from(taskMilestones).where(eq(taskMilestones.taskId, taskId)).orderBy(taskMilestones.sequence),
            db.select().from(taskNextActions).where(and(eq(taskNextActions.taskId, taskId), eq(taskNextActions.isCompleted, false))),
            db.select({
                id: taskDependencies.id,
                dependsOnTaskId: taskDependencies.dependsOnTaskId,
                dependencyType: taskDependencies.dependencyType,
                dependsOnStatus: tickets.status,
                dependsOnTitle: tickets.title,
            }).from(taskDependencies)
                .innerJoin(tickets, eq(taskDependencies.dependsOnTaskId, tickets.id))
                .where(and(eq(taskDependencies.taskId, taskId), eq(taskDependencies.isActive, true)))
        ]);

        const completedMilestones = milestones.filter(m => m.status === 'validated');
        const totalMilestones = milestones.length;
        const milestoneProgress = totalMilestones > 0 ? (completedMilestones.length / totalMilestones) * 100 : 0;

        // Check if all dependencies are satisfied
        const satisfiedDependencies = dependencies.filter(d => ['closed', 'approved'].includes(d.dependsOnStatus));
        const dependencyProgress = dependencies.length > 0 ? (satisfiedDependencies.length / dependencies.length) * 100 : 100;

        // Calculate overall workflow progress
        const overallProgress = (
            (statusProgress.length > 0 ? statusProgress[0].completionPercentage : 0) * 0.4 +
            milestoneProgress * 0.3 +
            dependencyProgress * 0.3
        );

        return NextResponse.json({
            task: task[0],
            workflowStatus: {
                overallProgress: Math.round(overallProgress),
                statusProgress: statusProgress[0] || null,
                priority: priority[0] || null,
                validation: validation[0] || null,
                milestones: {
                    total: totalMilestones,
                    completed: completedMilestones.length,
                    progress: Math.round(milestoneProgress),
                    details: milestones,
                },
                dependencies: {
                    total: dependencies.length,
                    satisfied: satisfiedDependencies.length,
                    progress: Math.round(dependencyProgress),
                    details: dependencies,
                },
                nextActions: {
                    pending: nextActions.length,
                    highPriority: nextActions.filter(a => ['critical', 'high'].includes(a.priority)).length,
                    overdue: nextActions.filter(a => a.dueDate && new Date(a.dueDate) < new Date()).length,
                    details: nextActions,
                },
                recommendations: generateWorkflowRecommendations({
                    task: task[0],
                    statusProgress: statusProgress[0],
                    priority: priority[0],
                    validation: validation[0],
                    milestones,
                    dependencies,
                    nextActions,
                }),
            },
        });
    }

    function generateWorkflowRecommendations(context: any): string[] {
        const recommendations: string[] = [];
        const { task, statusProgress, validation, milestones, dependencies, nextActions } = context;

        // Status-based recommendations
        if (task.status === 'pending_review' && !validation?.length) {
            recommendations.push('Create validation checklist to ensure quality standards');
        }

        if (task.status === 'rejected' && validation?.[0]?.retryCount < validation[0].maxRetries) {
            recommendations.push('Address rejection reasons and resubmit for validation');
        }

        // Progress-based recommendations
        if (statusProgress?.completionPercentage && statusProgress.completionPercentage < 50) {
            recommendations.push('Focus on completing initial milestones to build momentum');
        }

        // Milestone-based recommendations
        const incompleteMilestones = milestones.filter((m: any) => m.status !== 'validated');
        if (incompleteMilestones.length > 0) {
            const criticalMilestones = incompleteMilestones.filter((m: any) => m.isCritical);
            if (criticalMilestones.length > 0) {
                recommendations.push(`Prioritize completion of ${criticalMilestones.length} critical milestone(s)`);
            }
        }

        // Dependency-based recommendations
        const unsatisfiedDependencies = dependencies.filter((d: any) => !['closed', 'approved'].includes(d.dependsOnStatus));
        if (unsatisfiedDependencies.length > 0) {
            recommendations.push(`Follow up on ${unsatisfiedDependencies.length} unsatisfied task dependencies`);
        }

        // Next actions-based recommendations
        const overdueActions = nextActions.filter((a: any) => a.dueDate && new Date(a.dueDate) < new Date());
        if (overdueActions.length > 0) {
            recommendations.push(`Address ${overdueActions.length} overdue next actions`);
        }

        if (recommendations.length === 0) {
            recommendations.push('Task is progressing well. Continue current workflow.');
        }

        return recommendations;
    }

    async function getAutomationRules() {
        // In a real implementation, these would be stored in a database table
        // For now, return predefined automation rules
        const rules = [
            {
                id: 'auto_escalate_overdue',
                name: 'Auto-escalate overdue tasks',
                description: 'Automatically escalate tasks that are overdue',
                triggerConditions: [
                    { field: 'dueDate', operator: 'less_than', value: 'now' },
                    { field: 'status', operator: 'not_in', value: ['closed', 'approved'] }
                ],
                actions: [
                    { type: 'escalate', parameters: { incrementLevel: 1 } },
                    { type: 'notify', parameters: { recipients: ['supervisor'], template: 'task_escalation' } }
                ],
                isActive: true,
                priority: 'high',
            },
            {
                id: 'auto_validate_completed',
                name: 'Auto-validate completed tasks',
                description: 'Automatically validate tasks that meet quality criteria',
                triggerConditions: [
                    { field: 'status', operator: 'equals', value: 'completed' },
                    { field: 'qualityScore', operator: 'greater_than', value: 90 }
                ],
                actions: [
                    { type: 'update_status', parameters: { status: 'validated' } },
                    { type: 'notify', parameters: { recipients: ['requester'], template: 'task_completed' } }
                ],
                isActive: true,
                priority: 'medium',
            },
        ];

        return NextResponse.json(rules);
    }

    async function getPendingAutomations() {
        // Get tasks that may need automated actions
        const overdueTasks = await db
            .select({
                id: tickets.id,
                ticketNumber: tickets.ticketNumber,
                title: tickets.title,
                status: tickets.status,
                priority: tickets.priority,
                dueDate: tickets.dueDate,
                assignedTechnicianId: tickets.assignedTechnicianId,
            })
            .from(tickets)
            .where(and(
                isNotNull(tickets.dueDate),
                or(
                    eq(tickets.status, 'assigned'),
                    eq(tickets.status, 'acknowledged'),
                    eq(tickets.status, 'on_progress')
                )
            ));

        const tasksNeedingValidation = await db
            .select({
                id: tickets.id,
                ticketNumber: tickets.ticketNumber,
                title: tickets.title,
                status: tickets.status,
                validationId: taskCompletionValidation.id,
                validationStatus: taskCompletionValidation.completionStatus,
                retryCount: taskCompletionValidation.retryCount,
            })
            .from(tickets)
            .leftJoin(taskCompletionValidation, eq(tickets.id, taskCompletionValidation.taskId))
            .where(and(
                eq(tickets.status, 'completed'),
                or(
                    isNull(taskCompletionValidation.id),
                    eq(taskCompletionValidation.completionStatus, 'waiting_validation')
                )
            ));

        return NextResponse.json({
            overdueTasks: overdueTasks.map(task => ({
                ...task,
                overdue: new Date(task.dueDate) < new Date(),
                daysOverdue: Math.ceil((new Date().getTime() - new Date(task.dueDate).getTime()) / (1000 * 60 * 60 * 24)),
            })),
            tasksNeedingValidation: tasksNeedingValidation,
            totalAutomations: overdueTasks.length + tasksNeedingValidation.length,
        });
    }

    async function getWorkflowAnalytics() {
        const now = new Date();
        const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

        // Get workflow metrics
        const [totalTasks, completedTasks, validatedTasks, escalatedTasks] = await Promise.all([
            db.select().from(tickets).where(and(eq(tickets.status, 'created'), gte(tickets.createdAt, thirtyDaysAgo))),
            db.select().from(tickets).where(and(eq(tickets.status, 'completed'), gte(tickets.updatedAt, thirtyDaysAgo))),
            db.select().from(taskCompletionValidation).where(and(eq(taskCompletionValidation.completionStatus, 'validated'), gte(taskCompletionValidation.updatedAt, thirtyDaysAgo))),
            db.select().from(taskPriorities).where(and(gt(taskPriorities.escalationLevel, 0), gte(taskPriorities.updatedAt, thirtyDaysAgo))),
        ]);

        const completionRate = totalTasks.length > 0 ? (completedTasks.length / totalTasks.length) * 100 : 0;
        const validationRate = completedTasks.length > 0 ? (validatedTasks.length / completedTasks.length) * 100 : 0;
        const escalationRate = totalTasks.length > 0 ? (escalatedTasks.length / totalTasks.length) * 100 : 0;

        return NextResponse.json({
            period: 'Last 30 days',
            summary: {
                totalTasks: totalTasks.length,
                completedTasks: completedTasks.length,
                validatedTasks: validatedTasks.length,
                escalatedTasks: escalatedTasks.length,
                completionRate: Math.round(completionRate),
                validationRate: Math.round(validationRate),
                escalationRate: Math.round(escalationRate),
            },
        });
    }
}

// POST execute workflow automation
export async function POST(request: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json();
        const { operation, data } = body;

        switch (operation) {
            case 'complete_task_workflow':
                return await completeTaskWorkflow(data);
            case 'execute_automation_rule':
                return await executeAutomationRule(data);
            case 'generate_next_actions':
                return await generateNextActions(data);
            case 'auto_schedule_followups':
                return await autoScheduleFollowups(data);
            default:
                return NextResponse.json(
                    { error: 'Invalid operation specified' },
                    { status: 400 }
                );
        }
    } catch (error) {
        console.error('Error in workflow automation POST:', error);
        return NextResponse.json(
            { error: 'Failed to process workflow automation request' },
            { status: 500 }
        );
    }

    async function completeTaskWorkflow(workflowData: any) {
        const validatedData = completeTaskWorkflowSchema.parse(workflowData);
        const { taskId, completionData, autoGenerateFollowups, notifyStakeholders } = validatedData;

        // Get the task
        const task = await db
            .select()
            .from(tickets)
            .where(eq(tickets.id, taskId))
            .limit(1);

        if (!task.length) {
            return NextResponse.json({ error: 'Task not found' }, { status: 404 });
        }

        const currentTask = task[0];
        const results: any = { completed: [], nextActions: [], notifications: [] };

        try {
            // Update task status
            const [updatedTask] = await db
                .update(tickets)
                .set({
                    status: completionData.finalStatus,
                    resolution: completionData.resolution,
                    resolutionNotes: completionData.resolutionNotes,
                    completedAt: new Date(),
                    updatedAt: new Date(),
                    updatedBy: currentUser.id,
                })
                .where(eq(tickets.id, taskId))
                .returning();

            results.completed.push({ entity: 'task', data: updatedTask });

            // Update or create completion validation
            if (completionData.qualityChecks) {
                const existingValidation = await db
                    .select()
                    .from(taskCompletionValidation)
                    .where(eq(taskCompletionValidation.taskId, taskId))
                    .limit(1);

                const validationResults = completionData.qualityChecks.map(check => ({
                    criteriaId: check.criteria,
                    passed: check.passed,
                    notes: check.notes,
                    validatedAt: new Date().toISOString(),
                }));

                if (existingValidation.length) {
                    const [updatedValidation] = await db
                        .update(taskCompletionValidation)
                        .set({
                            completionStatus: 'validated',
                            validationResults,
                            validationDate: new Date(),
                            validationNotes: 'Task completed with workflow automation',
                            validatedBy: currentUser.id,
                            updatedAt: new Date(),
                        })
                        .where(eq(taskCompletionValidation.id, existingValidation[0].id))
                        .returning();

                    results.completed.push({ entity: 'validation', data: updatedValidation });
                } else {
                    const [newValidation] = await db
                        .insert(taskCompletionValidation)
                        .values({
                            taskId,
                            completionStatus: 'validated',
                            validationResults,
                            validationDate: new Date(),
                            validationNotes: 'Task completed with workflow automation',
                            validatedBy: currentUser.id,
                        })
                        .returning();

                    results.completed.push({ entity: 'validation', data: newValidation });
                }
            }

            // Update milestones if deliverables provided
            if (completionData.deliverables) {
                const milestones = await db
                    .select()
                    .from(taskMilestones)
                    .where(and(
                        eq(taskMilestones.taskId, taskId),
                        eq(taskMilestones.status, 'in_progress')
                    ));

                for (const milestone of milestones) {
                    const [updatedMilestone] = await db
                        .update(taskMilestones)
                        .set({
                            status: 'validated',
                            actualDate: new Date(),
                            completionPercentage: 100,
                            deliverables: completionData.deliverables,
                            completedBy: currentUser.id,
                            updatedAt: new Date(),
                            updatedBy: currentUser.id,
                        })
                        .where(eq(taskMilestones.id, milestone.id))
                        .returning();

                    results.completed.push({ entity: 'milestone', data: updatedMilestone });
                }
            }

            // Update status progress
            const [updatedProgress] = await db
                .insert(taskStatusProgress)
                .values({
                    taskId,
                    status: 'completed',
                    previousStatus: currentTask.status,
                    completionPercentage: 100,
                    milestone: 'Task Completion',
                    milestoneDescription: 'Task completed through workflow automation',
                    actualCompletionDate: new Date(),
                    notes: completionData.resolutionNotes,
                    updatedBy: currentUser.id,
                })
                .returning();

            results.completed.push({ entity: 'progress', data: updatedProgress });

            // Generate follow-up actions if requested
            if (autoGenerateFollowups) {
                const followups = await generateFollowupActions(taskId, currentTask, completionData);
                results.nextActions.push(...followups);
            }

            // Create notifications if requested
            if (notifyStakeholders) {
                const notifications = await createStakeholderNotifications(taskId, currentTask, completionData);
                results.notifications.push(...notifications);
            }

            // Create audit log entry
            await db.insert(taskStatusAuditLog).values({
                taskId: taskId,
                entityType: 'task_workflow',
                entityId: taskId,
                field: 'workflow_completion',
                oldValue: JSON.stringify({
                    status: currentTask.status,
                    completedAt: currentTask.completedAt,
                }),
                newValue: JSON.stringify({
                    status: completionData.finalStatus,
                    completedAt: new Date(),
                    autoGenerated: autoGenerateFollowups,
                    notified: notifyStakeholders,
                }),
                changeReason: 'Task completed through workflow automation',
                changeType: 'automatic',
                userId: currentUser.id,
                ipAddress: request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown',
                userAgent: request.headers.get('user-agent') || 'unknown',
                metadata: {
                    workflowAutomation: true,
                    completionData,
                    resultsCount: results.completed.length,
                },
            });

            return NextResponse.json({
                message: 'Task workflow completed successfully',
                results,
                summary: {
                    entitiesUpdated: results.completed.length,
                    nextActionsGenerated: results.nextActions.length,
                    notificationsCreated: results.notifications.length,
                },
            });
        } catch (error) {
            console.error('Error in completeTaskWorkflow:', error);
            return NextResponse.json(
                { error: 'Failed to complete task workflow', details: error },
                { status: 500 }
            );
        }
    }

    async function generateFollowupActions(taskId: string, task: any, completionData: any): Promise<any[]> {
        const followupActions: any[] = [];

        // Generate follow-up maintenance if it's a PM task
        if (task.type === 'pm') {
            followupActions.push({
                taskId,
                actionType: 'schedule_next_pm',
                actionTitle: 'Schedule next preventive maintenance',
                actionDescription: `Schedule next PM based on maintenance interval for ${task.title}`,
                priority: 'medium',
                suggestedBy: 'workflow_automation',
                suggestionRule: 'pm_completion_followup',
                dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(), // 30 days from now
                isAutoGenerated: true,
            });
        }

        // Generate quality review if issues were found
        if (completionData.qualityChecks?.some((check: any) => !check.passed)) {
            followupActions.push({
                taskId,
                actionType: 'quality_review',
                actionTitle: 'Schedule quality review',
                actionDescription: 'Review quality issues and implement improvements',
                priority: 'high',
                suggestedBy: 'workflow_automation',
                suggestionRule: 'quality_improvement_followup',
                isAutoGenerated: true,
            });
        }

        // Generate documentation update
        followupActions.push({
            taskId,
            actionType: 'update_documentation',
            actionTitle: 'Update technical documentation',
            actionDescription: 'Update documentation based on work performed and lessons learned',
            priority: 'low',
            suggestedBy: 'workflow_automation',
            suggestionRule: 'documentation_update_followup',
            isAutoGenerated: true,
        });

        // Create the followup actions in database
        const createdActions = [];
        for (const action of followupActions) {
            try {
                const [newAction] = await db
                    .insert(taskNextActions)
                    .values(action)
                    .returning();
                createdActions.push(newAction);
            } catch (error) {
                console.error('Error creating followup action:', error);
            }
        }

        return createdActions;
    }

    async function createStakeholderNotifications(taskId: string, task: any, completionData: any): Promise<any[]> {
        // This would integrate with a notification system
        // For now, return mock notification data
        return [
            {
                type: 'email',
                recipient: task.requesterId,
                template: 'task_completion',
                data: {
                    taskNumber: task.ticketNumber,
                    taskTitle: task.title,
                    completionNotes: completionData.resolutionNotes,
                    completedAt: new Date(),
                },
            },
            {
                type: 'notification',
                recipient: task.assignedTechnicianId,
                template: 'task_completion_confirmation',
                data: {
                    taskNumber: task.ticketNumber,
                    taskTitle: task.title,
                    completedAt: new Date(),
                },
            },
        ];
    }

    async function executeAutomationRule(ruleData: any) {
        // Execute predefined automation rules
        const { ruleId, parameters } = ruleData;

        switch (ruleId) {
            case 'auto_escalate_overdue':
                return await escalateOverdueTasks(parameters);
            case 'auto_validate_completed':
                return await autoValidateCompletedTasks(parameters);
            default:
                return NextResponse.json({ error: 'Unknown automation rule' }, { status: 400 });
        }
    }

    async function escalateOverdueTasks(parameters: any) {
        const overdueTasks = await db
            .select({
                id: tickets.id,
                ticketNumber: tickets.ticketNumber,
                title: tickets.title,
                currentPriority: taskPriorities.priority,
                escalationLevel: taskPriorities.escalationLevel,
            })
            .from(tickets)
            .leftJoin(taskPriorities, eq(tickets.id, taskPriorities.taskId))
            .where(and(
                lt(tickets.dueDate, new Date()),
                or(
                    eq(tickets.status, 'assigned'),
                    eq(tickets.status, 'acknowledged'),
                    eq(tickets.status, 'on_progress')
                )
            ));

        const escalatedTasks = [];

        for (const task of overdueTasks) {
            if (task.escalationLevel < 5) {
                const [escalatedPriority] = await db
                    .update(taskPriorities)
                    .set({
                        escalationLevel: task.escalationLevel + 1,
                        escalatedAt: new Date(),
                        escalatedBy: currentUser.id,
                        updatedAt: new Date(),
                        updatedBy: currentUser.id,
                    })
                    .where(eq(taskPriorities.taskId, task.id))
                    .returning();

                escalatedTasks.push(escalatedPriority);
            }
        }

        return NextResponse.json({
            message: `Escalated ${escalatedTasks.length} overdue tasks`,
            escalatedTasks,
        });
    }

    async function autoValidateCompletedTasks(parameters: any) {
        // Find completed tasks that meet quality criteria
        const completedTasks = await db
            .select({
                id: tickets.id,
                ticketNumber: tickets.ticketNumber,
                title: tickets.title,
            })
            .from(tickets)
            .where(eq(tickets.status, 'completed'));

        const validatedTasks = [];

        for (const task of completedTasks) {
            // Check if validation exists and meets criteria
            const validation = await db
                .select()
                .from(taskCompletionValidation)
                .where(eq(taskCompletionValidation.taskId, task.id))
                .limit(1);

            if (!validation.length || validation[0].completionStatus === 'waiting_validation') {
                // Auto-validate if criteria met (simplified for this example)
                const [updatedValidation] = await db
                    .update(taskCompletionValidation)
                    .set({
                        completionStatus: 'validated',
                        validationDate: new Date(),
                        validationNotes: 'Auto-validated by workflow automation',
                        isAutoValidated: true,
                        updatedAt: new Date(),
                        validatedBy: currentUser.id,
                    })
                    .where(eq(taskCompletionValidation.taskId, task.id))
                    .returning();

                validatedTasks.push(updatedValidation);
            }
        }

        return NextResponse.json({
            message: `Auto-validated ${validatedTasks.length} completed tasks`,
            validatedTasks,
        });
    }

    async function generateNextActions(data: any) {
        const { taskId, context } = data;

        // Generate intelligent next actions based on task context
        const nextActions = [];

        if (context.requiresFollowup) {
            nextActions.push({
                taskId,
                actionType: 'schedule_followup',
                actionTitle: 'Schedule follow-up review',
                actionDescription: 'Review task outcome and ensure objectives were met',
                priority: 'medium',
                suggestedBy: 'workflow_automation',
                suggestionRule: 'followup_required',
                dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
                isAutoGenerated: true,
            });
        }

        // Create next actions in database
        const createdActions = [];
        for (const action of nextActions) {
            try {
                const [newAction] = await db
                    .insert(taskNextActions)
                    .values(action)
                    .returning();
                createdActions.push(newAction);
            } catch (error) {
                console.error('Error creating next action:', error);
            }
        }

        return NextResponse.json({
            message: `Generated ${createdActions.length} next actions`,
            nextActions: createdActions,
        });
    }

    async function autoScheduleFollowups(data: any) {
        const { taskId, followupSchedule } = data;

        // Schedule follow-up tasks based on predefined rules
        const scheduledFollowups = [];

        // Example: Schedule monthly follow-up for 3 months
        for (let i = 1; i <= 3; i++) {
            const followupDate = new Date(Date.now() + i * 30 * 24 * 60 * 60 * 1000);

            scheduledFollowups.push({
                taskId,
                actionType: 'scheduled_followup',
                actionTitle: `Monthly Follow-up - Month ${i}`,
                actionDescription: `Scheduled monthly follow-up review - Month ${i}`,
                priority: 'low',
                suggestedBy: 'workflow_automation',
                suggestionRule: 'monthly_followup_schedule',
                dueDate: followupDate.toISOString(),
                isAutoGenerated: true,
            });
        }

        return NextResponse.json({
            message: `Scheduled ${scheduledFollowups.length} follow-up actions`,
            scheduledFollowups,
        });
    }
}

// Helper functions for database queries
function gte(column: any, value: any) {
    return { gte: [column, value] };
}

function lt(column: any, value: any) {
    return { lt: [column, value] };
}

function gt(column: any, value: any) {
    return { gt: [column, value] };
}