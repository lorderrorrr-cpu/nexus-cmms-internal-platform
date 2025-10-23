import {
    pgTable,
    text,
    timestamp,
    boolean,
    integer,
    decimal,
    varchar,
    uuid,
    pgEnum,
    jsonb,
    primaryKey
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { user } from "./auth";

// Enums for various entities
export const locationStatusEnum = pgEnum("location_status", ["active", "inactive", "under_construction", "decommissioned"]);
export const assetStatusEnum = pgEnum("asset_status", ["operational", "down", "under_maintenance", "retired"]);
export const ticketPriorityEnum = pgEnum("ticket_priority", ["critical", "high", "medium", "low"]);
export const ticketTypeEnum = pgEnum("ticket_type", ["pm", "cm"]);
export const ticketStatusEnum = pgEnum("ticket_status", [
    "draft",
    "open",
    "assigned",
    "acknowledged",
    "on_progress",
    "pending_review",
    "rejected",
    "resubmitted",
    "approved",
    "closed"
]);

// Enhanced task status tracking
export const taskStatusEnum = pgEnum("task_status", [
    "pending",
    "in_progress",
    "completed",
    "blocked",
    "cancelled"
]);

export const taskPriorityEnum = pgEnum("task_priority", [
    "critical",
    "high",
    "medium",
    "low"
]);

export const taskCompletionStatusEnum = pgEnum("task_completion_status", [
    "not_started",
    "in_progress",
    "waiting_validation",
    "validated",
    "failed"
]);
export const userRoleEnum = pgEnum("user_role", ["admin", "manager", "supervisor", "technician", "viewer"]);

// Locations Table (TID-based)
export const locations = pgTable("locations", {
    id: uuid("id").primaryKey().defaultRandom(),
    tid: varchar("tid", { length: 10 }).notNull().unique(), // Terminal ID like 160001
    name: varchar("name", { length: 255 }).notNull(),
    address: text("address"),
    city: varchar("city", { length: 100 }),
    province: varchar("province", { length: 100 }),
    postalCode: varchar("postal_code", { length: 10 }),
    latitude: decimal("latitude", { precision: 10, scale: 8 }),
    longitude: decimal("longitude", { precision: 11, scale: 8 }),
    operationalHours: text("operational_hours"), // JSON string for operating hours
    picName: varchar("pic_name", { length: 255 }),
    picContact: varchar("pic_contact", { length: 50 }),
    emergencyContact: varchar("emergency_contact", { length: 50 }),
    status: locationStatusEnum("status").default("active"),
    parentId: uuid("parent_id").references(() => locations.id, { onDelete: "set null" }),
    metadata: jsonb("metadata"), // Additional location data
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdBy: uuid("created_by").references(() => user.id),
    updatedBy: uuid("updated_by").references(() => user.id),
});

// Asset Categories (Hierarchical)
export const assetCategories = pgTable("asset_categories", {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 255 }).notNull(),
    description: text("description"),
    code: varchar("code", { length: 50 }).notNull().unique(),
    parentId: uuid("parent_id").references(() => assetCategories.id, { onDelete: "set null" }),
    level: integer("level").default(1),
    isActive: boolean("is_active").default(true),
    metadata: jsonb("metadata"), // Form templates, spare parts, etc.
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdBy: uuid("created_by").references(() => user.id),
    updatedBy: uuid("updated_by").references(() => user.id),
});

