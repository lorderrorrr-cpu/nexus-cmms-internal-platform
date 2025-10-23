import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { assets, assetCategories, locations } from "@/db/schema/cmms";
import { eq, like, and, desc, asc, ilike } from "drizzle-orm";
import { assetSchema, assetQuerySchema } from "@/lib/validations/cmms";
import { auth } from "@/lib/auth";
import { z } from "zod";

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
        const validatedQuery = assetQuerySchema.parse(queryParams);

        const {
            page,
            limit,
            search,
            sortBy = "name",
            sortOrder,
            status,
            categoryId,
            locationId,
            brand,
            model,
        } = validatedQuery;

        const offset = (page - 1) * limit;

        // Build where conditions
        const whereConditions = [];

        if (search) {
            whereConditions.push(
                or(
                    ilike(assets.name, `%${search}%`),
                    ilike(assets.assetTag, `%${search}%`),
                    ilike(assets.serialNumber, `%${search}%`),
                    ilike(assets.description, `%${search}%`),
                )
            );
        }

        if (status) {
            whereConditions.push(eq(assets.status, status));
        }

        if (categoryId) {
            whereConditions.push(eq(assets.categoryId, categoryId));
        }

        if (locationId) {
            whereConditions.push(eq(assets.locationId, locationId));
        }

        if (brand) {
            whereConditions.push(ilike(assets.brand, `%${brand}%`));
        }

        if (model) {
            whereConditions.push(ilike(assets.model, `%${model}%`));
        }

        // Only show active assets
        whereConditions.push(eq(assets.isActive, true));

        const where = and(...whereConditions);

        // Build order by
        const orderByColumn = assets[sortBy as keyof typeof assets] || assets.name;
        const orderByDirection = sortOrder === "asc" ? asc(orderByColumn) : desc(orderByColumn);

        // Get assets with related data
        const [assetData, totalCount] = await Promise.all([
            db
                .select({
                    ...assets,
                    category: {
                        id: assetCategories.id,
                        name: assetCategories.name,
                        code: assetCategories.code,
                    },
                    location: {
                        id: locations.id,
                        name: locations.name,
                        tid: locations.tid,
                    },
                })
                .from(assets)
                .leftJoin(assetCategories, eq(assets.categoryId, assetCategories.id))
                .leftJoin(locations, eq(assets.locationId, locations.id))
                .where(where)
                .orderBy(orderByDirection)
                .limit(limit)
                .offset(offset),
            db.select({ count: count() }).from(assets).where(where),
        ]);

        const totalPages = Math.ceil(totalCount[0].count / limit);

        return NextResponse.json({
            data: assetData,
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
        console.error("Error fetching assets:", error);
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
        const validatedData = assetSchema.parse(body);

        // Validate that category exists
        const [category] = await db
            .select()
            .from(assetCategories)
            .where(eq(assetCategories.id, validatedData.categoryId))
            .limit(1);

        if (!category) {
            return NextResponse.json(
                { error: "Asset category not found" },
                { status: 404 }
            );
        }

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

        // Check if asset tag already exists
        const [existingAsset] = await db
            .select()
            .from(assets)
            .where(eq(assets.assetTag, validatedData.assetTag))
            .limit(1);

        if (existingAsset) {
            return NextResponse.json(
                { error: "Asset with this tag already exists" },
                { status: 409 }
            );
        }

        // Check if serial number already exists (if provided)
        if (validatedData.serialNumber) {
            const [serialConflict] = await db
                .select()
                .from(assets)
                .where(eq(assets.serialNumber, validatedData.serialNumber))
                .limit(1);

            if (serialConflict) {
                return NextResponse.json(
                    { error: "Asset with this serial number already exists" },
                    { status: 409 }
                );
            }
        }

        const [newAsset] = await db
            .insert(assets)
            .values({
                ...validatedData,
                createdBy: session.user.id,
                updatedBy: session.user.id,
            })
            .returning();

        // Fetch the complete asset with relations
        const [completeAsset] = await db
            .select({
                ...assets,
                category: {
                    id: assetCategories.id,
                    name: assetCategories.name,
                    code: assetCategories.code,
                },
                location: {
                    id: locations.id,
                    name: locations.name,
                    tid: locations.tid,
                },
            })
            .from(assets)
            .leftJoin(assetCategories, eq(assets.categoryId, assetCategories.id))
            .leftJoin(locations, eq(assets.locationId, locations.id))
            .where(eq(assets.id, newAsset.id))
            .limit(1);

        return NextResponse.json(completeAsset, { status: 201 });
    } catch (error) {
        console.error("Error creating asset:", error);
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