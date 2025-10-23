import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import {
    taskCompletionValidation,
    taskStatusAuditLog,
    tickets,
    taskNextActions
} from '@/db/schema/cmms';
import { eq, and, desc } from 'drizzle-orm';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';

// Validation schemas
const createTaskCompletionValidationSchema = z.object({
    taskId: z.string().uuid(),
    completionStatus: z.enum(['not_started', 'in_progress', 'waiting_validation', 'validated', 'failed']).default('not_started'),
    qualityGateChecklist: z.array(z.object({
        id: z.string(),
        criteria: z.string(),
        required: z.boolean().default(true),
        validated: z.boolean().default(false),
        notes: z.string().optional(),
    })).optional(),
    validatorId: z.string().uuid().optional(),
    validationNotes: z.string().optional(),
    maxRetries: z.number().min(0).max(10).default(3),
    isAutoValidated: z.boolean().default(false),
    autoValidationCriteria: z.record(z.any()).optional(),
});

const updateTaskCompletionValidationSchema = z.object({
    completionStatus: z.enum(['not_started', 'in_progress', 'waiting_validation', 'validated', 'failed']).optional(),
    qualityGateChecklist: z.array(z.object({
        id: z.string(),
        criteria: z.string(),
        required: z.boolean(),
        validated: z.boolean(),
        notes: z.string().optional(),
    })).optional(),
    validationResults: z.array(z.object({
        criteriaId: z.string(),
        passed: z.boolean(),
        notes: z.string().optional(),
        validatedAt: z.string().datetime().optional(),
    })).optional(),
    validatorId: z.string().uuid().optional(),
    validationNotes: z.string().optional(),
    rejectionReason: z.string().optional(),
    isAutoValidated: z.boolean().optional(),
    autoValidationCriteria: z.record(z.any()).optional(),
});

// GET all task completion validations
export async function GET(request: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { searchParams } = new URL(request.url);
        const taskId = searchParams.get('taskId');
        const completionStatus = searchParams.get('completionStatus');
        const validatorId = searchParams.get('validatorId');

        let whereConditions = [];

        if (taskId) {
            whereConditions.push(eq(taskCompletionValidation.taskId, taskId));
        }

        if (completionStatus) {
            whereConditions.push(eq(taskCompletionValidation.completionStatus, completionStatus as any));
        }

        if (validatorId) {
            whereConditions.push(eq(taskCompletionValidation.validatorId, validatorId));
        }

        const validations = await db
            .select()
            .from(taskCompletionValidation)
            .where(whereConditions.length > 0 ? and(...whereConditions) : undefined)
            .orderBy(desc(taskCompletionValidation.createdAt));

        return NextResponse.json(validations);
    } catch (error) {
        console.error('Error fetching task completion validations:', error);
        return NextResponse.json(
            { error: 'Failed to fetch task completion validations' },
            { status: 500 }
        );
    }
}

// POST create new task completion validation
export async function POST(request: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json();
        const validatedData = createTaskCompletionValidationSchema.parse(body);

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

        // Check if validation already exists for this task
        const existingValidation = await db
            .select()
            .from(taskCompletionValidation)
            .where(eq(taskCompletionValidation.taskId, validatedData.taskId))
            .limit(1);

        if (existingValidation.length) {
            return NextResponse.json(
                { error: 'Validation already exists for this task' },
                { status: 409 }
            );
        }

        // Create the validation
        const [newValidation] = await db
            .insert(taskCompletionValidation)
            .values({
                ...validatedData,
                validatedBy: currentUser.id,
            })
            .returning();

        // Create audit log entry
        await db.insert(taskStatusAuditLog).values({
            taskId: validatedData.taskId,
            entityType: 'task_completion_validation',
            entityId: newValidation.id,
            field: 'validation_created',
            oldValue: null,
            newValue: JSON.stringify({
                completionStatus: validatedData.completionStatus,
                qualityGateChecklist: validatedData.qualityGateChecklist,
            }),
            changeReason: 'Task completion validation created',
            changeType: 'manual',
            userId: currentUser.id,
            ipAddress: request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown',
            userAgent: request.headers.get('user-agent') || 'unknown',
            metadata: {
                completionStatus: validatedData.completionStatus,
                validatorId: validatedData.validatorId,
            },
        });

        return NextResponse.json(newValidation, { status: 201 });
    } catch (error) {
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: 'Validation failed', details: error.errors },
                { status: 400 }
            );
        }

        console.error('Error creating task completion validation:', error);
        return NextResponse.json(
            { error: 'Failed to create task completion validation' },
            { status: 500 }
        );
    }
}

