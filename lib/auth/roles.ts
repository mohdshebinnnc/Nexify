/**
 * Roles and permissions. Pure data and functions, safe to import from client
 * components (the navbar uses `can` to decide which links to show) as well as
 * from the server, where the same table is enforced.
 *
 * - GUEST: a visitor with no session. Never stored in the database.
 * - USER:  a registered account.
 * - ADMIN: a registered account that can also manage other accounts.
 */

export const ROLES = ["USER", "ADMIN"] as const;
export type Role = (typeof ROLES)[number];
export type Actor = Role | "GUEST";

const EVERYONE = ["GUEST", "USER", "ADMIN"] as const;
const MEMBERS = ["USER", "ADMIN"] as const;
const ADMINS = ["ADMIN"] as const;

/** Single source of truth for who may do what. */
export const PERMISSIONS = {
  // Public features: guests can use the tutor without an account.
  "code:analyze": EVERYONE,
  "code:run": EVERYONE,
  "share:view": EVERYONE,
  // Features that store data against an account.
  "history:read": MEMBERS,
  "history:delete": MEMBERS,
  "dashboard:read": MEMBERS,
  "share:create": MEMBERS,
  "account:manage": MEMBERS,
  // Administration.
  "admin:users:read": ADMINS,
  "admin:users:update": ADMINS,
} as const satisfies Record<string, readonly Actor[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(actor: Actor, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Actor[]).includes(actor);
}

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

/** Pages that need a session. The proxy signs visitors in; each page re-checks the permission. */
export const PROTECTED_PAGES: readonly { path: string; permission: Permission }[] = [
  { path: "/history", permission: "history:read" },
  { path: "/dashboard", permission: "dashboard:read" },
  { path: "/account", permission: "account:manage" },
  { path: "/admin", permission: "admin:users:read" },
];

/** The protected page a path belongs to ("/admin" and "/admin/x", but not "/administer"). */
export function protectedPageFor(pathname: string) {
  return PROTECTED_PAGES.find((p) => pathname === p.path || pathname.startsWith(`${p.path}/`)) ?? null;
}
