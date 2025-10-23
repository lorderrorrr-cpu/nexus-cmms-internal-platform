import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { userProfiles, user, locations } from "@/db/schema/cmms";
import { eq, and, ne } from "drizzle-orm";
import { userProfileUpdateSchema } from "@/lib/validations/cmms";
import { auth } from "@/lib/auth";
import { z } from "zod";

const paramsSchema = z.object({
    id: z.string().uuid("Invalid user profile ID"),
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

        const [profile] = await db
            .select({
                id: userProfiles.id,
                userId: userProfiles.userId,
                employeeId: userProfiles.employeeId,
                role: userProfiles.role,
                department: userProfiles.department,
                phoneNumber: userProfiles.phoneNumber,
                skills: userProfiles.skills,
                certifications: userProfiles.certifications,
                locationId: userProfiles.locationId,
                isActive: userProfiles.isActive,
                maxConcurrentTickets: userProfiles.maxConcurrentTickets,
                metadata: userProfiles.metadata,
                createdAt: userProfiles.createdAt,
                updatedAt: userProfiles.updatedAt,
                user: {
                    id: user.id,
                    name: user.name,
                    email: user.email,
                    emailVerified: user.emailVerified,
                    image: user.image,
                },
                location: {
                    id: locations.id,
                    name: locations.name,
                    tid: locations.tid,
                    address: locations.address,
                    city: locations.city,
                },
            })
            .from(userProfiles)
            .leftJoin(user, eq(userProfiles.userId, user.id))
            .leftJoin(locations, eq(userProfiles.locationId, locations.id))
            .where(eq(userProfiles.id, id))
            .limit(1);

        if (!profile) {
            return NextResponse.json(
                { error: "User profile not found" },
                { status: 404 }
            );
        }

        return NextResponse.json(profile);
    } catch (error) {
        console.error("Error fetching user profile:", error);
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: "Invalid user profile ID", details: error.errors },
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
        const validatedData = userProfileUpdateSchema.parse(body);

        // Check if user profile exists
        const [existingProfile] = await db
            .select()
            .from(userProfiles)
            .where(eq(userProfiles.id, id))
            .limit(1);

        if (!existingProfile) {
            return NextResponse.json(
                { error: "User profile not found" },
                { status: 404 }
            );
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

        // If updating employee ID, check if it's already taken by another profile
        if (validatedData.employeeId && validatedData.employeeId !== existingProfile.employeeId) {
            const [employeeConflict] = await db
                .select()
                .from(userProfiles)
                .where(and(eq(userProfiles.employeeId, validatedData.employeeId), ne(userProfiles.id, id)))
                .limit(1);

            if (employeeConflict) {
                return NextResponse.json(
                    { error: "User profile with this employee ID already exists" },
                    { status: 409 }
                );
            }
        }

        const [updatedProfile] = await db
            .update(userProfiles)
            .set({
                ...validatedData,
                updatedAt: new Date(),
            })
            .where(eq(userProfiles.id, id))
            .returning();

        // Fetch the complete profile with relations
        const [completeProfile] = await db
            .select({
                id: userProfiles.id,
                userId: userProfiles.userId,
                employeeId: userProfiles.employeeId,
                role: userProfiles.role,
                department: userProfiles.department,
                phoneNumber: userProfiles.phoneNumber,
                skills: userProfiles.skills,
                certifications: userProfiles.certifications,
                locationId: userProfiles.locationId,
                isActive: userProfiles.isActive,
                maxConcurrentTickets: userProfiles.maxConcurrentTickets,
                metadata: userProfiles.metadata,
                createdAt: userProfiles.createdAt,
                updatedAt: userProfiles.updatedAt,
                user: {
                    id: user.id,
                    name: user.name,
                    email: user.email,
                    emailVerified: user.emailVerified,
                    image: user.image,
                },
                location: {
                    id: locations.id,
                    name: locations.name,
                    tid: locations.tid,
                },
            })
            .from(userProfiles)
            .leftJoin(user, eq(userProfiles.userId, user.id))
            .leftJoin(locations, eq(userProfiles.locationId, locations.id))
            .where(eq(userProfiles.id, updatedProfile.id))
            .limit(1);

        return NextResponse.json(completeProfile);
    } catch (error) {
        console.error("Error updating user profile:", error);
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

        // Check if user profile exists
        const [existingProfile] = await db
            .select()
            .from(userProfiles)
            .where(eq(userProfiles.id, id))
            .limit(1);

        if (!existingProfile) {
            return NextResponse.json(
                { error: "User profile not found" },
                { status: 404 }
            );
        }

        // TODO: Check if user profile has associated tickets, assignments, etc.
        // For now, we'll soft delete by setting isActive to false
        await db
            .update(userProfiles)
            .set({
                isActive: false,
                updatedAt: new Date(),
            })
            .where(eq(userProfiles.id, id));

        return NextResponse.json(
            { message: "User profile deleted successfully" },
            { status: 200 }
        );
    } catch (error) {
        console.error("Error deleting user profile:", error);
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: "Invalid user profile ID", details: error.errors },
                { status: 400 }
            );
        }
        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}