// POST validate task completion (automated or manual validation)
export async function POST(request: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json();
        const { taskId, validationResults, validationNotes, isAutoValidated = false } = body;

        if (!taskId) {
            return NextResponse.json(
                { error: 'Task ID is required' },
                { status: 400 }
            );
        }

        // Get existing validation
        const existingValidation = await db
            .select()
            .from(taskCompletionValidation)
            .where(eq(taskCompletionValidation.taskId, taskId))
            .limit(1);

        if (!existingValidation.length) {
            return NextResponse.json(
                { error: 'No validation found for this task' },
                { status: 404 }
            );
        }

        const validation = existingValidation[0];

        // Check if max retries exceeded
        if (validation.retryCount >= validation.maxRetries) {
            return NextResponse.json(
                { error: 'Maximum retry attempts exceeded' },
                { status: 400 }
            );
        }

        // Process validation results
        let passedValidations = 0;
        let totalValidations = 0;

        if (validationResults && Array.isArray(validationResults)) {
            totalValidations = validationResults.length;
            passedValidations = validationResults.filter(r => r.passed).length;
        }

        // Determine if validation passed
        const allRequiredPassed = passedValidations === totalValidations && totalValidations > 0;
        const newStatus = allRequiredPassed ? 'validated' : 'failed';

        // Update validation
        const [updatedValidation] = await db
            .update(taskCompletionValidation)
            .set({
                completionStatus: newStatus,
                validationResults: validationResults || [],
                validationDate: new Date(),
                validationNotes: validationNotes || null,
                rejectionReason: allRequiredPassed ? null : 'Some validation criteria failed',
                retryCount: allRequiredPassed ? validation.retryCount : validation.retryCount + 1,
                isAutoValidated,
                validatedBy: currentUser.id,
                updatedAt: new Date(),
            })
            .where(eq(taskCompletionValidation.id, validation.id))
            .returning();

        // Create audit log entry
        await db.insert(taskStatusAuditLog).values({
            taskId: taskId,
            entityType: 'task_completion_validation',
            entityId: validation.id,
            field: 'validation_completed',
            oldValue: validation.completionStatus,
            newValue: newStatus,
            changeReason: isAutoValidated ? 'Automated validation completed' : 'Manual validation completed',
            changeType: isAutoValidated ? 'automatic' : 'manual',
            userId: currentUser.id,
            ipAddress: request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown',
            userAgent: request.headers.get('user-agent') || 'unknown',
            metadata: {
                validationResults,
                passedValidations,
                totalValidations,
                retryCount: updatedValidation.retryCount,
            },
        });

        // Generate next actions based on validation result
        if (allRequiredPassed) {
            // Create next actions for successful validation
            await db.insert(taskNextActions).values([
                {
                    taskId: taskId,
                    actionType: 'notify_stakeholder',
                    actionTitle: 'Notify stakeholders of successful validation',
                    actionDescription: 'Task has been successfully validated and completed',
                    priority: 'medium',
                    suggestedBy: 'system',
                    suggestionRule: 'validation_success_notification',
                    isAutoGenerated: true,
                },
                {
                    taskId: taskId,
                    actionType: 'update_project_status',
                    actionTitle: 'Update project status',
                    actionDescription: 'Update overall project status based on task completion',
                    priority: 'low',
                    suggestedBy: 'system',
                    suggestionRule: 'project_status_update',
                    isAutoGenerated: true,
                },
            ]);
        } else {
            // Create next actions for failed validation
            await db.insert(taskNextActions).values([
                {
                    taskId: taskId,
                    actionType: 'retry_validation',
                    actionTitle: 'Retry validation after corrections',
                    actionDescription: 'Address validation failures and retry validation process',
                    priority: 'high',
                    suggestedBy: 'system',
                    suggestionRule: 'validation_retry_required',
                    dueDate: new Date(Date.now() + 24 * 60 * 60 * 1000), // Due in 24 hours
                    isAutoGenerated: true,
                },
            ]);
        }

        return NextResponse.json({
            validation: updatedValidation,
            validationPassed: allRequiredPassed,
            passedValidations,
            totalValidations,
            nextActions: 'auto-generated',
        });
    } catch (error) {
        console.error('Error validating task completion:', error);
        return NextResponse.json(
            { error: 'Failed to validate task completion' },
            { status: 500 }
        );
    }
}