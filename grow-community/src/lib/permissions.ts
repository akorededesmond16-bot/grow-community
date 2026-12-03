import type { Level, OrgType } from "@prisma/client";

// Default staff classifications per organisation type. Copied into the Role table
// when an organisation is created, so owners can edit them afterwards.
export const ROLE_TEMPLATES: Record<OrgType, { name: string; level: Level }[]> = {
  COMPANY: [
    { name: "Owner", level: "OWNER" }, { name: "Director", level: "ADMIN" },
    { name: "Manager", level: "MANAGER" }, { name: "Team Lead", level: "MANAGER" },
    { name: "Staff", level: "MEMBER" }, { name: "Intern", level: "MEMBER" },
  ],
  SCHOOL: [
    { name: "Owner", level: "OWNER" }, { name: "Principal", level: "ADMIN" },
    { name: "Vice Principal", level: "ADMIN" }, { name: "Teacher", level: "MANAGER" },
    { name: "Admin Staff", level: "MEMBER" }, { name: "Student", level: "MEMBER" },
  ],
  HOSPITAL: [
    { name: "Owner", level: "OWNER" }, { name: "Medical Director", level: "ADMIN" },
    { name: "Doctor", level: "MANAGER" }, { name: "Nurse", level: "MEMBER" },
    { name: "Pharmacist", level: "MEMBER" }, { name: "Admin Staff", level: "MEMBER" },
  ],
  NGO: [
    { name: "Founder", level: "OWNER" }, { name: "Programme Manager", level: "ADMIN" },
    { name: "Coordinator", level: "MANAGER" }, { name: "Volunteer", level: "MEMBER" },
  ],
  COMMUNITY: [
    { name: "Leader", level: "OWNER" }, { name: "Elder", level: "ADMIN" },
    { name: "Department Head", level: "MANAGER" }, { name: "Member", level: "MEMBER" },
  ],
};

export type Action =
  | "task:create" | "task:grade" | "post:create" | "class:create"
  | "members:manage" | "roles:manage" | "org:settings" | "attendance:mark";

const MATRIX: Record<Level, Action[]> = {
  OWNER: ["task:create", "task:grade", "post:create", "class:create", "members:manage", "roles:manage", "org:settings", "attendance:mark"],
  ADMIN: ["task:create", "task:grade", "post:create", "class:create", "members:manage", "attendance:mark"],
  MANAGER: ["task:create", "task:grade", "post:create", "class:create", "attendance:mark"],
  MEMBER: [],
};

export const can = (level: Level, action: Action) => MATRIX[level].includes(action);
export const seesEverything = (level: Level) => level === "OWNER" || level === "ADMIN";
