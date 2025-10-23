import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { userProfiles, user, locations } from "@/db/schema/cmms";
import { eq, like, and, desc, asc, ilike } from "drizzle-orm";
import { userProfileSchema, userProfileQuerySchema } from "@/lib/validations/cmms";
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
        const validatedQuery = userProfileQuerySchema.parse(queryParams);

        const {
            page,
            limit,
            search,
            sortBy = "name",
            sortOrder,
            role,
            isActive,
            locationId,
            department,
        } = validatedQuery;

        const offset = (page - 1) * limit;

        // Build where conditions
        const whereConditions = [];

        if (search) {
            whereConditions.push(
                or(
                    ilike(user.name, `%${search}%`),
                    ilike(user.email, `%${search}%`),
                    ilike(userProfiles.employeeId, `%${search}%`),
                    ilike(userProfiles.department, `%${search}%`),
                )
            );
        }

        if (role) {
            whereConditions.push(eq(userProfiles.role, role));
        }

        if (isActive !== undefined) {
            whereConditions.push(eq(userProfiles.isActive, isActive));
        }

        if (locationId) {
            whereConditions.push(eq(userProfiles.locationId, locationId));
        }

        if (department) {
            whereConditions.push(ilike(userProfiles.department, `%${department}%`));
        }

        const where = and(...whereConditions);

        // Build order by
        const orderByColumn = user.name; // Always sort by user name for user profiles
        const orderByDirection = sortOrder === "asc" ? asc(orderByColumn) : desc(orderByColumn);

        // Get user profiles with related data
        const [profileData, totalCount] = await Promise.all([
            db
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
                .where(where)
                .orderBy(orderByDirection)
                .limit(limit)
                .offset(offset),
            db.select({ count: count() }).from(userProfiles).where(where),
        ]);

        const totalPages = Math.ceil(totalCount[0].count / limit);

        return NextResponse.json({
            data: profileData,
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
        console.error("Error fetching user profiles:", error);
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
        const validatedData = userProfileSchema.parse(body);

        // Validate that user exists
        const [userRecord] = await db
            .select()
            .from(user)
            .where(eq(user.id, validatedData.userId))
            .limit(1);

        if (!userRecord) {
            return NextResponse.json(
                { error: "User not found" },
                { status: 404 }
            );
        }

        // Validate location if provided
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

        // Check if user profile already exists
        const [existingProfile] = await db
            .select()
            .from(userProfiles)
            .where(eq(userProfiles.userId, validatedData.userId))
            .limit(1);

        if (existingProfile) {
            return NextResponse.json(
                { error: "User profile already exists for this user" },
                { status: 409 }
            );
        }

        // Check if employee ID already exists (if provided)
        if (validatedData.employeeId) {
            const [employeeConflict] = await db
                .select()
                .from(userProfiles)
                .where(eq(userProfiles.employeeId, validatedData.employeeId))
                .limit(1);

            if (employeeConflict) {
                return NextResponse.json(
                    { error: "User profile with this employee ID already exists" },
                    { status: 409 }
                );
            }
        }

        const [newProfile] = await db
            .insert(userProfiles)
            .values({
                ...validatedData,
                createdAt: new Date(),
                updatedAt: new Date(),
            })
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
            .where(eq(userProfiles.id, newProfile.id))
            .limit(1);

        return NextResponse.json(completeProfile, { status: 201 });
    } catch (error) {
        console.error("Error creating user profile:", error);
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