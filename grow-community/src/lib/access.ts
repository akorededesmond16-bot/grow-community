import { NextResponse } from "next/server";
import { prisma } from "./db";
import { currentUserId } from "./auth";

// Every API route calls this first: who is the caller, and what are they in this org?
export async function requireMember(orgId: string) {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const m = await prisma.membership.findUnique({
    where: { userId_orgId: { userId, orgId } },
    include: { role: true },
  });
  if (!m) return NextResponse.json({ error: "Not a member of this organisation" }, { status: 403 });
  return m;
}
