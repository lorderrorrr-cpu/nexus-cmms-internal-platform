import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import {
    taskDependencies,
    tickets,
    taskPriorities,
    userProfiles,
    taskStatusAuditLog
} from '@/db/schema/cmms';
import { eq, and, or, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';

// Validation schemas
const analyzeDependencySchema = z.object({
    taskId: z.string().uuid(),
    analysisType: z.enum(['circular', 'conflicts', 'critical_path', 'impact_analysis']).default('conflicts'),
});

const resolveConflictSchema = z.object({
    dependencyId: z.string().uuid(),
    resolutionAction: z.enum(['remove_dependency', 'reverse_dependency', 'modify_priority', 'add_mediator']),
    resolutionNotes: z.string().optional(),
    newPriority: z.enum(['critical', 'high', 'medium', 'low']).optional(),
});

// GET dependency analysis
export async function GET(request: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { searchParams } = new URL(request.url);
        const taskId = searchParams.get('taskId');
        const analysisType = searchParams.get('analysisType') || 'conflicts';

        if (!taskId) {
            return NextResponse.json(
                { error: 'Task ID is required for dependency analysis' },
                { status: 400 }
            );
        }

        switch (analysisType) {
            case 'circular':
                return await analyzeCircularDependencies(taskId);
            case 'conflicts':
                return await analyzeDependencyConflicts(taskId);
            case 'critical_path':
                return await analyzeCriticalPath(taskId);
            case 'impact_analysis':
                return await analyzeDependencyImpact(taskId);
            default:
                return NextResponse.json(
                    { error: 'Invalid analysis type' },
                    { status: 400 }
                );
        }
    } catch (error) {
        console.error('Error performing dependency analysis:', error);
        return NextResponse.json(
            { error: 'Failed to perform dependency analysis' },
            { status: 500 }
        );
    }
}

// Analyze circular dependencies
async function analyzeCircularDependencies(taskId: string) {
    const visited = new Set();
    const recursionStack = new Set();
    const circularPaths: any[] = [];

    async function dfs(currentTaskId: string, path: any[]) {
        if (recursionStack.has(currentTaskId)) {
            // Found a circular dependency
            const cycleStart = path.findIndex(task => task.taskId === currentTaskId);
            if (cycleStart !== -1) {
                const circularPath = path.slice(cycleStart);
                circularPaths.push({
                    cycle: circularPath,
                    length: circularPath.length,
                    severity: circularPath.length <= 3 ? 'high' : 'medium',
                });
            }
            return;
        }

        if (visited.has(currentTaskId)) {
            return;
        }

        visited.add(currentTaskId);
        recursionStack.add(currentTaskId);

        // Get current task details
        const currentTask = await db
            .select({
                id: tickets.id,
                ticketNumber: tickets.ticketNumber,
                title: tickets.title,
                status: tickets.status,
                priority: tickets.priority,
            })
            .from(tickets)
            .where(eq(tickets.id, currentTaskId))
            .limit(1);

        if (!currentTask.length) return;

        const taskWithDeps = {
            ...currentTask[0],
            dependencies: []
        };

        // Get dependencies of current task
        const dependencies = await db
            .select({
                id: taskDependencies.id,
                dependsOnTaskId: taskDependencies.dependsOnTaskId,
                dependencyType: taskDependencies.dependencyType,
                description: taskDependencies.description,
            })
            .from(taskDependencies)
            .where(and(
                eq(taskDependencies.taskId, currentTaskId),
                eq(taskDependencies.isActive, true)
            ));

        for (const dep of dependencies) {
            taskWithDeps.dependencies.push(dep);
            await dfs(dep.dependsOnTaskId, [...path, taskWithDeps]);
        }

        recursionStack.delete(currentTaskId);
    }

    await dfs(taskId, []);

    return NextResponse.json({
        analysisType: 'circular_dependencies',
        taskId,
        hasCircularDependencies: circularPaths.length > 0,
        circularPaths,
        recommendation: circularPaths.length > 0
            ? 'Resolve circular dependencies by removing or modifying at least one dependency in each cycle'
            : 'No circular dependencies detected',
    });
}

