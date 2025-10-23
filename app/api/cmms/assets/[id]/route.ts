import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { assets, assetCategories, locations } from "@/db/schema/cmms";
import { eq, and, ne } from "drizzle-orm";
import { assetUpdateSchema } from "@/lib/validations/cmms";
import { auth } from "@/lib/auth";
import { z } from "zod";

const paramsSchema = z.object({
    id: z.string().uuid("Invalid asset ID"),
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

        const [asset] = await db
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
                    address: locations.address,
                    city: locations.city,
                },
            })
            .from(assets)
            .leftJoin(assetCategories, eq(assets.categoryId, assetCategories.id))
            .leftJoin(locations, eq(assets.locationId, locations.id))
            .where(eq(assets.id, id))
            .limit(1);

        if (!asset) {
            return NextResponse.json(
                { error: "Asset not found" },
                { status: 404 }
            );
        }

        return NextResponse.json(asset);
    } catch (error) {
        console.error("Error fetching asset:", error);
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: "Invalid asset ID", details: error.errors },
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
        const validatedData = assetUpdateSchema.parse(body);

        // Check if asset exists
        const [existingAsset] = await db
            .select()
            .from(assets)
            .where(eq(assets.id, id))
            .limit(1);

        if (!existingAsset) {
            return NextResponse.json(
                { error: "Asset not found" },
                { status: 404 }
            );
        }

        // Validate category if being updated
        if (validatedData.categoryId) {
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
        }

        // Validate location if being updated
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

        // If updating asset tag, check if it's already taken by another asset
        if (validatedData.assetTag && validatedData.assetTag !== existingAsset.assetTag) {
            const [tagConflict] = await db
                .select()
                .from(assets)
                .where(and(eq(assets.assetTag, validatedData.assetTag), ne(assets.id, id)))
                .limit(1);

            if (tagConflict) {
                return NextResponse.json(
                    { error: "Asset with this tag already exists" },
                    { status: 409 }
                );
            }
        }

        // If updating serial number, check if it's already taken by another asset
        if (validatedData.serialNumber && validatedData.serialNumber !== existingAsset.serialNumber) {
            const [serialConflict] = await db
                .select()
                .from(assets)
                .where(and(eq(assets.serialNumber, validatedData.serialNumber), ne(assets.id, id)))
                .limit(1);

            if (serialConflict) {
                return NextResponse.json(
                    { error: "Asset with this serial number already exists" },
                    { status: 409 }
                );
            }
        }

        const [updatedAsset] = await db
            .update(assets)
            .set({
                ...validatedData,
                updatedAt: new Date(),
                updatedBy: session.user.id,
            })
            .where(eq(assets.id, id))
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
            .where(eq(assets.id, updatedAsset.id))
            .limit(1);

        return NextResponse.json(completeAsset);
    } catch (error) {
        console.error("Error updating asset:", error);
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

        // Check if asset exists
        const [existingAsset] = await db
            .select()
            .from(assets)
            .where(eq(assets.id, id))
            .limit(1);

        if (!existingAsset) {
            return NextResponse.json(
                { error: "Asset not found" },
                { status: 404 }
            );
        }

        // TODO: Check if asset has associated tickets, maintenance records, etc.
        // For now, we'll soft delete by setting isActive to false
        await db
            .update(assets)
            .set({
                isActive: false,
                updatedAt: new Date(),
                updatedBy: session.user.id,
            })
            .where(eq(assets.id, id));

        return NextResponse.json(
            { message: "Asset deleted successfully" },
            { status: 200 }
        );
    } catch (error) {
        console.error("Error deleting asset:", error);
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: "Invalid asset ID", details: error.errors },
                { status: 400 }
            );
        }
        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}