// Assets
export const assets = pgTable("assets", {
    id: uuid("id").primaryKey().defaultRandom(),
    assetTag: varchar("asset_tag", { length: 100 }).notNull().unique(),
    name: varchar("name", { length: 255 }).notNull(),
    description: text("description"),
    brand: varchar("brand", { length: 100 }),
    model: varchar("model", { length: 100 }),
    serialNumber: varchar("serial_number", { length: 100 }).unique(),
    categoryId: uuid("category_id").references(() => assetCategories.id, { onDelete: "restrict" }),
    locationId: uuid("location_id").references(() => locations.id, { onDelete: "restrict" }),
    status: assetStatusEnum("status").default("operational"),
    installDate: timestamp("install_date"),
    warrantyExpiryDate: timestamp("warranty_expiry_date"),
    depreciationYears: integer("depreciation_years").default(5),
    purchaseCost: decimal("purchase_cost", { precision: 15, scale: 2 }),
    currentValue: decimal("current_value", { precision: 15, scale: 2 }),
    specifications: jsonb("specifications"), // Technical specifications
    maintenanceInterval: integer("maintenance_interval"), // Days between PM
    lastMaintenanceDate: timestamp("last_maintenance_date"),
    nextMaintenanceDate: timestamp("next_maintenance_date"),
    isActive: boolean("is_active").default(true),
    metadata: jsonb("metadata"), // Additional asset data
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdBy: uuid("created_by").references(() => user.id),
    updatedBy: uuid("updated_by").references(() => user.id),
});