// Analyze dependency conflicts
async function analyzeDependencyConflicts(taskId: string) {
    // Get the task and its direct dependencies
    const task = await db
        .select({
            id: tickets.id,
            ticketNumber: tickets.ticketNumber,
            title: tickets.title,
            status: tickets.status,
            priority: tickets.priority,
            assignedTechnicianId: tickets.assignedTechnicianId,
            locationId: tickets.locationId,
            dueDate: tickets.dueDate,
        })
        .from(tickets)
        .where(eq(tickets.id, taskId))
        .limit(1);

    if (!task.length) {
        return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }

    const dependencies = await db
        .select({
            id: taskDependencies.id,
            dependsOnTaskId: taskDependencies.dependsOnTaskId,
            dependencyType: taskDependencies.dependencyType,
            description: taskDependencies.description,
        })
        .from(taskDependencies)
        .where(and(
            eq(taskDependencies.taskId, taskId),
            eq(taskDependencies.isActive, true)
        ));

    const dependentTaskIds = dependencies.map(d => d.dependsOnTaskId);
    const conflicts: any[] = [];

    if (dependentTaskIds.length > 0) {
        // Get dependent tasks with their priorities
        const dependentTasks = await db
            .select({
                id: tickets.id,
                ticketNumber: tickets.ticketNumber,
                title: tickets.title,
                status: tickets.status,
                priority: tickets.priority,
                assignedTechnicianId: tickets.assignedTechnicianId,
                locationId: tickets.locationId,
                dueDate: tickets.dueDate,
                taskPriority: taskPriorities.priority,
                taskPriorityScore: taskPriorities.priorityScore,
            })
            .from(tickets)
            .leftJoin(taskPriorities, eq(tickets.id, taskPriorities.taskId))
            .where(inArray(tickets.id, dependentTaskIds));

        // Check for conflicts
        for (const depTask of dependentTasks) {
            const conflict: any = {
                dependentTask: depTask,
                conflicts: []
            };

            // Priority conflict: dependent task has lower priority than main task
            const mainTaskPriorityScore = taskPriorities.find(p => p.taskId === taskId)?.priorityScore || 50;
            if (depTask.taskPriorityScore && depTask.taskPriorityScore < mainTaskPriorityScore) {
                conflict.conflicts.push({
                    type: 'priority_inversion',
                    severity: 'medium',
                    description: `Dependent task "${depTask.title}" has lower priority than main task`,
                    recommendation: 'Consider increasing priority of dependent task or restructuring dependencies',
                });
            }

            // Resource conflict: same technician assigned to both tasks
            if (depTask.assignedTechnicianId && task[0].assignedTechnicianId === depTask.assignedTechnicianId) {
                conflict.conflicts.push({
                    type: 'resource_conflict',
                    severity: 'high',
                    description: `Same technician assigned to both main and dependent tasks`,
                    recommendation: 'Reassign one of the tasks to a different technician',
                });
            }

            // Deadline conflict: dependent task due after main task
            if (depTask.dueDate && task[0].dueDate && new Date(depTask.dueDate) > new Date(task[0].dueDate)) {
                conflict.conflicts.push({
                    type: 'deadline_conflict',
                    severity: 'high',
                    description: `Dependent task due date (${depTask.dueDate}) is after main task due date (${task[0].dueDate})`,
                    recommendation: 'Adjust due dates or restructure task dependencies',
                });
            }

            // Location conflict: tasks in different locations
            if (depTask.locationId && task[0].locationId !== depTask.locationId) {
                conflict.conflicts.push({
                    type: 'location_conflict',
                    severity: 'low',
                    description: `Tasks are in different locations`,
                    recommendation: 'Consider travel time and logistics in task planning',
                });
            }

            if (conflict.conflicts.length > 0) {
                conflicts.push(conflict);
            }
        }
    }

    return NextResponse.json({
        analysisType: 'dependency_conflicts',
        taskId,
        mainTask: task[0],
        totalDependencies: dependencies.length,
        conflicts,
        hasConflicts: conflicts.length > 0,
        recommendation: conflicts.length > 0
            ? 'Address identified conflicts to ensure smooth task execution'
            : 'No dependency conflicts detected',
    });
}

