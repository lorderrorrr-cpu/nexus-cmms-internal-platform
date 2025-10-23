import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { tickets, userProfiles, locations, assets, assetCategories, user, slaMatrix } from "@/db/schema/cmms";
import { eq, and, ne } from "drizzle-orm";
import { ticketUpdateSchema } from "@/lib/validations/cmms";
import { auth } from "@/lib/auth";
import { z } from "zod";

const paramsSchema = z.object({
    id: z.string().uuid("Invalid ticket ID"),
});

// Status transition validation
const validTransitions: Record<string, string[]> = {
    "draft": ["open", "closed"],
    "open": ["assigned", "closed"],
    "assigned": ["acknowledged", "open", "closed"],
    "acknowledged": ["on_progress", "assigned", "closed"],
    "on_progress": ["pending_review", "acknowledged", "closed"],
    "pending_review": ["approved", "rejected", "on_progress"],
    "rejected": ["resubmitted", "closed"],
    "resubmitted": ["pending_review", "closed"],
    "approved": ["closed"],
    "closed": [], // Terminal state
};

// Helper function to log ticket activity
async function logTicketActivity(
    ticketId: string,
    activityType: string,
    description: string,
    userId?: string,
    oldStatus?: string,
    newStatus?: string,
    metadata?: any
) {
    await db.insert(ticketActivities).values({
        ticketId,
        activityType,
        description,
        oldStatus,
        newStatus,
        metadata,
        userId,
    });
}

// Helper function to calculate response time
function calculateResponseTime(createdAt: Date, acknowledgedAt?: Date): number | null {
    if (!acknowledgedAt) return null;
    return Math.round((acknowledgedAt.getTime() - createdAt.getTime()) / (1000 * 60)); // minutes
}

// Helper function to calculate resolution time
function calculateResolutionTime(createdAt: Date, completedAt?: Date): number | null {
    if (!completedAt) return null;
    return Math.round((completedAt.getTime() - createdAt.getTime()) / (1000 * 60)); // minutes
}

// Helper function to check SLA breach
function checkSLABreach(
    responseDueAt: Date,
    resolutionDueAt: Date,
    acknowledgedAt?: Date,
    completedAt?: Date
): boolean {
    const now = new Date();

    // Check response SLA
    if (!acknowledgedAt && now > responseDueAt) {
        return true;
    }

    // Check resolution SLA
    if (!completedAt && now > resolutionDueAt) {
        return true;
    }

    return false;
}

export async function GET(
    request: NextRequest,
    { params }: { params: { id: string } }
) {
    try {
        const session = await auth.api.getSession({
            headers: request.headers,
        });

        if (!session) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const { id } = paramsSchema.parse(params);

        const [ticket] = await db
            .select({
                ...tickets,
                assignedTechnician: {
                    id: userProfiles.id,
                    userId: userProfiles.userId,
                    role: userProfiles.role,
                    user: {
                        id: user.id,
                        name: user.name,
                        email: user.email,
                    },
                },
                location: {
                    id: locations.id,
                    name: locations.name,
                    tid: locations.tid,
                    address: locations.address,
                    city: locations.city,
                },
                asset: {
                    id: assets.id,
                    name: assets.name,
                    assetTag: assets.assetTag,
                    brand: assets.brand,
                    model: assets.model,
                },
                category: {
                    id: assetCategories.id,
                    name: assetCategories.name,
                    code: assetCategories.code,
                },
                requester: {
                    id: user.id,
                    name: user.name,
                    email: user.email,
                },
            })
            .from(tickets)
            .leftJoin(userProfiles, eq(tickets.assignedTechnicianId, userProfiles.id))
            .leftJoin(user, eq(userProfiles.userId, user.id))
            .leftJoin(locations, eq(tickets.locationId, locations.id))
            .leftJoin(assets, eq(tickets.assetId, assets.id))
            .leftJoin(assetCategories, eq(tickets.categoryId, assetCategories.id))
            .leftJoin(user, eq(tickets.requesterId, user.id))
            .where(eq(tickets.id, id))
            .limit(1);

        if (!ticket) {
            return NextResponse.json(
                { error: "Ticket not found" },
                { status: 404 }
            );
        }

        return NextResponse.json(ticket);
    } catch (error) {
        console.error("Error fetching ticket:", error);
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: "Invalid ticket ID", details: error.errors },
                { status: 400 }
            );
        }
        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}

