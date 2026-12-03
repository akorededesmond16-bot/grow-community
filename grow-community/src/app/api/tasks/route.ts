import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireMember } from "@/lib/access";
import { can, seesEverything } from "@/lib/permissions";

const Body = z.object({
  orgId: z.string(), title: z.string().min(1).max(200), description: z.string().max(5000).default(""),
  dueAt: z.string().datetime().optional(), priority: z.enum(["LOW", "NORMAL", "HIGH"]).default("NORMAL"),
  audience: z.enum(["ALL", "CLASS", "ROLE", "PERSON"]), targetId: z.string().optional(),
});

export async function POST(req: Request) {
  const p = Body.safeParse(await req.json());
  if (!p.success) return NextResponse.json(p.error.flatten(), { status: 400 });
  const d = p.data;
  const m = await requireMember(d.orgId);
  if (m instanceof NextResponse) return m;
  if (!can(m.role.level, "task:create")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  if (d.audience !== "ALL") {
    if (!d.targetId) return NextResponse.json({ error: "targetId required" }, { status: 400 });
    // The target must belong to the same org, so nobody can post into another tenant.
    const ok =
      d.audience === "CLASS" ? await prisma.class.findFirst({ where: { id: d.targetId, orgId: d.orgId,
          ...(seesEverything(m.role.level) ? {} : { teacherId: m.id }) } }) :
      d.audience === "ROLE" ? await prisma.role.findFirst({ where: { id: d.targetId, orgId: d.orgId } }) :
      await prisma.membership.findFirst({ where: { id: d.targetId, orgId: d.orgId } });
    if (!ok) return NextResponse.json({ error: "Invalid target" }, { status: 400 });
  }
  const task = await prisma.task.create({ data: { ...d, dueAt: d.dueAt ? new Date(d.dueAt) : null, authorId: m.id } });
  return NextResponse.json(task, { status: 201 });
}

export async function GET(req: Request) {
  const orgId = new URL(req.url).searchParams.get("orgId") ?? "";
  const m = await requireMember(orgId);
  if (m instanceof NextResponse) return m;
  if (seesEverything(m.role.level))
    return NextResponse.json(await prisma.task.findMany({ where: { orgId }, orderBy: { dueAt: "asc" } }));
  const classIds = (await prisma.enrollment.findMany({ where: { membershipId: m.id }, select: { classId: true } }))
    .map((e) => e.classId);
  const tasks = await prisma.task.findMany({
    where: { orgId, OR: [
      { authorId: m.id }, { audience: "ALL" },
      { audience: "ROLE", targetId: m.roleId }, { audience: "PERSON", targetId: m.id },
      { audience: "CLASS", targetId: { in: classIds } },
    ] },
    orderBy: { dueAt: "asc" },
  });
  return NextResponse.json(tasks);
}
