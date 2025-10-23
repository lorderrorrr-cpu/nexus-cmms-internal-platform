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
    locations,
    assets
} from '@/db/schema/cmms';
import { eq, and, or, desc, gte, lte, between, count, avg, sum } from 'drizzle-orm';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';

// Validation schemas
const analyticsQuerySchema = z.object({
    startDate: z.string().datetime().optional(),
    endDate: z.string().datetime().optional(),
    locationIds: z.array(z.string().uuid()).optional(),
    userIds: z.array(z.string().uuid()).optional(),
    taskTypes: z.array(z.string()).optional(),
    statuses: z.array(z.string()).optional(),
    priorities: z.array(z.string()).optional(),
    groupBy: z.enum(['day', 'week', 'month', 'quarter', 'year']).optional().default('day'),
    metrics: z.array(z.string()).optional(),
});

// GET comprehensive task analytics
export async function GET(request: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { searchParams } = new URL(request.url);
        const reportType = searchParams.get('reportType') || 'overview';

        switch (reportType) {
            case 'overview':
                return await getOverviewAnalytics(searchParams);
            case 'performance':
                return await getPerformanceAnalytics(searchParams);
            case 'completion_rates':
                return await getCompletionRatesAnalytics(searchParams);
            case 'sla_compliance':
                return await getSLAComplianceAnalytics(searchParams);
            case 'dependency_analysis':
                return await getDependencyAnalytics(searchParams);
            case 'trend_analysis':
                return await getTrendAnalytics(searchParams);
            case 'resource_utilization':
                return await getResourceUtilizationAnalytics(searchParams);
            case 'quality_metrics':
                return await getQualityMetricsAnalytics(searchParams);
            default:
                return NextResponse.json(
                    { error: 'Invalid report type specified' },
                    { status: 400 }
                );
        }
    } catch (error) {
        console.error('Error in task analytics GET:', error);
        return NextResponse.json(
            { error: 'Failed to generate task analytics' },
            { status: 500 }
        );
    }

    async function getOverviewAnalytics(searchParams: URLSearchParams) {
        const queryData = analyticsQuerySchema.parse({
            startDate: searchParams.get('startDate'),
            endDate: searchParams.get('endDate'),
            locationIds: searchParams.get('locationIds')?.split(','),
            userIds: searchParams.get('userIds')?.split(','),
            taskTypes: searchParams.get('taskTypes')?.split(','),
            statuses: searchParams.get('statuses')?.split(','),
            priorities: searchParams.get('priorities')?.split(','),
            groupBy: searchParams.get('groupBy') || 'day',
            metrics: searchParams.get('metrics')?.split(','),
        });

        const now = new Date();
        const defaultStartDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        const startDate = queryData.startDate ? new Date(queryData.startDate) : defaultStartDate;
        const endDate = queryData.endDate ? new Date(queryData.endDate) : now;

        // Build base conditions
        let baseConditions = [
            gte(tickets.createdAt, startDate),
            lte(tickets.createdAt, endDate)
        ];

        if (queryData.locationIds?.length) {
            baseConditions.push(inArray(tickets.locationId, queryData.locationIds));
        }
        if (queryData.taskTypes?.length) {
            baseConditions.push(inArray(tickets.type, queryData.taskTypes as any[]));
        }
        if (queryData.statuses?.length) {
            baseConditions.push(inArray(tickets.status, queryData.statuses as any[]));
        }
        if (queryData.priorities?.length) {
            baseConditions.push(inArray(tickets.priority, queryData.priorities as any[]));
        }

        // Get overview metrics
        const [
            totalTasks,
            completedTasks,
            inProgressTasks,
            overdueTasks,
            highPriorityTasks,
            criticalTasks
        ] = await Promise.all([
            db.select({ count: count() }).from(tickets).where(and(...baseConditions)),
            db.select({ count: count() }).from(tickets).where(and(
                ...baseConditions,
                or(eq(tickets.status, 'completed'), eq(tickets.status, 'closed'), eq(tickets.status, 'approved'))
            )),
            db.select({ count: count() }).from(tickets).where(and(
                ...baseConditions,
                or(eq(tickets.status, 'assigned'), eq(tickets.status, 'acknowledged'), eq(tickets.status, 'on_progress'))
            )),
            db.select({ count: count() }).from(tickets).where(and(
                ...baseConditions,
                isNotNull(tickets.dueDate),
                lt(tickets.dueDate, new Date()),
                or(eq(tickets.status, 'assigned'), eq(tickets.status, 'acknowledged'), eq(tickets.status, 'on_progress'))
            )),
            db.select({ count: count() }).from(tickets).where(and(
                ...baseConditions,
                eq(tickets.priority, 'high')
            )),
            db.select({ count: count() }).from(tickets).where(and(
                ...baseConditions,
                eq(tickets.priority, 'critical')
            )),
        ]);

        // Get task distribution by status
        const statusDistribution = await db
            .select({
                status: tickets.status,
                count: count(),
            })
            .from(tickets)
            .where(and(...baseConditions))
            .groupBy(tickets.status);

        // Get task distribution by type
        const typeDistribution = await db
            .select({
                type: tickets.type,
                count: count(),
            })
            .from(tickets)
            .where(and(...baseConditions))
            .groupBy(tickets.type);

        // Get task distribution by priority
        const priorityDistribution = await db
            .select({
                priority: tickets.priority,
                count: count(),
            })
            .from(tickets)
            .where(and(...baseConditions))
            .groupBy(tickets.priority);

        // Calculate metrics
        const totalTasksCount = totalTasks[0]?.count || 0;
        const completedTasksCount = completedTasks[0]?.count || 0;
        const inProgressTasksCount = inProgressTasks[0]?.count || 0;
        const overdueTasksCount = overdueTasks[0]?.count || 0;
        const highPriorityTasksCount = highPriorityTasks[0]?.count || 0;
        const criticalTasksCount = criticalTasks[0]?.count || 0;

        const completionRate = totalTasksCount > 0 ? (completedTasksCount / totalTasksCount) * 100 : 0;
        const overdueRate = totalTasksCount > 0 ? (overdueTasksCount / totalTasksCount) * 100 : 0;
        const highPriorityRate = totalTasksCount > 0 ? (highPriorityTasksCount / totalTasksCount) * 100 : 0;
        const criticalRate = totalTasksCount > 0 ? (criticalTasksCount / totalTasksCount) * 100 : 0;

        return NextResponse.json({
            reportType: 'overview',
            period: {
                startDate: startDate.toISOString(),
                endDate: endDate.toISOString(),
            },
            summary: {
                totalTasks: totalTasksCount,
                completedTasks: completedTasksCount,
                inProgressTasks: inProgressTasksCount,
                overdueTasks: overdueTasksCount,
                highPriorityTasks: highPriorityTasksCount,
                criticalTasks: criticalTasksCount,
                completionRate: Math.round(completionRate * 100) / 100,
                overdueRate: Math.round(overdueRate * 100) / 100,
                highPriorityRate: Math.round(highPriorityRate * 100) / 100,
                criticalRate: Math.round(criticalRate * 100) / 100,
            },
            distributions: {
                byStatus: statusDistribution,
                byType: typeDistribution,
                byPriority: priorityDistribution,
            },
            insights: generateOverviewInsights({
                totalTasksCount,
                completedTasksCount,
                overdueTasksCount,
                completionRate,
                overdueRate,
                criticalRate,
            }),
        });
    }

    function generateOverviewInsights(metrics: any): string[] {
        const insights: string[] = [];

        if (metrics.completionRate > 80) {
            insights.push('Excellent completion rate - workflow is performing well');
        } else if (metrics.completionRate < 50) {
            insights.push('Low completion rate - review workflow processes and resource allocation');
        }

        if (metrics.overdueRate > 20) {
            insights.push('High overdue rate - consider adjusting SLA expectations or resource allocation');
        }

        if (metrics.criticalRate > 15) {
            insights.push('High proportion of critical tasks - review preventive maintenance schedules');
        }

        if (metrics.totalTasksCount === 0) {
            insights.push('No tasks found in the specified period - adjust date range or filters');
        }

        return insights;
    }

    async function getPerformanceAnalytics(searchParams: URLSearchParams) {
        const startDate = new Date(searchParams.get('startDate') || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));
        const endDate = new Date(searchParams.get('endDate') || new Date());

        // Get technician performance metrics
        const technicianPerformance = await db
            .select({
                technicianId: tickets.assignedTechnicianId,
                technicianName: userProfiles.name,
                totalTasks: count(),
                completedTasks: count(
                    or(eq(tickets.status, 'completed'), eq(tickets.status, 'closed'), eq(tickets.status, 'approved'))
                ),
                averageResponseTime: avg(tickets.responseTime),
                averageResolutionTime: avg(tickets.resolutionTime),
                slaBreachCount: count(tickets.slaBreach),
            })
            .from(tickets)
            .leftJoin(userProfiles, eq(tickets.assignedTechnicianId, userProfiles.id))
            .where(and(
                gte(tickets.createdAt, startDate),
                lte(tickets.createdAt, endDate),
                isNotNull(tickets.assignedTechnicianId)
            ))
            .groupBy(tickets.assignedTechnicianId, userProfiles.name)
            .orderBy(desc(count()));

        // Calculate completion rates and SLA compliance
        const performanceData = technicianPerformance.map(tech => {
            const completionRate = tech.totalTasks > 0 ? (tech.completedTasks / tech.totalTasks) * 100 : 0;
            const slaComplianceRate = tech.totalTasks > 0 ? ((tech.totalTasks - tech.slaBreachCount) / tech.totalTasks) * 100 : 0;

            return {
                ...tech,
                completionRate: Math.round(completionRate * 100) / 100,
                slaComplianceRate: Math.round(slaComplianceRate * 100) / 100,
                performance: calculatePerformanceScore(completionRate, slaComplianceRate),
            };
        });

        return NextResponse.json({
            reportType: 'performance',
            period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
            technicians: performanceData,
            insights: generatePerformanceInsights(performanceData),
        });
    }

    function calculatePerformanceScore(completionRate: number, slaComplianceRate: number): string {
        const averageRate = (completionRate + slaComplianceRate) / 2;

        if (averageRate >= 90) return 'excellent';
        if (averageRate >= 80) return 'good';
        if (averageRate >= 70) return 'average';
        if (averageRate >= 60) return 'below_average';
        return 'poor';
    }

    function generatePerformanceInsights(performanceData: any[]): string[] {
        const insights: string[] = [];

        if (performanceData.length === 0) {
            insights.push('No technician performance data available for the selected period');
            return insights;
        }

        const topPerformers = performanceData.filter(t => t.performance === 'excellent').length;
        const poorPerformers = performanceData.filter(t => t.performance === 'poor').length;

        if (topPerformers > 0) {
            insights.push(`${topPerformers} technician(s) with excellent performance - consider recognizing achievements`);
        }

        if (poorPerformers > 0) {
            insights.push(`${poorPerformers} technician(s) need performance improvement support`);
        }

        const avgCompletionRate = performanceData.reduce((sum, t) => sum + t.completionRate, 0) / performanceData.length;
        if (avgCompletionRate < 70) {
            insights.push('Team average completion rate is below 70% - review training and resource allocation');
        }

        return insights;
    }

    async function getCompletionRatesAnalytics(searchParams: URLSearchParams) {
        const startDate = new Date(searchParams.get('startDate') || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));
        const endDate = new Date(searchParams.get('endDate') || new Date());

        // Get completion validation data
        const validationData = await db
            .select({
                completionStatus: taskCompletionValidation.completionStatus,
                count: count(),
                averageRetries: avg(taskCompletionValidation.retryCount),
            })
            .from(taskCompletionValidation)
            .innerJoin(tickets, eq(taskCompletionValidation.taskId, tickets.id))
            .where(and(
                gte(tickets.createdAt, startDate),
                lte(tickets.createdAt, endDate)
            ))
            .groupBy(taskCompletionValidation.completionStatus);

        // Get milestone completion data
        const milestoneData = await db
            .select({
                status: taskMilestones.status,
                count: count(),
                averageCompletion: avg(taskMilestones.completionPercentage),
            })
            .from(taskMilestones)
            .innerJoin(tickets, eq(taskMilestones.taskId, tickets.id))
            .where(and(
                gte(tickets.createdAt, startDate),
                lte(tickets.createdAt, endDate)
            ))
            .groupBy(taskMilestones.status);

        // Get task progression data
        const progressionData = await db
            .select({
                status: taskStatusProgress.status,
                count: count(),
                averageCompletion: avg(taskStatusProgress.completionPercentage),
            })
            .from(taskStatusProgress)
            .innerJoin(tickets, eq(taskStatusProgress.taskId, tickets.id))
            .where(and(
                gte(tickets.createdAt, startDate),
                lte(tickets.createdAt, endDate)
            ))
            .groupBy(taskStatusProgress.status);

        return NextResponse.json({
            reportType: 'completion_rates',
            period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
            validationMetrics: validationData,
            milestoneMetrics: milestoneData,
            progressionMetrics: progressionData,
            insights: generateCompletionInsights(validationData, milestoneData, progressionData),
        });
    }

    function generateCompletionInsights(validationData: any[], milestoneData: any[], progressionData: any[]): string[] {
        const insights: string[] = [];

        const validatedCount = validationData.find(d => d.completionStatus === 'validated')?.count || 0;
        const failedCount = validationData.find(d => d.completionStatus === 'failed')?.count || 0;
        const totalValidations = validationData.reduce((sum, d) => sum + d.count, 0);

        if (totalValidations > 0) {
            const validationRate = (validatedCount / totalValidations) * 100;
            const failureRate = (failedCount / totalValidations) * 100;

            if (validationRate > 85) {
                insights.push('High validation success rate - quality standards are being met');
            } else if (validationRate < 60) {
                insights.push('Low validation success rate - review quality control processes');
            }

            if (failureRate > 20) {
                insights.push('High failure rate in validations - investigate root causes');
            }
        }

        return insights;
    }

    async function getSLAComplianceAnalytics(searchParams: URLSearchParams) {
        const startDate = new Date(searchParams.get('startDate') || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));
        const endDate = new Date(searchParams.get('endDate') || new Date());

        const slaData = await db
            .select({
                priority: tickets.priority,
                totalTasks: count(),
                breachedTasks: count(tickets.slaBreach),
                averageResponseTime: avg(tickets.responseTime),
                averageResolutionTime: avg(tickets.resolutionTime),
            })
            .from(tickets)
            .where(and(
                gte(tickets.createdAt, startDate),
                lte(tickets.createdAt, endDate),
                isNotNull(tickets.responseTime),
                isNotNull(tickets.resolutionTime)
            ))
            .groupBy(tickets.priority);

        const slaComplianceData = slaData.map(sla => {
            const complianceRate = sla.totalTasks > 0 ? ((sla.totalTasks - sla.breachedTasks) / sla.totalTasks) * 100 : 0;

            return {
                ...sla,
                complianceRate: Math.round(complianceRate * 100) / 100,
                breachRate: Math.round(((sla.breachedTasks / sla.totalTasks) * 100) * 100) / 100,
            };
        });

        return NextResponse.json({
            reportType: 'sla_compliance',
            period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
            slaMetrics: slaComplianceData,
            insights: generateSLAInsights(slaComplianceData),
        });
    }

    function generateSLAInsights(slaData: any[]): string[] {
        const insights: string[] = [];

        const criticalSLA = slaData.find(s => s.priority === 'critical');
        const highSLA = slaData.find(s => s.priority === 'high');

        if (criticalSLA && criticalSLA.complianceRate < 95) {
            insights.push('Critical task SLA compliance is below 95% - immediate attention required');
        }

        if (highSLA && highSLA.complianceRate < 85) {
            insights.push('High priority task SLA compliance could be improved');
        }

        const avgComplianceRate = slaData.reduce((sum, s) => sum + s.complianceRate, 0) / slaData.length;
        if (avgComplianceRate < 80) {
            insights.push('Overall SLA compliance is below 80% - review resource allocation and processes');
        }

        return insights;
    }

    async function getDependencyAnalytics(searchParams: URLSearchParams) {
        const startDate = new Date(searchParams.get('startDate') || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));
        const endDate = new Date(searchParams.get('endDate') || new Date());

        // Get dependency statistics
        const dependencyStats = await db
            .select({
                dependencyType: taskDependencies.dependencyType,
                count: count(),
            })
            .from(taskDependencies)
            .innerJoin(tickets, eq(taskDependencies.taskId, tickets.id))
            .where(and(
                gte(tickets.createdAt, startDate),
                lte(tickets.createdAt, endDate),
                eq(taskDependencies.isActive, true)
            ))
            .groupBy(taskDependencies.dependencyType);

        // Get tasks with most dependencies
        const tasksWithMostDeps = await db
            .select({
                taskId: taskDependencies.taskId,
                ticketNumber: tickets.ticketNumber,
                ticketTitle: tickets.title,
                dependencyCount: count(),
            })
            .from(taskDependencies)
            .innerJoin(tickets, eq(taskDependencies.taskId, tickets.id))
            .where(and(
                gte(tickets.createdAt, startDate),
                lte(tickets.createdAt, endDate),
                eq(taskDependencies.isActive, true)
            ))
            .groupBy(taskDependencies.taskId, tickets.ticketNumber, tickets.title)
            .orderBy(desc(count()))
            .limit(10);

        // Get tasks that are most depended upon
        const mostDependedUponTasks = await db
            .select({
                taskId: taskDependencies.dependsOnTaskId,
                ticketNumber: tickets.ticketNumber,
                ticketTitle: tickets.title,
                dependedUponCount: count(),
            })
            .from(taskDependencies)
            .innerJoin(tickets, eq(taskDependencies.dependsOnTaskId, tickets.id))
            .where(and(
                gte(tickets.createdAt, startDate),
                lte(tickets.createdAt, endDate),
                eq(taskDependencies.isActive, true)
            ))
            .groupBy(taskDependencies.dependsOnTaskId, tickets.ticketNumber, tickets.title)
            .orderBy(desc(count()))
            .limit(10);

        return NextResponse.json({
            reportType: 'dependency_analysis',
            period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
            dependencyStats,
            tasksWithMostDependencies: tasksWithMostDeps,
            mostDependedUponTasks,
            insights: generateDependencyInsights(dependencyStats, tasksWithMostDeps),
        });
    }

    function generateDependencyInsights(dependencyStats: any[], tasksWithMostDeps: any[]): string[] {
        const insights: string[] = [];

        const totalDependencies = dependencyStats.reduce((sum, s) => sum + s.count, 0);
        if (totalDependencies > 100) {
            insights.push('High number of task dependencies - consider simplifying workflows');
        }

        const maxDeps = tasksWithMostDeps[0]?.dependencyCount || 0;
        if (maxDeps > 10) {
            insights.push('Some tasks have excessive dependencies - risk of bottlenecks');
        }

        return insights;
    }

    async function getTrendAnalytics(searchParams: URLSearchParams) {
        const groupBy = searchParams.get('groupBy') || 'day';
        const startDate = new Date(searchParams.get('startDate') || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));
        const endDate = new Date(searchParams.get('endDate') || new Date());

        // Get task creation trends
        const creationTrends = await db
            .select({
                date: sql`DATE_TRUNC(${groupBy}, ${tickets.createdAt})`.as('date'),
                count: count(),
            })
            .from(tickets)
            .where(and(
                gte(tickets.createdAt, startDate),
                lte(tickets.createdAt, endDate)
            ))
            .groupBy(sql`DATE_TRUNC(${groupBy}, ${tickets.createdAt})`)
            .orderBy(sql`DATE_TRUNC(${groupBy}, ${tickets.createdAt})`);

        // Get task completion trends
        const completionTrends = await db
            .select({
                date: sql`DATE_TRUNC(${groupBy}, ${tickets.completedAt})`.as('date'),
                count: count(),
            })
            .from(tickets)
            .where(and(
                gte(tickets.completedAt, startDate),
                lte(tickets.completedAt, endDate),
                isNotNull(tickets.completedAt)
            ))
            .groupBy(sql`DATE_TRUNC(${groupBy}, ${tickets.completedAt})`)
            .orderBy(sql`DATE_TRUNC(${groupBy}, ${tickets.completedAt})`);

        return NextResponse.json({
            reportType: 'trend_analysis',
            period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
            groupBy,
            creationTrends,
            completionTrends,
            insights: generateTrendInsights(creationTrends, completionTrends),
        });
    }

    function generateTrendInsights(creationTrends: any[], completionTrends: any[]): string[] {
        const insights: string[] = [];

        if (creationTrends.length > 1) {
            const recentCreations = creationTrends.slice(-7).reduce((sum, t) => sum + t.count, 0);
            const earlierCreations = creationTrends.slice(-14, -7).reduce((sum, t) => sum + t.count, 0);

            if (recentCreations > earlierCreations * 1.2) {
                insights.push('Task creation rate is increasing - ensure adequate resources');
            } else if (recentCreations < earlierCreations * 0.8) {
                insights.push('Task creation rate is decreasing - positive trend or investigate cause');
            }
        }

        return insights;
    }

    async function getResourceUtilizationAnalytics(searchParams: URLSearchParams) {
        const startDate = new Date(searchParams.get('startDate') || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));
        const endDate = new Date(searchParams.get('endDate') || new Date());

        const resourceUtilization = await db
            .select({
                technicianId: tickets.assignedTechnicianId,
                technicianName: userProfiles.name,
                totalTasks: count(),
                activeTasks: count(
                    or(eq(tickets.status, 'assigned'), eq(tickets.status, 'acknowledged'), eq(tickets.status, 'on_progress'))
                ),
                maxConcurrentTickets: userProfiles.maxConcurrentTickets,
                utilizationRate: sql`(${count(or(eq(tickets.status, 'assigned'), eq(tickets.status, 'acknowledged'), eq(tickets.status, 'on_progress')))}::float / NULLIF(${userProfiles.maxConcurrentTickets}, 0)) * 100`,
            })
            .from(tickets)
            .leftJoin(userProfiles, eq(tickets.assignedTechnicianId, userProfiles.id))
            .where(and(
                gte(tickets.createdAt, startDate),
                lte(tickets.createdAt, endDate),
                isNotNull(tickets.assignedTechnicianId)
            ))
            .groupBy(tickets.assignedTechnicianId, userProfiles.name, userProfiles.maxConcurrentTickets);

        return NextResponse.json({
            reportType: 'resource_utilization',
            period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
            resourceUtilization,
            insights: generateResourceInsights(resourceUtilization),
        });
    }

    function generateResourceInsights(resourceData: any[]): string[] {
        const insights: string[] = [];

        const overutilizedTechs = resourceData.filter(r => r.utilizationRate > 90);
        const underutilizedTechs = resourceData.filter(r => r.utilizationRate < 50);

        if (overutilizedTechs.length > 0) {
            insights.push(`${overutilizedTechs.length} technician(s) are overutilized (>90%) - consider redistributing workload`);
        }

        if (underutilizedTechs.length > 0) {
            insights.push(`${underutilizedTechs.length} technician(s) are underutilized (<50%) - optimize resource allocation`);
        }

        return insights;
    }

    async function getQualityMetricsAnalytics(searchParams: URLSearchParams) {
        const startDate = new Date(searchParams.get('startDate') || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));
        const endDate = new Date(searchParams.get('endDate') || new Date());

        // Get validation quality metrics
        const qualityMetrics = await db
            .select({
                validationStatus: taskCompletionValidation.completionStatus,
                count: count(),
                averageRetries: avg(taskCompletionValidation.retryCount),
            })
            .from(taskCompletionValidation)
            .innerJoin(tickets, eq(taskCompletionValidation.taskId, tickets.id))
            .where(and(
                gte(tickets.createdAt, startDate),
                lte(tickets.createdAt, endDate)
            ))
            .groupBy(taskCompletionValidation.completionStatus);

        // Get auto-validation vs manual validation comparison
        const validationComparison = await db
            .select({
                isAutoValidated: taskCompletionValidation.isAutoValidated,
                count: count(),
                averageRetries: avg(taskCompletionValidation.retryCount),
            })
            .from(taskCompletionValidation)
            .innerJoin(tickets, eq(taskCompletionValidation.taskId, tickets.id))
            .where(and(
                gte(tickets.createdAt, startDate),
                lte(tickets.createdAt, endDate)
            ))
            .groupBy(taskCompletionValidation.isAutoValidated);

        return NextResponse.json({
            reportType: 'quality_metrics',
            period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
            qualityMetrics,
            validationComparison,
            insights: generateQualityInsights(qualityMetrics, validationComparison),
        });
    }

    function generateQualityInsights(qualityMetrics: any[], validationComparison: any[]): string[] {
        const insights: string[] = [];

        const validatedCount = qualityMetrics.find(m => m.validationStatus === 'validated')?.count || 0;
        const failedCount = qualityMetrics.find(m => m.validationStatus === 'failed')?.count || 0;
        const totalValidations = qualityMetrics.reduce((sum, m) => sum + m.count, 0);

        if (totalValidations > 0) {
            const qualityScore = (validatedCount / totalValidations) * 100;
            if (qualityScore > 90) {
                insights.push('Excellent quality score (>90%) - quality processes are effective');
            } else if (qualityScore < 70) {
                insights.push('Quality score below 70% - review quality control procedures');
            }
        }

        const autoValidated = validationComparison.find(c => c.isAutoValidated === true);
        const manualValidated = validationComparison.find(c => c.isAutoValidated === false);

        if (autoValidated && manualValidated) {
            const autoRetryRate = autoValidated.averageRetries || 0;
            const manualRetryRate = manualValidated.averageRetries || 0;

            if (autoRetryRate < manualRetryRate) {
                insights.push('Auto-validation shows better performance than manual validation');
            }
        }

        return insights;
    }
}

// Helper functions
function inArray(column: any, values: any[]) {
    return { in: [column, values] };
}

function isNotNull(column: any) {
    return { isNotNull: column };
}

function lt(column: any, value: any) {
    return { lt: [column, value] };
}

function sql(template: any, ...params: any[]) {
    // This is a placeholder for the drizzle ORM sql function
    // In a real implementation, you would import and use the actual sql function from drizzle-orm
    return template;
}