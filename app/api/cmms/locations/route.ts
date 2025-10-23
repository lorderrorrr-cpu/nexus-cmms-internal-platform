import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { locations } from "@/db/schema/cmms";
import { eq, like, and, desc, asc, ilike } from "drizzle-orm";
import { locationSchema, locationQuerySchema } from "@/lib/validations/cmms";
import { auth } from "@/lib/auth";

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
        const validatedQuery = locationQuerySchema.parse(queryParams);

        const {
            page,
            limit,
            search,
            sortBy = "createdAt",
            sortOrder,
            status,
            city,
            province,
            parentId,
        } = validatedQuery;

        const offset = (page - 1) * limit;

        // Build where conditions
        const whereConditions = [];

        if (search) {
            whereConditions.push(
                or(
                    ilike(locations.name, `%${search}%`),
                    ilike(locations.tid, `%${search}%`),
                    ilike(locations.address, `%${search}%`),
                )
            );
        }

        if (status) {
            whereConditions.push(eq(locations.status, status));
        }

        if (city) {
            whereConditions.push(ilike(locations.city, `%${city}%`));
        }

        if (province) {
            whereConditions.push(ilike(locations.province, `%${province}%`));
        }

        if (parentId !== undefined) {
            whereConditions.push(eq(locations.parentId, parentId));
        }

        const where = whereConditions.length > 0 ? and(...whereConditions) : undefined;

        // Build order by
        const orderByColumn = locations[sortBy as keyof typeof locations] || locations.createdAt;
        const orderByDirection = sortOrder === "asc" ? asc(orderByColumn) : desc(orderByColumn);

        // Get locations with pagination
        const [locationData, totalCount] = await Promise.all([
            db
                .select()
                .from(locations)
                .where(where)
                .orderBy(orderByDirection)
                .limit(limit)
                .offset(offset),
            db.select({ count: count() }).from(locations).where(where),
        ]);

        const totalPages = Math.ceil(totalCount[0].count / limit);

        return NextResponse.json({
            data: locationData,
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
        console.error("Error fetching locations:", error);
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: "Invalid query parameters", details: error.errors },
                { status: 400 }
            );
        }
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
        const validatedData = locationSchema.parse(body);

        // Check if TID already exists
        const existingLocation = await db
            .select()
            .from(locations)
            .where(eq(locations.tid, validatedData.tid))
            .limit(1);

        if (existingLocation.length > 0) {
            return NextResponse.json(
                { error: "Location with this TID already exists" },
                { status: 409 }
            );
        }

        const [newLocation] = await db
            .insert(locations)
            .values({
                ...validatedData,
                createdBy: session.user.id,
                updatedBy: session.user.id,
            })
            .returning();

        return NextResponse.json(newLocation, { status: 201 });
    } catch (error) {
        console.error("Error creating location:", error);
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

// Helper function for counting
import { count, or } from "drizzle-orm";