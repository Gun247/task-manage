import { requireMember } from "@/lib/auth";
import { NextResponse } from "next/server";
import { buildHealthReport } from "@/lib/data-health";
import { listTasks, listTeamMembers } from "@/lib/db";

export async function GET(request: Request) {
  const auth = await requireMember(request, "administrator");
  if (auth instanceof NextResponse) return auth;
  try {
    const [tasks, members] = await Promise.all([
      listTasks(),
      listTeamMembers(),
    ]);
    return NextResponse.json(buildHealthReport(tasks, members));
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to check data health",
      },
      { status: 500 },
    );
  }
}
