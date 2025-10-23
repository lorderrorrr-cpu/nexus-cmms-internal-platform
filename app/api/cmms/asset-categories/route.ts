import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { assetCategories } from "@/db/schema/cmms";
import { eq, like, and, desc, asc, ilike, isNull } from "drizzle-orm";
import { assetCategorySchema, assetCategoryQuerySchema } from "@/lib/validations/cmms";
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
        const validatedQuery = assetCategoryQuerySchema.parse(queryParams);

        const {
            page,
            limit,
            search,
            sortBy = "name",
            sortOrder,
            isActive,
            parentId,
            level,
        } = validatedQuery;

        const offset = (page - 1) * limit;

        // Build where conditions
        const whereConditions = [];

        if (search) {
            whereConditions.push(
                or(
                    ilike(assetCategories.name, `%${search}%`),
                    ilike(assetCategories.code, `%${search}%`),
                    ilike(assetCategories.description, `%${search}%`),
                )
            );
        }

        if (isActive !== undefined) {
            whereConditions.push(eq(assetCategories.isActive, isActive));
        }

        if (parentId !== undefined) {
            if (parentId === null || parentId === "null") {
                whereConditions.push(isNull(assetCategories.parentId));
            } else {
                whereConditions.push(eq(assetCategories.parentId, parentId));
            }
        }

        if (level !== undefined) {
            whereConditions.push(eq(assetCategories.level, level));
        }

        const where = whereConditions.length > 0 ? and(...whereConditions) : undefined;

        // Build order by
        const orderByColumn = assetCategories[sortBy as keyof typeof assetCategories] || assetCategories.name;
        const orderByDirection = sortOrder === "asc" ? asc(orderByColumn) : desc(orderByColumn);

        // Get categories with pagination
        const [categoryData, totalCount] = await Promise.all([
            db
                .select()
                .from(assetCategories)
                .where(where)
                .orderBy(orderByDirection)
                .limit(limit)
                .offset(offset),
            db.select({ count: count() }).from(assetCategories).where(where),
        ]);

        const totalPages = Math.ceil(totalCount[0].count / limit);

        return NextResponse.json({
            data: categoryData,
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
        console.error("Error fetching asset categories:", error);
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
        const validatedData = assetCategorySchema.parse(body);

        // Check if category code already exists
        const existingCategory = await db
            .select()
            .from(assetCategories)
            .where(eq(assetCategories.code, validatedData.code))
            .limit(1);

        if (existingCategory.length > 0) {
            return NextResponse.json(
                { error: "Category with this code already exists" },
                { status: 409 }
            );
        }

        // Calculate level based on parent
        let level = 1;
        if (validatedData.parentId) {
            const [parent] = await db
                .select({ level: assetCategories.level })
                .from(assetCategories)
                .where(eq(assetCategories.id, validatedData.parentId))
                .limit(1);

            if (parent) {
                level = parent.level + 1;
            }
        }

        const [newCategory] = await db
            .insert(assetCategories)
            .values({
                ...validatedData,
                level,
                createdBy: session.user.id,
                updatedBy: session.user.id,
            })
            .returning();

        return NextResponse.json(newCategory, { status: 201 });
    } catch (error) {
        console.error("Error creating asset category:", error);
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