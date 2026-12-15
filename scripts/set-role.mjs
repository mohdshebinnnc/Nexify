#!/usr/bin/env node
/**
 * Promote or demote an account. This is how the first administrator is
 * created: it needs direct database access, so no web request can grant ADMIN.
 *
 *   npm run user:role -- someone@example.com ADMIN
 *   npm run user:role -- someone@example.com USER
 *
 * The user must already have signed up. Their open sessions pick up the new
 * role within a minute; admin pages and APIs check the database immediately.
 */
import { neon } from "@neondatabase/serverless";

for (const file of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(file);
  } catch {
    // File not present: rely on the real environment.
  }
}

const [rawEmail, rawRole] = process.argv.slice(2);
const email = rawEmail?.trim().toLowerCase();
const role = rawRole?.trim().toUpperCase();

if (!email || !["USER", "ADMIN"].includes(role ?? "")) {
  console.error("Usage: npm run user:role -- <email> <USER|ADMIN>");
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set (checked .env.local, .env and the environment).");
  process.exit(1);
}

const sql = neon(process.env.DATABASE_URL);
const rows = await sql`
  UPDATE users SET role = ${role}::user_role, updated_at = now()
  WHERE email = ${email}
  RETURNING email, role`;

if (rows.length === 0) {
  console.error(`No account found for ${email}. Sign up first, then run this again.`);
  process.exit(1);
}
console.log(`${rows[0].email} is now ${rows[0].role}.`);
