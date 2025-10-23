import { z } from "zod";

// Location validation schemas
export const locationSchema = z.object({
    tid: z.string().min(3, "TID must be at least 3 characters").max(10, "TID must not exceed 10 characters"),
    name: z.string().min(1, "Location name is required").max(255, "Name must not exceed 255 characters"),
    address: z.string().optional(),
    city: z.string().max(100, "City must not exceed 100 characters").optional(),
    province: z.string().max(100, "Province must not exceed 100 characters").optional(),
    postalCode: z.string().max(10, "Postal code must not exceed 10 characters").optional(),
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
    operationalHours: z.string().optional(),
    picName: z.string().max(255, "PIC name must not exceed 255 characters").optional(),
    picContact: z.string().max(50, "PIC contact must not exceed 50 characters").optional(),
    emergencyContact: z.string().max(50, "Emergency contact must not exceed 50 characters").optional(),
    status: z.enum(["active", "inactive", "under_construction", "decommissioned"]).default("active"),
    parentId: z.string().uuid().optional().nullable(),
    metadata: z.record(z.any()).optional(),
});

export const locationUpdateSchema = locationSchema.partial();

// Asset Category validation schemas
export const assetCategorySchema = z.object({
    name: z.string().min(1, "Category name is required").max(255, "Name must not exceed 255 characters"),
    description: z.string().optional(),
    code: z.string().min(1, "Category code is required").max(50, "Code must not exceed 50 characters"),
    parentId: z.string().uuid().optional().nullable(),
    level: z.coerce.number().int().min(1).default(1),
    isActive: z.boolean().default(true),
    metadata: z.record(z.any()).optional(),
});

export const assetCategoryUpdateSchema = assetCategorySchema.partial();

// Asset validation schemas
export const assetSchema = z.object({
    assetTag: z.string().min(1, "Asset tag is required").max(100, "Asset tag must not exceed 100 characters"),
    name: z.string().min(1, "Asset name is required").max(255, "Name must not exceed 255 characters"),
    description: z.string().optional(),
    brand: z.string().max(100, "Brand must not exceed 100 characters").optional(),
    model: z.string().max(100, "Model must not exceed 100 characters").optional(),
    serialNumber: z.string().max(100, "Serial number must not exceed 100 characters").optional(),
    categoryId: z.string().uuid("Invalid category ID"),
    locationId: z.string().uuid("Invalid location ID"),
    status: z.enum(["operational", "down", "under_maintenance", "retired"]).default("operational"),
    installDate: z.coerce.date().optional(),
    warrantyExpiryDate: z.coerce.date().optional(),
    depreciationYears: z.coerce.number().int().min(1).max(30).default(5),
    purchaseCost: z.coerce.number().min(0).optional(),
    currentValue: z.coerce.number().min(0).optional(),
    specifications: z.record(z.any()).optional(),
    maintenanceInterval: z.coerce.number().int().min(1).optional(),
    lastMaintenanceDate: z.coerce.date().optional(),
    nextMaintenanceDate: z.coerce.date().optional(),
    isActive: z.boolean().default(true),
    metadata: z.record(z.any()).optional(),
});

export const assetUpdateSchema = assetSchema.partial();

// SLA Matrix validation schemas
export const slaMatrixSchema = z.object({
    priority: z.enum(["critical", "high", "medium", "low"]),
    responseType: z.enum(["PM", "CM"]),
    responseTimeHours: z.coerce.number().int().min(1, "Response time must be at least 1 hour"),
    resolutionTimeHours: z.coerce.number().int().min(1, "Resolution time must be at least 1 hour"),
    escalationTimeHours: z.coerce.number().int().min(0).default(0),
    notificationType: z.string().max(50, "Notification type must not exceed 50 characters").default("real_time"),
    isActive: z.boolean().default(true),
    description: z.string().optional(),
});

export const slaMatrixUpdateSchema = slaMatrixSchema.partial();

// User Profile validation schemas
export const userProfileSchema = z.object({
    employeeId: z.string().max(50, "Employee ID must not exceed 50 characters").optional(),
    role: z.enum(["admin", "manager", "supervisor", "technician", "viewer"]),
    department: z.string().max(100, "Department must not exceed 100 characters").optional(),
    phoneNumber: z.string().max(20, "Phone number must not exceed 20 characters").optional(),
    skills: z.array(z.object({
        name: z.string(),
        level: z.enum(["beginner", "intermediate", "advanced", "expert"]),
        certification: z.string().optional(),
    })).optional(),
    certifications: z.array(z.object({
        name: z.string(),
        issuer: z.string(),
        issueDate: z.coerce.date(),
        expiryDate: z.coerce.date().optional(),
        certificateNumber: z.string().optional(),
    })).optional(),
    locationId: z.string().uuid().optional().nullable(),
    isActive: z.boolean().default(true),
    maxConcurrentTickets: z.coerce.number().int().min(1).max(20).default(5),
    metadata: z.record(z.any()).optional(),
});

