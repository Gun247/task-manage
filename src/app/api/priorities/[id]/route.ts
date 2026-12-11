import { requireMember } from "@/lib/auth";
import { NextResponse } from "next/server";
import { deletePriority, updatePriority } from "@/lib/db";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireMember(request, "administrator");
  if (auth instanceof NextResponse) return auth;
  try {
    const { id } = await context.params;
    const body = await request.json();
    const priority = await updatePriority(id, {
      ...(body.label !== undefined ? { label: body.label } : {}),
      ...(body.color !== undefined ? { color: body.color } : {}),
      ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
    });
    return NextResponse.json(priority);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update priority" },
      { status: 400 },
    );
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const auth = await requireMember(request, "administrator");
  if (auth instanceof NextResponse) return auth;
  try {
    const { id } = await context.params;
    await deletePriority(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to delete priority" },
      { status: 400 },
    );
  }
}