export async function PUT(
    request: NextRequest,
    { params }: { params: { id: string } }
) {
    try {
        const session = await auth.api.getSession({
            headers: request.headers,
        });

        if (!session) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const { id } = paramsSchema.parse(params);
        const body = await request.json();
        const validatedData = ticketUpdateSchema.parse(body);

        // Check if ticket exists
        const [existingTicket] = await db
            .select()
            .from(tickets)
            .where(eq(tickets.id, id))
            .limit(1);

        if (!existingTicket) {
            return NextResponse.json(
                { error: "Ticket not found" },
                { status: 404 }
            );
        }

        const oldStatus = existingTicket.status;
        const newStatus = validatedData.status;

        // Validate status transition
        if (newStatus && newStatus !== oldStatus) {
            const allowedTransitions = validTransitions[oldStatus] || [];
            if (!allowedTransitions.includes(newStatus)) {
                return NextResponse.json(
                    { error: `Invalid status transition from ${oldStatus} to ${newStatus}` },
                    { status: 400 }
                );
            }
        }

        // Validate related entities if being updated
        if (validatedData.locationId) {
            const [location] = await db
                .select()
                .from(locations)
                .where(eq(locations.id, validatedData.locationId))
                .limit(1);

            if (!location) {
                return NextResponse.json(
                    { error: "Location not found" },
                    { status: 404 }
                );
            }
        }

        if (validatedData.assetId) {
            const [asset] = await db
                .select()
                .from(assets)
                .where(eq(assets.id, validatedData.assetId))
                .limit(1);

            if (!asset) {
                return NextResponse.json(
                    { error: "Asset not found" },
                    { status: 404 }
                );
            }
        }

        // Prepare update data with timestamps
        const updateData: any = {
            ...validatedData,
            updatedAt: new Date(),
            updatedBy: session.user.id,
        };

        // Add status-specific timestamps
        if (newStatus === "assigned" && oldStatus !== "assigned") {
            updateData.assignedAt = new Date();
        }

        if (newStatus === "acknowledged" && oldStatus !== "acknowledged") {
            updateData.acknowledgedAt = new Date();
            updateData.responseTime = calculateResponseTime(existingTicket.createdAt, new Date());

            // Add GPS coordinates if provided
            if (validatedData.startLatitude && validatedData.startLongitude) {
                updateData.startLatitude = validatedData.startLatitude;
                updateData.startLongitude = validatedData.startLongitude;
            }
        }

        if (newStatus === "on_progress" && oldStatus !== "on_progress") {
            updateData.startedAt = new Date();
        }

        if (newStatus === "closed" && oldStatus !== "closed") {
            updateData.completedAt = new Date();
            updateData.resolutionTime = calculateResolutionTime(existingTicket.createdAt, new Date());

            // Add GPS coordinates if provided
            if (validatedData.endLatitude && validatedData.endLongitude) {
                updateData.endLatitude = validatedData.endLatitude;
                updateData.endLongitude = validatedData.endLongitude;
            }
        }

        // Check SLA breach
        if (existingTicket.responseDueAt && existingTicket.resolutionDueAt) {
            const acknowledgedAt = newStatus === "acknowledged" ? new Date() : existingTicket.acknowledgedAt;
            const completedAt = newStatus === "closed" ? new Date() : existingTicket.completedAt;
            updateData.slaBreach = checkSLABreach(
                existingTicket.responseDueAt,
                existingTicket.resolutionDueAt,
                acknowledgedAt || undefined,
                completedAt || undefined
            );
        }

        const [updatedTicket] = await db
            .update(tickets)
            .set(updateData)
            .where(eq(tickets.id, id))
            .returning();

        // Log activities
        if (newStatus && newStatus !== oldStatus) {
            await logTicketActivity(
                id,
                "status_changed",
                `Status changed from ${oldStatus} to ${newStatus}`,
                session.user.id,
                oldStatus,
                newStatus
            );
        }

        // Log assignment changes
        if (validatedData.assignedTechnicianId && validatedData.assignedTechnicianId !== existingTicket.assignedTechnicianId) {
            await logTicketActivity(
                id,
                "assigned",
                `Ticket assigned to technician`,
                session.user.id,
                undefined,
                undefined,
                { technicianId: validatedData.assignedTechnicianId }
            );
        }

        // Fetch the complete ticket with relations
        const [completeTicket] = await db
            .select({
                ...tickets,
                assignedTechnician: {
                    id: userProfiles.id,
                    userId: userProfiles.userId,
                    role: userProfiles.role,
                    user: {
                        id: user.id,
                        name: user.name,
                        email: user.email,
                    },
                },
                location: {
                    id: locations.id,
                    name: locations.name,
                    tid: locations.tid,
                },
                asset: {
                    id: assets.id,
                    name: assets.name,
                    assetTag: assets.assetTag,
                },
                category: {
                    id: assetCategories.id,
                    name: assetCategories.name,
                    code: assetCategories.code,
                },
                requester: {
                    id: user.id,
                    name: user.name,
                    email: user.email,
                },
            })
            .from(tickets)
            .leftJoin(userProfiles, eq(tickets.assignedTechnicianId, userProfiles.id))
            .leftJoin(user, eq(userProfiles.userId, user.id))
            .leftJoin(locations, eq(tickets.locationId, locations.id))
            .leftJoin(assets, eq(tickets.assetId, assets.id))
            .leftJoin(assetCategories, eq(tickets.categoryId, assetCategories.id))
            .leftJoin(user, eq(tickets.requesterId, user.id))
            .where(eq(tickets.id, updatedTicket.id))
            .limit(1);

        return NextResponse.json(completeTicket);
    } catch (error) {
        console.error("Error updating ticket:", error);
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: "Invalid input data", details: error.errors },
                { status: 400 }
            );
        }
        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}

export async function DELETE(
    request: NextRequest,
    { params }: { params: { id: string } }
) {
    try {
        const session = await auth.api.getSession({
            headers: request.headers,
        });

        if (!session) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const { id } = paramsSchema.parse(params);

        // Check if ticket exists
        const [existingTicket] = await db
            .select()
            .from(tickets)
            .where(eq(tickets.id, id))
            .limit(1);

        if (!existingTicket) {
            return NextResponse.json(
                { error: "Ticket not found" },
                { status: 404 }
            );
        }

        // Only allow deletion of draft tickets
        if (existingTicket.status !== "draft") {
            return NextResponse.json(
                { error: "Only draft tickets can be deleted" },
                { status: 400 }
            );
        }

        await db.delete(tickets).where(eq(tickets.id, id));

        return NextResponse.json(
            { message: "Ticket deleted successfully" },
            { status: 200 }
        );
    } catch (error) {
        console.error("Error deleting ticket:", error);
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: "Invalid ticket ID", details: error.errors },
                { status: 400 }
            );
        }
        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}