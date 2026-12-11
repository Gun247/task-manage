import { requireMember } from "@/lib/auth";
import { NextResponse } from "next/server";
import { createPriority, listPriorities, updatePriority } from "@/lib/db";

export async function GET() {
  try {
    const priorities = await listPriorities();
    return NextResponse.json(priorities);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load priorities" },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireMember(request, "administrator");
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await request.json();
    const priority = await createPriority({
      label: String(body.label ?? ""),
      color: body.color ? String(body.color) : undefined,
    });
    return NextResponse.json(priority, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to create priority" },
      { status: 400 },
    );
  }
}

export async function PATCH(request: Request) {
  const auth = await requireMember(request, "administrator");
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await request.json();

    if (!body.id) {
      return NextResponse.json({ error: "Priority id is required" }, { status: 400 });
    }

    const priority = await updatePriority(body.id, {
      ...(body.color !== undefined ? { color: body.color } : {}),
      ...(body.label !== undefined ? { label: body.label } : {}),
      ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
    });

    return NextResponse.json(priority);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update priority" },
      { status: 500 },
    );
  }
}