export const userProfileUpdateSchema = userProfileSchema.partial();

// Maintenance Template validation schemas
export const maintenanceTemplateSchema = z.object({
    name: z.string().min(1, "Template name is required").max(255, "Name must not exceed 255 characters"),
    description: z.string().optional(),
    categoryId: z.string().uuid("Invalid category ID"),
    checklistTemplate: z.object({
        sections: z.array(z.object({
            title: z.string(),
            items: z.array(z.object({
                id: z.string(),
                type: z.enum(["text", "number", "boolean", "choice", "photo", "signature", "gps"]),
                label: z.string(),
                required: z.boolean().default(false),
                options: z.array(z.string()).optional(),
                validation: z.object({
                    min: z.number().optional(),
                    max: z.number().optional(),
                    pattern: z.string().optional(),
                }).optional(),
            })),
        })),
    }),
    estimatedDuration: z.coerce.number().int().min(1, "Duration must be at least 1 minute"),
    requiredSkills: z.array(z.string()).optional(),
    requiredTools: z.array(z.string()).optional(),
    requiredSpareParts: z.array(z.object({
        name: z.string(),
        quantity: z.number().min(1),
        unit: z.string(),
        isOptional: z.boolean().default(false),
    })).optional(),
    isActive: z.boolean().default(true),
    version: z.coerce.number().int().min(1).default(1),
});

export const maintenanceTemplateUpdateSchema = maintenanceTemplateSchema.partial();

// Query validation schemas
export const paginationSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().optional(),
    sortBy: z.string().optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export const locationQuerySchema = paginationSchema.extend({
    status: z.enum(["active", "inactive", "under_construction", "decommissioned"]).optional(),
    city: z.string().optional(),
    province: z.string().optional(),
    parentId: z.string().uuid().optional().nullable(),
});

export const assetQuerySchema = paginationSchema.extend({
    status: z.enum(["operational", "down", "under_maintenance", "retired"]).optional(),
    categoryId: z.string().uuid().optional(),
    locationId: z.string().uuid().optional(),
    brand: z.string().optional(),
    model: z.string().optional(),
});

export const assetCategoryQuerySchema = paginationSchema.extend({
    isActive: z.coerce.boolean().optional(),
    parentId: z.string().uuid().optional().nullable(),
    level: z.coerce.number().int().optional(),
});

export const userProfileQuerySchema = paginationSchema.extend({
    role: z.enum(["admin", "manager", "supervisor", "technician", "viewer"]).optional(),
    isActive: z.coerce.boolean().optional(),
    locationId: z.string().uuid().optional(),
    department: z.string().optional(),
});

export type LocationInput = z.infer<typeof locationSchema>;
export type LocationUpdateInput = z.infer<typeof locationUpdateSchema>;
export type AssetCategoryInput = z.infer<typeof assetCategorySchema>;
export type AssetCategoryUpdateInput = z.infer<typeof assetCategoryUpdateSchema>;
export type AssetInput = z.infer<typeof assetSchema>;
export type AssetUpdateInput = z.infer<typeof assetUpdateSchema>;
export type SlaMatrixInput = z.infer<typeof slaMatrixSchema>;
export type SlaMatrixUpdateInput = z.infer<typeof slaMatrixUpdateSchema>;
export type UserProfileInput = z.infer<typeof userProfileSchema>;
export type UserProfileUpdateInput = z.infer<typeof userProfileUpdateSchema>;
export type MaintenanceTemplateInput = z.infer<typeof maintenanceTemplateSchema>;
export type MaintenanceTemplateUpdateInput = z.infer<typeof maintenanceTemplateUpdateSchema>;

export type LocationQuery = z.infer<typeof locationQuerySchema>;
export type AssetQuery = z.infer<typeof assetQuerySchema>;
export type AssetCategoryQuery = z.infer<typeof assetCategoryQuerySchema>;
export type UserProfileQuery = z.infer<typeof userProfileQuerySchema>;

