import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { assetCategories } from "@/db/schema/cmms";
import { eq, and, ne } from "drizzle-orm";
import { assetCategoryUpdateSchema } from "@/lib/validations/cmms";
import { auth } from "@/lib/auth";
import { z } from "zod";

const paramsSchema = z.object({
    id: z.string().uuid("Invalid category ID"),
});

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

        const [category] = await db
            .select()
            .from(assetCategories)
            .where(eq(assetCategories.id, id))
            .limit(1);

        if (!category) {
            return NextResponse.json(
                { error: "Asset category not found" },
                { status: 404 }
            );
        }

        return NextResponse.json(category);
    } catch (error) {
        console.error("Error fetching asset category:", error);
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: "Invalid category ID", details: error.errors },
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
        const validatedData = assetCategoryUpdateSchema.parse(body);

        // Check if category exists
        const [existingCategory] = await db
            .select()
            .from(assetCategories)
            .where(eq(assetCategories.id, id))
            .limit(1);

        if (!existingCategory) {
            return NextResponse.json(
                { error: "Asset category not found" },
                { status: 404 }
            );
        }

        // If updating code, check if it's already taken by another category
        if (validatedData.code && validatedData.code !== existingCategory.code) {
            const [codeConflict] = await db
                .select()
                .from(assetCategories)
                .where(and(eq(assetCategories.code, validatedData.code), ne(assetCategories.id, id)))
                .limit(1);

            if (codeConflict) {
                return NextResponse.json(
                    { error: "Category with this code already exists" },
                    { status: 409 }
                );
            }
        }

        // Calculate level based on parent if parent is being updated
        let level = existingCategory.level;
        if (validatedData.parentId !== undefined) {
            if (validatedData.parentId === null) {
                level = 1;
            } else {
                // Prevent circular reference
                if (validatedData.parentId === id) {
                    return NextResponse.json(
                        { error: "Category cannot be its own parent" },
                        { status: 400 }
                    );
                }

                const [parent] = await db
                    .select({ level: assetCategories.level })
                    .from(assetCategories)
                    .where(eq(assetCategories.id, validatedData.parentId))
                    .limit(1);

                if (parent) {
                    level = parent.level + 1;
                } else {
                    return NextResponse.json(
                        { error: "Parent category not found" },
                        { status: 404 }
                    );
                }
            }
        }

        const [updatedCategory] = await db
            .update(assetCategories)
            .set({
                ...validatedData,
                level,
                updatedAt: new Date(),
                updatedBy: session.user.id,
            })
            .where(eq(assetCategories.id, id))
            .returning();

        return NextResponse.json(updatedCategory);
    } catch (error) {
        console.error("Error updating asset category:", error);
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

        // Check if category exists
        const [existingCategory] = await db
            .select()
            .from(assetCategories)
            .where(eq(assetCategories.id, id))
            .limit(1);

        if (!existingCategory) {
            return NextResponse.json(
                { error: "Asset category not found" },
                { status: 404 }
            );
        }

        // TODO: Check if category has associated assets, child categories, or maintenance templates
        // For now, we'll allow deletion but in production you might want to prevent it

        await db.delete(assetCategories).where(eq(assetCategories.id, id));

        return NextResponse.json(
            { message: "Asset category deleted successfully" },
            { status: 200 }
        );
    } catch (error) {
        console.error("Error deleting asset category:", error);
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: "Invalid category ID", details: error.errors },
                { status: 400 }
            );
        }
        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}