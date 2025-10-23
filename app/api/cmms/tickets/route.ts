import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { tickets, userProfiles, locations, assets, assetCategories, user, slaMatrix } from "@/db/schema/cmms";
import { eq, like, and, desc, asc, ilike, or, gte, lte, between } from "drizzle-orm";
import { ticketSchema, ticketQuerySchema } from "@/lib/validations/cmms";
import { auth } from "@/lib/auth";

// Helper function to generate ticket number
async function generateTicketNumber(type: "pm" | "cm"): Promise<string> {
    const prefix = type.toUpperCase();
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const day = String(today.getDate()).padStart(2, "0");

    // Get count of tickets for today
    const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const endOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);

    const [countResult] = await db
        .select({ count: count() })
        .from(tickets)
        .where(
            and(
                eq(tickets.type, type),
                between(tickets.createdAt, startOfDay, endOfDay)
            )
        );

    const sequence = String(countResult.count + 1).padStart(4, "0");
    return `${prefix}${year}${month}${day}-${sequence}`;
}

// Helper function to calculate SLA due dates
async function calculateSLADueDates(
    priority: "critical" | "high" | "medium" | "low",
    type: "pm" | "cm"
): Promise<{ responseDueAt: Date; resolutionDueAt: Date }> {
    const [sla] = await db
        .select()
        .from(slaMatrix)
        .where(
            and(
                eq(slaMatrix.priority, priority),
                eq(slaMatrix.responseType, type.toUpperCase() as any),
                eq(slaMatrix.isActive, true)
            )
        )
        .limit(1);

    if (!sla) {
        // Default SLA if no matrix is configured
        const responseHours = type === "cm" ? 4 : 24;
        const resolutionHours = type === "cm" ? 24 : 72;
        return {
            responseDueAt: new Date(Date.now() + responseHours * 60 * 60 * 1000),
            resolutionDueAt: new Date(Date.now() + resolutionHours * 60 * 60 * 1000),
        };
    }

    return {
        responseDueAt: new Date(Date.now() + sla.responseTimeHours * 60 * 60 * 1000),
        resolutionDueAt: new Date(Date.now() + sla.resolutionTimeHours * 60 * 60 * 1000),
    };
}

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

export async function GET(request: NextRequest) {
    try {
        const session = await auth.api.getSession({
            headers: request.headers,
        });

        if (!session) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const { searchParams } = new URL(request.url);
        const queryParams = Object.fromEntries(searchParams);
        const validatedQuery = ticketQuerySchema.parse(queryParams);

        const {
            page,
            limit,
            search,
            sortBy = "createdAt",
            sortOrder,
            type,
            status,
            priority,
            locationId,
            assetId,
            categoryId,
            assignedTechnicianId,
            requesterId,
            incidentCategory,
            slaBreach,
            dateFrom,
            dateTo,
        } = validatedQuery;

        const offset = (page - 1) * limit;

        // Build where conditions
        const whereConditions = [];

        if (search) {
            whereConditions.push(
                or(
                    ilike(tickets.title, `%${search}%`),
                    ilike(tickets.description, `%${search}%`),
                    ilike(tickets.ticketNumber, `%${search}%`),
                )
            );
        }

        if (type) {
            whereConditions.push(eq(tickets.type, type));
        }

        if (status) {
            whereConditions.push(eq(tickets.status, status));
        }

        if (priority) {
            whereConditions.push(eq(tickets.priority, priority));
        }

        if (locationId) {
            whereConditions.push(eq(tickets.locationId, locationId));
        }

        if (assetId) {
            whereConditions.push(eq(tickets.assetId, assetId));
        }

        if (categoryId) {
            whereConditions.push(eq(tickets.categoryId, categoryId));
        }

        if (assignedTechnicianId) {
            whereConditions.push(eq(tickets.assignedTechnicianId, assignedTechnicianId));
        }

        if (requesterId) {
            whereConditions.push(eq(tickets.requesterId, requesterId));
        }

        if (incidentCategory) {
            whereConditions.push(eq(tickets.incidentCategory, incidentCategory));
        }

        if (slaBreach !== undefined) {
            whereConditions.push(eq(tickets.slaBreach, slaBreach));
        }

        if (dateFrom) {
            whereConditions.push(gte(tickets.createdAt, dateFrom));
        }

        if (dateTo) {
            whereConditions.push(lte(tickets.createdAt, dateTo));
        }

        const where = and(...whereConditions);

        // Build order by
        const orderByColumn = tickets[sortBy as keyof typeof tickets] || tickets.createdAt;
        const orderByDirection = sortOrder === "asc" ? asc(orderByColumn) : desc(orderByColumn);

        // Get tickets with related data
        const [ticketData, totalCount] = await Promise.all([
            db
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
                .where(where)
                .orderBy(orderByDirection)
                .limit(limit)
                .offset(offset),
            db.select({ count: count() }).from(tickets).where(where),
        ]);

        const totalPages = Math.ceil(totalCount[0].count / limit);

        return NextResponse.json({
            data: ticketData,
            pagination: {
                page,
                limit,
                total: totalCount[0].count,
                totalPages,
                hasNext: page < totalPages,
                hasPrev: page > 1,
            },
        });
    } catch (error) {
        console.error("Error fetching tickets:", error);
        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}

export async function POST(request: NextRequest) {
    try {
        const session = await auth.api.getSession({
            headers: request.headers,
        });

        if (!session) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const body = await request.json();
        const validatedData = ticketSchema.parse(body);

        // Validate that location exists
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

        // Validate asset if provided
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

        // Generate ticket number
        const ticketNumber = await generateTicketNumber(validatedData.type);

        // Calculate SLA due dates
        const { responseDueAt, resolutionDueAt } = await calculateSLADueDates(
            validatedData.priority,
            validatedData.type
        );

        // Create ticket
        const [newTicket] = await db
            .insert(tickets)
            .values({
                ...validatedData,
                ticketNumber,
                responseDueAt,
                resolutionDueAt,
                createdBy: session.user.id,
                updatedBy: session.user.id,
            })
            .returning();

        // Log creation activity
        await logTicketActivity(
            newTicket.id,
            "created",
            `Ticket ${ticketNumber} created`,
            session.user.id,
            undefined,
            validatedData.status,
            {
                type: validatedData.type,
                priority: validatedData.priority,
            }
        );

        // If status is not draft, move to open
        if (validatedData.status !== "draft") {
            await db
                .update(tickets)
                .set({
                    status: "open",
                    updatedAt: new Date(),
                    updatedBy: session.user.id,
                })
                .where(eq(tickets.id, newTicket.id));

            await logTicketActivity(
                newTicket.id,
                "status_changed",
                `Status changed from draft to open`,
                session.user.id,
                "draft",
                "open"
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
            .where(eq(tickets.id, newTicket.id))
            .limit(1);

        return NextResponse.json(completeTicket, { status: 201 });
    } catch (error) {
        console.error("Error creating ticket:", error);
        if (error instanceof Error && error.message.includes("Invalid")) {
            return NextResponse.json(
                { error: error.message },
                { status: 400 }
            );
        }
        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}

// Helper function for counting
import { count } from "drizzle-orm";
import { ticketActivities } from "@/db/schema/cmms";