// Ticket validation schemas
export const ticketSchema = z.object({
    title: z.string().min(1, "Title is required").max(255, "Title must not exceed 255 characters"),
    description: z.string().min(1, "Description is required"),
    type: z.enum(["pm", "cm"]),
    status: z.enum(["draft", "open", "assigned", "acknowledged", "on_progress", "pending_review", "rejected", "resubmitted", "approved", "closed"]).default("draft"),
    priority: z.enum(["critical", "high", "medium", "low"]),
    locationId: z.string().uuid("Invalid location ID"),
    assetId: z.string().uuid("Invalid asset ID").optional().nullable(),
    categoryId: z.string().uuid("Invalid category ID").optional(),
    requesterId: z.string().uuid("Invalid requester ID"),
    assignedTechnicianId: z.string().uuid("Invalid technician ID").optional().nullable(),
    supervisorId: z.string().uuid("Invalid supervisor ID").optional().nullable(),
    dueDate: z.coerce.date().optional(),
    scheduledDate: z.coerce.date().optional(),
    maintenanceTemplateId: z.string().uuid("Invalid maintenance template ID").optional().nullable(),
    incidentCategory: z.string().max(100, "Incident category must not exceed 100 characters").optional(),
    rootCause: z.string().optional(),
    impactAssessment: z.string().optional(),
    resolution: z.string().optional(),
    resolutionNotes: z.string().optional(),
    startLatitude: z.coerce.number().min(-90).max(90).optional(),
    startLongitude: z.coerce.number().min(-180).max(180).optional(),
    endLatitude: z.coerce.number().min(-90).max(90).optional(),
    endLongitude: z.coerce.number().min(-180).max(180).optional(),
    metadata: z.record(z.any()).optional(),
});

export const ticketUpdateSchema = ticketSchema.partial();

export const pmScheduleSchema = z.object({
    name: z.string().min(1, "Schedule name is required").max(255, "Name must not exceed 255 characters"),
    description: z.string().optional(),
    maintenanceTemplateId: z.string().uuid("Invalid maintenance template ID"),
    assetId: z.string().uuid("Invalid asset ID").optional(),
    locationId: z.string().uuid("Invalid location ID").optional(),
    recurrencePattern: z.enum(["daily", "weekly", "monthly", "quarterly", "yearly"]),
    recurrenceInterval: z.coerce.number().int().min(1).default(1),
    startDate: z.coerce.date().min(new Date(), "Start date must be in the future"),
    endDate: z.coerce.date().optional(),
    scheduledTime: z.string().regex(/^([01]?[0-9]|2[0-3]):[0-5][0-9]$/, "Invalid time format. Use HH:MM").default("09:00"),
    durationDays: z.coerce.number().int().min(1).default(1),
    preferredTechnicianId: z.string().uuid("Invalid technician ID").optional().nullable(),
    autoAssign: z.boolean().default(true),
    isActive: z.boolean().default(true),
    metadata: z.record(z.any()).optional(),
});

export const pmScheduleUpdateSchema = pmScheduleSchema.partial();

export const ticketActivitySchema = z.object({
    ticketId: z.string().uuid("Invalid ticket ID"),
    activityType: z.string().min(1, "Activity type is required").max(50, "Activity type must not exceed 50 characters"),
    description: z.string().min(1, "Description is required"),
    oldStatus: z.enum(["draft", "open", "assigned", "acknowledged", "on_progress", "pending_review", "rejected", "resubmitted", "approved", "closed"]).optional(),
    newStatus: z.enum(["draft", "open", "assigned", "acknowledged", "on_progress", "pending_review", "rejected", "resubmitted", "approved", "closed"]).optional(),
    metadata: z.record(z.any()).optional(),
});

export const ticketQuerySchema = paginationSchema.extend({
    type: z.enum(["pm", "cm"]).optional(),
    status: z.enum(["draft", "open", "assigned", "acknowledged", "on_progress", "pending_review", "rejected", "resubmitted", "approved", "closed"]).optional(),
    priority: z.enum(["critical", "high", "medium", "low"]).optional(),
    locationId: z.string().uuid().optional(),
    assetId: z.string().uuid().optional(),
    categoryId: z.string().uuid().optional(),
    assignedTechnicianId: z.string().uuid().optional(),
    requesterId: z.string().uuid().optional(),
    incidentCategory: z.string().optional(),
    slaBreach: z.coerce.boolean().optional(),
    dateFrom: z.coerce.date().optional(),
    dateTo: z.coerce.date().optional(),
});

export const pmScheduleQuerySchema = paginationSchema.extend({
    isActive: z.coerce.boolean().optional(),
    maintenanceTemplateId: z.string().uuid().optional(),
    assetId: z.string().uuid().optional(),
    locationId: z.string().uuid().optional(),
    preferredTechnicianId: z.string().uuid().optional(),
    autoAssign: z.coerce.boolean().optional(),
});

export type TicketInput = z.infer<typeof ticketSchema>;
export type TicketUpdateInput = z.infer<typeof ticketUpdateSchema>;
export type PmScheduleInput = z.infer<typeof pmScheduleSchema>;
export type PmScheduleUpdateInput = z.infer<typeof pmScheduleUpdateSchema>;
export type TicketActivityInput = z.infer<typeof ticketActivitySchema>;
export type TicketQuery = z.infer<typeof ticketQuerySchema>;
export type PmScheduleQuery = z.infer<typeof pmScheduleQuerySchema>;