// Analyze critical path
async function analyzeCriticalPath(taskId: string) {
    // This is a simplified critical path analysis
    // In a real implementation, you'd need a more sophisticated algorithm

    const visited = new Set();
    const taskDurations = new Map();
    const criticalPath: any[] = [];

    async function calculateTaskDuration(currentTaskId: string): Promise<number> {
        if (visited.has(currentTaskId)) {
            return taskDurations.get(currentTaskId) || 0;
        }

        visited.add(currentTaskId);

        // Get task details (simplified duration calculation)
        const task = await db
            .select({
                id: tickets.id,
                ticketNumber: tickets.ticketNumber,
                title: tickets.title,
                status: tickets.status,
                createdAt: tickets.createdAt,
                updatedAt: tickets.updatedAt,
                completedAt: tickets.completedAt,
            })
            .from(tickets)
            .where(eq(tickets.id, currentTaskId))
            .limit(1);

        if (!task.length) return 0;

        let duration = 0;
        if (task[0].completedAt && task[0].createdAt) {
            duration = Math.ceil((new Date(task[0].completedAt).getTime() - new Date(task[0].createdAt).getTime()) / (1000 * 60 * 60));
        } else if (task[0].updatedAt && task[0].createdAt) {
            duration = Math.ceil((new Date(task[0].updatedAt).getTime() - new Date(task[0].createdAt).getTime()) / (1000 * 60 * 60));
        } else {
            // Estimated duration based on task type and priority
            duration = task[0].status === 'closed' ? 4 : 8; // hours
        }

        // Get dependencies
        const dependencies = await db
            .select({
                dependsOnTaskId: taskDependencies.dependsOnTaskId,
            })
            .from(taskDependencies)
            .where(and(
                eq(taskDependencies.taskId, currentTaskId),
                eq(taskDependencies.isActive, true)
            ));

        let maxDepDuration = 0;
        for (const dep of dependencies) {
            const depDuration = await calculateTaskDuration(dep.dependsOnTaskId);
            maxDepDuration = Math.max(maxDepDuration, depDuration);
        }

        const totalDuration = duration + maxDepDuration;
        taskDurations.set(currentTaskId, totalDuration);

        return totalDuration;
    }

    const totalDuration = await calculateTaskDuration(taskId);

    return NextResponse.json({
        analysisType: 'critical_path',
        taskId,
        totalEstimatedDuration: totalDuration,
        taskDurations: Object.fromEntries(taskDurations),
        criticalPath,
        recommendation: totalDuration > 40
            ? 'Critical path is quite long. Consider parallelizing tasks or reducing dependencies'
            : 'Critical path duration is reasonable',
    });
}

// Analyze dependency impact
async function analyzeDependencyImpact(taskId: string) {
    // Find all tasks that depend on this task (downstream impact)
    const downstreamTasks = await findDownstreamTasks(taskId);

    // Find all tasks this task depends on (upstream dependencies)
    const upstreamDependencies = await db
        .select({
            id: taskDependencies.id,
            dependsOnTaskId: taskDependencies.dependsOnTaskId,
            dependencyType: taskDependencies.dependencyType,
        })
        .from(taskDependencies)
        .where(and(
            eq(taskDependencies.taskId, taskId),
            eq(taskDependencies.isActive, true)
        ));

    const upstreamTaskIds = upstreamDependencies.map(d => d.dependsOnTaskId);
    const upstreamTasks = upstreamTaskIds.length > 0
        ? await db
            .select({
                id: tickets.id,
                ticketNumber: tickets.ticketNumber,
                title: tickets.title,
                status: tickets.status,
                priority: tickets.priority,
            })
            .from(tickets)
            .where(inArray(tickets.id, upstreamTaskIds))
        : [];

    // Calculate impact scores
    const downstreamImpact = downstreamTasks.length;
    const upstreamImpact = upstreamTasks.length;
    const totalImpact = downstreamImpact + upstreamImpact;

    return NextResponse.json({
        analysisType: 'dependency_impact',
        taskId,
        impactScore: totalImpact,
        downstreamImpact: {
            count: downstreamTasks.length,
            tasks: downstreamTasks.slice(0, 10), // Limit to first 10 for performance
        },
        upstreamImpact: {
            count: upstreamTasks.length,
            tasks: upstreamTasks,
        },
        riskLevel: totalImpact > 10 ? 'high' : totalImpact > 5 ? 'medium' : 'low',
        recommendation: totalImpact > 5
            ? 'This task has significant dependencies. Monitor closely and ensure proper coordination.'
            : 'Task has manageable dependency impact.',
    });
}

// Helper function to find all downstream tasks
async function findDownstreamTasks(taskId: string, visited = new Set(), depth = 0): Promise<any[]> {
    if (visited.has(taskId) || depth > 10) { // Prevent infinite recursion
        return [];
    }

    visited.add(taskId);

    const dependentTasks = await db
        .select({
            id: taskDependencies.taskId,
            dependencyType: taskDependencies.dependencyType,
        })
        .from(taskDependencies)
        .where(and(
            eq(taskDependencies.dependsOnTaskId, taskId),
            eq(taskDependencies.isActive, true)
        ));

    const result: any[] = [];

    for (const dep of dependentTasks) {
        // Get task details
        const taskDetails = await db
            .select({
                id: tickets.id,
                ticketNumber: tickets.ticketNumber,
                title: tickets.title,
                status: tickets.status,
                priority: tickets.priority,
            })
            .from(tickets)
            .where(eq(tickets.id, dep.taskId))
            .limit(1);

        if (taskDetails.length > 0) {
            const taskWithDepth = {
                ...taskDetails[0],
                dependencyType: dep.dependencyType,
                depth,
            };
            result.push(taskWithDepth);

            // Recursively find downstream tasks
            const downstream = await findDownstreamTasks(dep.taskId, visited, depth + 1);
            result.push(...downstream);
        }
    }

    return result;
}

