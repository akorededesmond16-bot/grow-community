import { NextResponse } from "next/server";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";
import { prisma } from "@/lib/db";
import { ROLE_TEMPLATES } from "@/lib/permissions";

const Base = z.object({
  name: z.string().min(1).max(100),
  email: z.string().email().toLowerCase(),
  password: z.string().min(8).max(200),
});
const Body = z.discriminatedUnion("mode", [
  Base.extend({ mode: z.literal("create"), orgName: z.string().min(1).max(120),
    orgType: z.enum(["COMPANY", "SCHOOL", "HOSPITAL", "NGO", "COMMUNITY"]), roleName: z.string() }),
  Base.extend({ mode: z.literal("join"), joinCode: z.string().min(4), roleName: z.string() }),
]);

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json(parsed.error.flatten(), { status: 400 });
  const d = parsed.data;
  if (await prisma.user.findUnique({ where: { email: d.email } }))
    return NextResponse.json({ error: "Email already registered" }, { status: 409 });
  const passwordHash = await bcrypt.hash(d.password, 12);

  if (d.mode === "create") {
    const tpl = ROLE_TEMPLATES[d.orgType];
    if (!tpl.some((r) => r.name === d.roleName))
      return NextResponse.json({ error: "Unknown role" }, { status: 400 });
    // The creator always becomes the owner; roleName is their title in the org.
    await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({ data: { name: d.name, email: d.email, passwordHash } });
      const org = await tx.organization.create({
        data: { name: d.orgName, type: d.orgType, joinCode: randomBytes(3).toString("hex").toUpperCase(),
          roles: { create: tpl.map((r, i) => ({ name: r.name, level: r.level, rank: i })) } },
        include: { roles: true },
      });
      const ownerRole = org.roles.find((r) => r.level === "OWNER")!;
      await tx.membership.create({ data: { userId: user.id, orgId: org.id, roleId: ownerRole.id } });
    });
    return NextResponse.json({ ok: true });
  }

  const org = await prisma.organization.findUnique({
    where: { joinCode: d.joinCode.toUpperCase() }, include: { roles: true } });
  if (!org) return NextResponse.json({ error: "Invalid code" }, { status: 404 });
  const role = org.roles.find((r) => r.name === d.roleName);
  // Security: joiners may only self-select MEMBER-level roles (e.g. Student, Staff).
  // Teachers, principals etc. must be promoted by an owner or admin.
  if (!role || role.level !== "MEMBER")
    return NextResponse.json({ error: "Pick a member-level role; admins promote you later" }, { status: 400 });
  await prisma.user.create({ data: { name: d.name, email: d.email, passwordHash,
    memberships: { create: { orgId: org.id, roleId: role.id } } } });
  return NextResponse.json({ ok: true });
}
