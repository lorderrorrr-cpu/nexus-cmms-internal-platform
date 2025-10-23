import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { locations } from "@/db/schema/cmms";
import { eq, and, ne } from "drizzle-orm";
import { locationUpdateSchema } from "@/lib/validations/cmms";
import { auth } from "@/lib/auth";
import { z } from "zod";

const paramsSchema = z.object({
    id: z.string().uuid("Invalid location ID"),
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

        const [location] = await db
            .select()
            .from(locations)
            .where(eq(locations.id, id))
            .limit(1);

        if (!location) {
            return NextResponse.json(
                { error: "Location not found" },
                { status: 404 }
            );
        }

        return NextResponse.json(location);
    } catch (error) {
        console.error("Error fetching location:", error);
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: "Invalid location ID", details: error.errors },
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
        const validatedData = locationUpdateSchema.parse(body);

        // Check if location exists
        const [existingLocation] = await db
            .select()
            .from(locations)
            .where(eq(locations.id, id))
            .limit(1);

        if (!existingLocation) {
            return NextResponse.json(
                { error: "Location not found" },
                { status: 404 }
            );
        }

        // If updating TID, check if it's already taken by another location
        if (validatedData.tid && validatedData.tid !== existingLocation.tid) {
            const [tidConflict] = await db
                .select()
                .from(locations)
                .where(and(eq(locations.tid, validatedData.tid), ne(locations.id, id)))
                .limit(1);

            if (tidConflict) {
                return NextResponse.json(
                    { error: "Location with this TID already exists" },
                    { status: 409 }
                );
            }
        }

        const [updatedLocation] = await db
            .update(locations)
            .set({
                ...validatedData,
                updatedAt: new Date(),
                updatedBy: session.user.id,
            })
            .where(eq(locations.id, id))
            .returning();

        return NextResponse.json(updatedLocation);
    } catch (error) {
        console.error("Error updating location:", error);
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

        // Check if location exists
        const [existingLocation] = await db
            .select()
            .from(locations)
            .where(eq(locations.id, id))
            .limit(1);

        if (!existingLocation) {
            return NextResponse.json(
                { error: "Location not found" },
                { status: 404 }
            );
        }

        // TODO: Check if location has associated assets or child locations
        // For now, we'll allow deletion but in production you might want to prevent it

        await db.delete(locations).where(eq(locations.id, id));

        return NextResponse.json(
            { message: "Location deleted successfully" },
            { status: 200 }
        );
    } catch (error) {
        console.error("Error deleting location:", error);
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: "Invalid location ID", details: error.errors },
                { status: 400 }
            );
        }
        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}