// POST resolve dependency conflicts
export async function POST(request: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json();
        const { operation, data } = body;

        if (operation === 'resolve_conflict') {
            const validatedData = resolveConflictSchema.parse(data);

            // Get the dependency to resolve
            const dependency = await db
                .select()
                .from(taskDependencies)
                .where(eq(taskDependencies.id, validatedData.dependencyId))
                .limit(1);

            if (!dependency.length) {
                return NextResponse.json(
                    { error: 'Dependency not found' },
                    { status: 404 }
                );
            }

            const currentDependency = dependency[0];
            let resolutionResult;

            switch (validatedData.resolutionAction) {
                case 'remove_dependency':
                    await db.delete(taskDependencies).where(eq(taskDependencies.id, validatedData.dependencyId));
                    resolutionResult = { action: 'removed', dependencyId: validatedData.dependencyId };
                    break;

                case 'reverse_dependency':
                    // Create reverse dependency
                    const [reversedDependency] = await db
                        .insert(taskDependencies)
                        .values({
                            taskId: currentDependency.dependsOnTaskId,
                            dependsOnTaskId: currentDependency.taskId,
                            dependencyType: currentDependency.dependencyType,
                            description: `Reversed dependency: ${validatedData.resolutionNotes || 'Automatic reversal'}`,
                            createdBy: currentUser.id,
                        })
                        .returning();

                    // Remove original dependency
                    await db.delete(taskDependencies).where(eq(taskDependencies.id, validatedData.dependencyId));

                    resolutionResult = { action: 'reversed', newDependency: reversedDependency };
                    break;

                case 'modify_priority':
                    // Modify priority of dependent task
                    if (validatedData.newPriority) {
                        const priorityScore = {
                            critical: 100,
                            high: 75,
                            medium: 50,
                            low: 25,
                        }[validatedData.newPriority];

                        await db
                            .update(taskPriorities)
                            .set({
                                priority: validatedData.newPriority,
                                priorityScore,
                                updatedAt: new Date(),
                                updatedBy: currentUser.id,
                            })
                            .where(eq(taskPriorities.taskId, currentDependency.dependsOnTaskId));

                        resolutionResult = {
                            action: 'priority_modified',
                            taskId: currentDependency.dependsOnTaskId,
                            newPriority: validatedData.newPriority
                        };
                    }
                    break;

                case 'add_mediator':
                    // This would involve creating a mediator task between the two tasks
                    // Simplified implementation for this example
                    resolutionResult = {
                        action: 'mediator_suggested',
                        note: 'Mediator task creation requires additional implementation'
                    };
                    break;

                default:
                    return NextResponse.json(
                        { error: 'Invalid resolution action' },
                        { status: 400 }
                    );
            }

            // Create audit log entry
            await db.insert(taskStatusAuditLog).values({
                taskId: currentDependency.taskId,
                entityType: 'task_dependency',
                entityId: validatedData.dependencyId,
                field: 'conflict_resolved',
                oldValue: JSON.stringify(currentDependency),
                newValue: JSON.stringify(resolutionResult),
                changeReason: validatedData.resolutionNotes || 'Dependency conflict resolved',
                changeType: 'manual',
                userId: currentUser.id,
                ipAddress: request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown',
                userAgent: request.headers.get('user-agent') || 'unknown',
                metadata: {
                    resolutionAction: validatedData.resolutionAction,
                    originalDependency: currentDependency,
                },
            });

            return NextResponse.json({
                message: 'Dependency conflict resolved successfully',
                resolution: resolutionResult,
            });
        }

        return NextResponse.json(
            { error: 'Invalid operation. Use resolve_conflict operation.' },
            { status: 400 }
        );
    } catch (error) {
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: 'Validation failed', details: error.errors },
                { status: 400 }
            );
        }

        console.error('Error resolving dependency conflict:', error);
        return NextResponse.json(
            { error: 'Failed to resolve dependency conflict' },
            { status: 500 }
        );
    }
}