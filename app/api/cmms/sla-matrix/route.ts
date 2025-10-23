import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { slaMatrix } from "@/db/schema/cmms";
import { eq, and, desc, asc } from "drizzle-orm";
import { slaMatrixSchema } from "@/lib/validations/cmms";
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
        const activeOnly = searchParams.get("activeOnly") === "true";

        const where = activeOnly ? eq(slaMatrix.isActive, true) : undefined;

        const slaData = await db
            .select()
            .from(slaMatrix)
            .where(where)
            .orderBy(desc(slaMatrix.priority), asc(slaMatrix.responseType));

        return NextResponse.json({
            data: slaData,
        });
    } catch (error) {
        console.error("Error fetching SLA matrix:", error);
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
        const validatedData = slaMatrixSchema.parse(body);

        // Check if SLA entry with same priority and response type already exists
        const [existingSLA] = await db
            .select()
            .from(slaMatrix)
            .where(
                and(
                    eq(slaMatrix.priority, validatedData.priority),
                    eq(slaMatrix.responseType, validatedData.responseType)
                )
            )
            .limit(1);

        if (existingSLA) {
            return NextResponse.json(
                { error: "SLA entry for this priority and response type already exists" },
                { status: 409 }
            );
        }

        const [newSLA] = await db
            .insert(slaMatrix)
            .values({
                ...validatedData,
                createdBy: session.user.id,
                updatedBy: session.user.id,
            })
            .returning();

        return NextResponse.json(newSLA, { status: 201 });
    } catch (error) {
        console.error("Error creating SLA matrix entry:", error);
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