// SLA Matrix
export const slaMatrix = pgTable("sla_matrix", {
    id: uuid("id").primaryKey().defaultRandom(),
    priority: ticketPriorityEnum("priority").notNull(),
    responseType: varchar("response_type", { length: 50 }).notNull(), // PM or CM
    responseTimeHours: integer("response_time_hours").notNull(),
    resolutionTimeHours: integer("resolution_time_hours").notNull(),
    escalationTimeHours: integer("escalation_time_hours").default(0),
    notificationType: varchar("notification_type", { length: 50 }).default("real_time"),
    isActive: boolean("is_active").default(true),
    description: text("description"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdBy: uuid("created_by").references(() => user.id),
    updatedBy: uuid("updated_by").references(() => user.id),
});

// User Profiles (extends auth user with CMMS-specific fields)
export const userProfiles = pgTable("user_profiles", {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().unique().references(() => user.id, { onDelete: "cascade" }),
    employeeId: varchar("employee_id", { length: 50 }).unique(),
    role: userRoleEnum("role").notNull(),
    department: varchar("department", { length: 100 }),
    phoneNumber: varchar("phone_number", { length: 20 }),
    skills: jsonb("skills"), // Array of skill objects
    certifications: jsonb("certifications"), // Array of certification objects
    locationId: uuid("location_id").references(() => locations.id, { onDelete: "set null" }),
    isActive: boolean("is_active").default(true),
    maxConcurrentTickets: integer("max_concurrent_tickets").default(5),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Maintenance Templates
export const maintenanceTemplates = pgTable("maintenance_templates", {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 255 }).notNull(),
    description: text("description"),
    categoryId: uuid("category_id").references(() => assetCategories.id, { onDelete: "cascade" }),
    checklistTemplate: jsonb("checklist_template").notNull(), // JSON structure of checklist
    estimatedDuration: integer("estimated_duration"), // Minutes
    requiredSkills: jsonb("required_skills"), // Array of required skills
    requiredTools: jsonb("required_tools"), // Array of required tools
    requiredSpareParts: jsonb("required_spare_parts"), // Array of spare parts
    isActive: boolean("is_active").default(true),
    version: integer("version").default(1),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdBy: uuid("created_by").references(() => user.id),
    updatedBy: uuid("updated_by").references(() => user.id),
});

// Relations
export const locationsRelations = relations(locations, ({ one, many }) => ({
    parent: one(locations, {
        fields: [locations.parentId],
        references: [locations.id],
    }),
    children: many(locations),
    assets: many(assets),
    userProfiles: many(userProfiles),
}));

export const assetCategoriesRelations = relations(assetCategories, ({ one, many }) => ({
    parent: one(assetCategories, {
        fields: [assetCategories.parentId],
        references: [assetCategories.id],
    }),
    children: many(assetCategories),
    assets: many(assets),
    maintenanceTemplates: many(maintenanceTemplates),
}));

export const assetsRelations = relations(assets, ({ one }) => ({
    category: one(assetCategories, {
        fields: [assets.categoryId],
        references: [assetCategories.id],
    }),
    location: one(locations, {
        fields: [assets.locationId],
        references: [locations.id],
    }),
}));

export const userProfilesRelations = relations(userProfiles, ({ one }) => ({
    user: one(user, {
        fields: [userProfiles.userId],
        references: [user.id],
    }),
    location: one(locations, {
        fields: [userProfiles.locationId],
        references: [locations.id],
    }),
}));

export const maintenanceTemplatesRelations = relations(maintenanceTemplates, ({ one }) => ({
    category: one(assetCategories, {
        fields: [maintenanceTemplates.categoryId],
        references: [assetCategories.id],
    }),
}));

// Ticketing System Tables

// Tickets Table
export const tickets = pgTable("tickets", {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketNumber: varchar("ticket_number", { length: 20 }).notNull().unique(),
    title: varchar("title", { length: 255 }).notNull(),
    description: text("description").notNull(),
    type: ticketTypeEnum("type").notNull(),
    status: ticketStatusEnum("status").notNull().default("draft"),
    priority: ticketPriorityEnum("priority").notNull(),
    locationId: uuid("location_id").references(() => locations.id, { onDelete: "restrict" }),
    assetId: uuid("asset_id").references(() => assets.id, { onDelete: "set null" }),
    categoryId: uuid("category_id").references(() => assetCategories.id, { onDelete: "restrict" }),
    requesterId: uuid("requester_id").references(() => user.id, { onDelete: "restrict" }),
    assignedTechnicianId: uuid("assigned_technician_id").references(() => userProfiles.id, { onDelete: "set null" }),
    supervisorId: uuid("supervisor_id").references(() => userProfiles.id, { onDelete: "set null" }),

    // Timing fields
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    assignedAt: timestamp("assigned_at"),
    acknowledgedAt: timestamp("acknowledged_at"),
    startedAt: timestamp("started_at"),
    completedAt: timestamp("completed_at"),
    dueDate: timestamp("due_date"),

    // SLA tracking
    responseDueAt: timestamp("response_due_at"),
    resolutionDueAt: timestamp("resolution_due_at"),
    responseTime: integer("response_time"), // in minutes
    resolutionTime: integer("resolution_time"), // in minutes
    slaBreach: boolean("sla_breach").default(false),

    // Location verification
    startLatitude: decimal("start_latitude", { precision: 10, scale: 8 }),
    startLongitude: decimal("start_longitude", { precision: 11, scale: 8 }),
    endLatitude: decimal("end_latitude", { precision: 10, scale: 8 }),
    endLongitude: decimal("end_longitude", { precision: 11, scale: 8 }),

    // PM specific fields
    scheduledDate: timestamp("scheduled_date"),
    maintenanceTemplateId: uuid("maintenance_template_id").references(() => maintenanceTemplates.id, { onDelete: "set null" }),

    // CM specific fields
    incidentCategory: varchar("incident_category", { length: 100 }), // hardware, software, network, power
    rootCause: text("root_cause"),
    impactAssessment: text("impact_assessment"),

    // Resolution fields
    resolution: text("resolution"),
    resolutionNotes: text("resolution_notes"),

    // Metadata
    metadata: jsonb("metadata"),
    createdBy: uuid("created_by").references(() => user.id),
    updatedBy: uuid("updated_by").references(() => user.id),
});

// Ticket History/Activity Log
export const ticketActivities = pgTable("ticket_activities", {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketId: uuid("ticket_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
    activityType: varchar("activity_type", { length: 50 }).notNull(), // created, assigned, acknowledged, started, completed, etc.
    description: text("description").notNull(),
    oldStatus: ticketStatusEnum("old_status"),
    newStatus: ticketStatusEnum("new_status"),
    metadata: jsonb("metadata"), // Additional activity data
    createdAt: timestamp("created_at").defaultNow().notNull(),
    userId: uuid("user_id").references(() => user.id),
});

// Ticket Attachments
export const ticketAttachments = pgTable("ticket_attachments", {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketId: uuid("ticket_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
    fileName: varchar("file_name", { length: 255 }).notNull(),
    originalName: varchar("original_name", { length: 255 }).notNull(),
    mimeType: varchar("mime_type", { length: 100 }).notNull(),
    fileSize: integer("file_size").notNull(),
    filePath: varchar("file_path", { length: 500 }).notNull(),
    description: text("description"),
    attachmentType: varchar("attachment_type", { length: 50 }).notNull(), // photo, document, etc.
    uploadedAt: timestamp("uploaded_at").defaultNow().notNull(),
    uploadedBy: uuid("uploaded_by").references(() => user.id),
});

// PM Schedules
export const pmSchedules = pgTable("pm_schedules", {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 255 }).notNull(),
    description: text("description"),
    maintenanceTemplateId: uuid("maintenance_template_id").references(() => maintenanceTemplates.id, { onDelete: "cascade" }),
    assetId: uuid("asset_id").references(() => assets.id, { onDelete: "cascade" }),
    locationId: uuid("location_id").references(() => locations.id, { onDelete: "cascade" }),

    // Scheduling configuration
    recurrencePattern: varchar("recurrence_pattern", { length: 50 }).notNull(), // daily, weekly, monthly, quarterly, yearly
    recurrenceInterval: integer("recurrence_interval").default(1), // e.g., every 2 weeks
    startDate: timestamp("start_date").notNull(),
    endDate: timestamp("end_date"),

    // Time configuration
    scheduledTime: varchar("scheduled_time", { length: 5 }).default("09:00"), // HH:MM format
    durationDays: integer("duration_days").default(1),

    // Assignment preferences
    preferredTechnicianId: uuid("preferred_technician_id").references(() => userProfiles.id, { onDelete: "set null" }),
    autoAssign: boolean("auto_assign").default(true),

    // Status
    isActive: boolean("is_active").default(true),
    lastGeneratedDate: timestamp("last_generated_date"),
    nextGenerationDate: timestamp("next_generation_date"),

    // Metadata
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    createdBy: uuid("created_by").references(() => user.id),
    updatedBy: uuid("updated_by").references(() => user.id),
});

// Ticket Relations
export const ticketsRelations = relations(tickets, ({ one, many }) => ({
    location: one(locations, {
        fields: [tickets.locationId],
        references: [locations.id],
    }),
    asset: one(assets, {
        fields: [tickets.assetId],
        references: [assets.id],
    }),
    category: one(assetCategories, {
        fields: [tickets.categoryId],
        references: [assetCategories.id],
    }),
    requester: one(user, {
        fields: [tickets.requesterId],
        references: [user.id],
    }),
    assignedTechnician: one(userProfiles, {
        fields: [tickets.assignedTechnicianId],
        references: [userProfiles.id],
    }),
    supervisor: one(userProfiles, {
        fields: [tickets.supervisorId],
        references: [userProfiles.id],
    }),
    maintenanceTemplate: one(maintenanceTemplates, {
        fields: [tickets.maintenanceTemplateId],
        references: [maintenanceTemplates.id],
    }),
    activities: many(ticketActivities),
    attachments: many(ticketAttachments),
}));

export const ticketActivitiesRelations = relations(ticketActivities, ({ one }) => ({
    ticket: one(tickets, {
        fields: [ticketActivities.ticketId],
        references: [tickets.id],
    }),
    user: one(user, {
        fields: [ticketActivities.userId],
        references: [user.id],
    }),
}));

export const ticketAttachmentsRelations = relations(ticketAttachments, ({ one }) => ({
    ticket: one(tickets, {
        fields: [ticketAttachments.ticketId],
        references: [tickets.id],
    }),
    uploadedByUser: one(user, {
        fields: [ticketAttachments.uploadedBy],
        references: [user.id],
    }),
}));

export const pmSchedulesRelations = relations(pmSchedules, ({ one, many }) => ({
    maintenanceTemplate: one(maintenanceTemplates, {
        fields: [pmSchedules.maintenanceTemplateId],
        references: [maintenanceTemplates.id],
    }),
    asset: one(assets, {
        fields: [pmSchedules.assetId],
        references: [assets.id],
    }),
    location: one(locations, {
        fields: [pmSchedules.locationId],
        references: [locations.id],
    }),
    preferredTechnician: one(userProfiles, {
        fields: [pmSchedules.preferredTechnicianId],
        references: [userProfiles.id],
    }),
}));

// Enhanced Task Management System

// Task Status Progress Tracking
export const taskStatusProgress = pgTable("task_status_progress", {
    id: uuid("id").primaryKey().defaultRandom(),
    taskId: uuid("task_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
    status: taskStatusEnum("status").notNull(),
    previousStatus: taskStatusEnum("previous_status"),
    completionPercentage: integer("completion_percentage").default(0),
    milestone: varchar("milestone", { length: 255 }),
    milestoneDescription: text("milestone_description"),
    estimatedCompletionDate: timestamp("estimated_completion_date"),
    actualCompletionDate: timestamp("actual_completion_date"),
    notes: text("notes"),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    updatedBy: uuid("updated_by").references(() => user.id),
});

// Task Dependencies
export const taskDependencies = pgTable("task_dependencies", {
    id: uuid("id").primaryKey().defaultRandom(),
    taskId: uuid("task_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
    dependsOnTaskId: uuid("depends_on_task_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
    dependencyType: varchar("dependency_type", { length: 50 }).notNull().default("finish_to_start"), // finish_to_start, start_to_start, finish_to_finish, start_to_finish
    description: text("description"),
    isActive: boolean("is_active").default(true),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    createdBy: uuid("created_by").references(() => user.id),
});

// Task Priority Management
export const taskPriorities = pgTable("task_priorities", {
    id: uuid("id").primaryKey().defaultRandom(),
    taskId: uuid("task_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
    priority: taskPriorityEnum("priority").notNull(),
    previousPriority: taskPriorityEnum("previous_priority"),
    priorityScore: integer("priority_score").default(0), // Numeric score for sorting (critical=100, high=75, medium=50, low=25)
    reason: text("reason"), // Reason for priority assignment/change
    escalationLevel: integer("escalation_level").default(0),
    escalatedAt: timestamp("escalated_at"),
    escalatedBy: uuid("escalated_by").references(() => user.id),
    autoEscalationRule: varchar("auto_escalation_rule", { length: 255 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    updatedBy: uuid("updated_by").references(() => user.id),
});

// Task Completion Validation
export const taskCompletionValidation = pgTable("task_completion_validation", {
    id: uuid("id").primaryKey().defaultRandom(),
    taskId: uuid("task_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
    completionStatus: taskCompletionStatusEnum("completion_status").notNull().default("not_started"),
    qualityGateChecklist: jsonb("quality_gate_checklist"), // Array of validation criteria
    validationResults: jsonb("validation_results"), // Results of each validation criteria
    validatorId: uuid("validator_id").references(() => userProfiles.id, { onDelete: "set null" }),
    validationDate: timestamp("validation_date"),
    validationNotes: text("validation_notes"),
    rejectionReason: text("rejection_reason"),
    retryCount: integer("retry_count").default(0),
    maxRetries: integer("max_retries").default(3),
    isAutoValidated: boolean("is_auto_validated").default(false),
    autoValidationCriteria: jsonb("auto_validation_criteria"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    validatedBy: uuid("validated_by").references(() => user.id),
});

// Next Action Suggestions
export const taskNextActions = pgTable("task_next_actions", {
    id: uuid("id").primaryKey().defaultRandom(),
    taskId: uuid("task_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
    actionType: varchar("action_type", { length: 100 }).notNull(), // create_followup, notify_stakeholder, schedule_review, etc.
    actionTitle: varchar("action_title", { length: 255 }).notNull(),
    actionDescription: text("action_description"),
    priority: taskPriorityEnum("priority").notNull().default("medium"),
    suggestedBy: varchar("suggested_by", { length: 100 }).notNull(), // system, user, rule_engine
    suggestionRule: varchar("suggestion_rule", { length: 255 }), // Rule that triggered this suggestion
    targetUserId: uuid("target_user_id").references(() => userProfiles.id, { onDelete: "set null" }),
    dueDate: timestamp("due_date"),
    isCompleted: boolean("is_completed").default(false),
    completedAt: timestamp("completed_at"),
    completedBy: uuid("completed_by").references(() => user.id),
    isAutoGenerated: boolean("is_auto_generated").default(true),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Status Change Audit Log
export const taskStatusAuditLog = pgTable("task_status_audit_log", {
    id: uuid("id").primaryKey().defaultRandom(),
    taskId: uuid("task_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
    entityType: varchar("entity_type", { length: 50 }).notNull(), // task, dependency, priority, validation
    entityId: uuid("entity_id").notNull(), // ID of the entity being changed
    field: varchar("field", { length: 100 }).notNull(), // status, priority, etc.
    oldValue: text("old_value"),
    newValue: text("new_value"),
    changeReason: text("change_reason"),
    changeType: varchar("change_type", { length: 50 }).notNull(), // manual, automatic, escalation, validation
    userId: uuid("user_id").references(() => user.id),
    ipAddress: varchar("ip_address", { length: 45 }),
    userAgent: text("user_agent"),
    timestamp: timestamp("timestamp").defaultNow().notNull(),
    metadata: jsonb("metadata"),
});

// Task Milestones
export const taskMilestones = pgTable("task_milestones", {
    id: uuid("id").primaryKey().defaultRandom(),
    taskId: uuid("task_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 255 }).notNull(),
    description: text("description"),
    targetDate: timestamp("target_date").notNull(),
    actualDate: timestamp("actual_date"),
    status: taskCompletionStatusEnum("status").notNull().default("not_started"),
    completionPercentage: integer("completion_percentage").default(0),
    deliverables: jsonb("deliverables"), // Array of expected deliverables
    isCritical: boolean("is_critical").default(false),
    sequence: integer("sequence").default(1), // Order in workflow
    dependencies: jsonb("dependencies"), // Array of milestone IDs that must be completed first
    completedBy: uuid("completed_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    updatedBy: uuid("updated_by").references(() => user.id),
});

// Enhanced Relations for Task Management
export const taskStatusProgressRelations = relations(taskStatusProgress, ({ one }) => ({
    task: one(tickets, {
        fields: [taskStatusProgress.taskId],
        references: [tickets.id],
    }),
    updatedByUser: one(user, {
        fields: [taskStatusProgress.updatedBy],
        references: [user.id],
    }),
}));

export const taskDependenciesRelations = relations(taskDependencies, ({ one }) => ({
    task: one(tickets, {
        fields: [taskDependencies.taskId],
        references: [tickets.id],
    }),
    dependsOnTask: one(tickets, {
        fields: [taskDependencies.dependsOnTaskId],
        references: [tickets.id],
    }),
    createdByUser: one(user, {
        fields: [taskDependencies.createdBy],
        references: [user.id],
    }),
}));

export const taskPrioritiesRelations = relations(taskPriorities, ({ one }) => ({
    task: one(tickets, {
        fields: [taskPriorities.taskId],
        references: [tickets.id],
    }),
    updatedByUser: one(user, {
        fields: [taskPriorities.updatedBy],
        references: [user.id],
    }),
    escalatedByUser: one(user, {
        fields: [taskPriorities.escalatedBy],
        references: [user.id],
    }),
}));

export const taskCompletionValidationRelations = relations(taskCompletionValidation, ({ one }) => ({
    task: one(tickets, {
        fields: [taskCompletionValidation.taskId],
        references: [tickets.id],
    }),
    validator: one(userProfiles, {
        fields: [taskCompletionValidation.validatorId],
        references: [userProfiles.id],
    }),
    validatedByUser: one(user, {
        fields: [taskCompletionValidation.validatedBy],
        references: [user.id],
    }),
}));

export const taskNextActionsRelations = relations(taskNextActions, ({ one }) => ({
    task: one(tickets, {
        fields: [taskNextActions.taskId],
        references: [tickets.id],
    }),
    targetUser: one(userProfiles, {
        fields: [taskNextActions.targetUserId],
        references: [userProfiles.id],
    }),
    completedByUser: one(user, {
        fields: [taskNextActions.completedBy],
        references: [user.id],
    }),
}));

export const taskMilestonesRelations = relations(taskMilestones, ({ one }) => ({
    task: one(tickets, {
        fields: [taskMilestones.taskId],
        references: [tickets.id],
    }),
    completedByUser: one(user, {
        fields: [taskMilestones.completedBy],
        references: [user.id],
    }),
    updatedByUser: one(user, {
        fields: [taskMilestones.updatedBy],
        references: [user.id],
    }),
}));