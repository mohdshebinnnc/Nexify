import { neon } from "@neondatabase/serverless";

export function getDb() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL environment variable is not set");
  }
  return neon(process.env.DATABASE_URL);
}

let dbInitialized = false;

export async function ensureDb() {
  if (dbInitialized) return;
  const sql = getDb();
  await sql`
    CREATE TABLE IF NOT EXISTS analysis_history (
      id SERIAL PRIMARY KEY,
      mode VARCHAR(20) NOT NULL,
      language VARCHAR(30) NOT NULL,
      code TEXT NOT NULL,
      result TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `;
  dbInitialized = true;
}

export async function initDb() {
  await ensureDb();
}

export async function saveAnalysis(
  mode: string,
  language: string,
  code: string,
  result: string
) {
  try {
    await ensureDb();
    const sql = getDb();
    await sql`
      INSERT INTO analysis_history (mode, language, code, result)
      VALUES (${mode}, ${language}, ${code}, ${result})
    `;
  } catch (error) {
    console.error("Failed to save analysis:", error);
  }
}

export async function getHistory(limit = 20) {
  await ensureDb();
  const sql = getDb();
  const rows = await sql`
    SELECT id, mode, language, code, result, created_at
    FROM analysis_history
    ORDER BY created_at DESC
    LIMIT ${limit}
  `;
  return rows;
}

export async function deleteHistoryItem(id: number) {
  await ensureDb();
  const sql = getDb();
  await sql`DELETE FROM analysis_history WHERE id = ${id}`;
}
