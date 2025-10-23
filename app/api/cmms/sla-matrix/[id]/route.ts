import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { slaMatrix } from "@/db/schema/cmms";
import { eq, and, ne } from "drizzle-orm";
import { slaMatrixUpdateSchema } from "@/lib/validations/cmms";
import { auth } from "@/lib/auth";
import { z } from "zod";

const paramsSchema = z.object({
    id: z.string().uuid("Invalid SLA ID"),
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

        const [sla] = await db
            .select()
            .from(slaMatrix)
            .where(eq(slaMatrix.id, id))
            .limit(1);

        if (!sla) {
            return NextResponse.json(
                { error: "SLA matrix entry not found" },
                { status: 404 }
            );
        }

        return NextResponse.json(sla);
    } catch (error) {
        console.error("Error fetching SLA matrix entry:", error);
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: "Invalid SLA ID", details: error.errors },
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
        const validatedData = slaMatrixUpdateSchema.parse(body);

        // Check if SLA entry exists
        const [existingSLA] = await db
            .select()
            .from(slaMatrix)
            .where(eq(slaMatrix.id, id))
            .limit(1);

        if (!existingSLA) {
            return NextResponse.json(
                { error: "SLA matrix entry not found" },
                { status: 404 }
            );
        }

        // If updating priority or response type, check for conflicts
        if ((validatedData.priority && validatedData.priority !== existingSLA.priority) ||
            (validatedData.responseType && validatedData.responseType !== existingSLA.responseType)) {

            const newPriority = validatedData.priority || existingSLA.priority;
            const newResponseType = validatedData.responseType || existingSLA.responseType;

            const [conflict] = await db
                .select()
                .from(slaMatrix)
                .where(
                    and(
                        eq(slaMatrix.priority, newPriority),
                        eq(slaMatrix.responseType, newResponseType),
                        ne(slaMatrix.id, id)
                    )
                )
                .limit(1);

            if (conflict) {
                return NextResponse.json(
                    { error: "SLA entry for this priority and response type already exists" },
                    { status: 409 }
                );
            }
        }

        const [updatedSLA] = await db
            .update(slaMatrix)
            .set({
                ...validatedData,
                updatedAt: new Date(),
                updatedBy: session.user.id,
            })
            .where(eq(slaMatrix.id, id))
            .returning();

        return NextResponse.json(updatedSLA);
    } catch (error) {
        console.error("Error updating SLA matrix entry:", error);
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

        // Check if SLA entry exists
        const [existingSLA] = await db
            .select()
            .from(slaMatrix)
            .where(eq(slaMatrix.id, id))
            .limit(1);

        if (!existingSLA) {
            return NextResponse.json(
                { error: "SLA matrix entry not found" },
                { status: 404 }
            );
        }

        await db.delete(slaMatrix).where(eq(slaMatrix.id, id));

        return NextResponse.json(
            { message: "SLA matrix entry deleted successfully" },
            { status: 200 }
        );
    } catch (error) {
        console.error("Error deleting SLA matrix entry:", error);
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: "Invalid SLA ID", details: error.errors },
                { status: 400 }
            );
        }
        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}