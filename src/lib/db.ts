import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { Pool } from "pg";
import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import type { Row, Settings } from "./types";
export interface Query {
  query<T extends Row = Row>(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: T[] }>;
}
export interface Database extends Query {
  close(): Promise<void>;
  transaction<T>(fn: (tx: Query) => Promise<T>): Promise<T>;
}
export const isDemo = () => !process.env.DATABASE_URL;
export const defaults: Settings = {
  name: "Fade",
  professional: "PH",
  phone: "",
  address: "",
  timezone: "America/Recife",
  opening: 540,
  closing: 1200,
  breakStart: 720,
  breakEnd: 780,
  closedDays: [0],
  slotStep: 15,
  minNotice: 30,
  horizon: 60,
  cancellationHours: 2,
  requireConfirmation: true,
  monthlyGoal: 0,
  loyaltyVisits: 0,
  loyaltyBenefit: "",
};
const globalDb = globalThis as unknown as { barberDb?: Promise<Database> };
export async function createDatabase(location?: string): Promise<Database> {
  if (
    !location &&
    !process.env.DATABASE_URL &&
    process.env.NODE_ENV === "production" &&
    process.env.ALLOW_DEMO !== "true"
  )
    throw new Error(
      "Configure DATABASE_URL para produção. Para demonstração local explícita, use ALLOW_DEMO=true.",
    );
  let db: Database;
  if (process.env.DATABASE_URL && !location) {
    const pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl:
        process.env.DATABASE_SSL === "true"
          ? { rejectUnauthorized: true }
          : undefined,
      max: 10,
    });
    db = {
      close: () => pool.end(),
      query: (sql, params) => pool.query(sql, params),
      transaction: async (fn) => {
        const c = await pool.connect();
        try {
          await c.query("BEGIN");
          const r = await fn(c);
          await c.query("COMMIT");
          return r;
        } catch (e) {
          await c.query("ROLLBACK");
          throw e;
        } finally {
          c.release();
        }
      },
    };
  } else {
    const dir =
      location ||
      process.env.DEMO_DATA_DIR ||
      path.join(process.cwd(), ".data", "demo");
    if (dir !== "memory://") await mkdir(dir, { recursive: true });
    const p = new PGlite(dir, { extensions: { btree_gist } });
    db = {
      close: () => p.close(),
      query: (sql, params) => p.query(sql, params),
      transaction: (fn) => p.transaction((tx) => fn(tx as Query)),
    };
  }
  for (const f of [
    "001_initial.sql",
    "002_postgres_exclusion.sql",
    "003_operations.sql",
    "004_booking_contact.sql",
    "005_notifications.sql",
    "006_client_accounts.sql",
    "007_authentication.sql",
    "008_client_signup.sql",
    "009_growth.sql",
    "010_fade_brand.sql",
  ]) {
    const sql = await readFile(
      path.join(process.cwd(), "migrations", f),
      "utf8",
    );
    // PGlite query uses the extended protocol; migrations contain multiple statements.
    await db.transaction(async (tx) => {
      if (process.env.DATABASE_URL && !location)
        await tx.query("SELECT pg_advisory_xact_lock(71420261)");
      for (const statement of splitSql(sql)) await tx.query(statement);
    });
  }
  await db.query(
    "INSERT INTO settings(id,value) VALUES(1,$1) ON CONFLICT DO NOTHING",
    [JSON.stringify(defaults)],
  );
  await db.query(
    "INSERT INTO professionals(id,name) VALUES('ph','PH') ON CONFLICT DO NOTHING",
  );
  return db;
}
function splitSql(sql: string) {
  const out: string[] = [];
  let part = "",
    dollar = false;
  for (let i = 0; i < sql.length; i++) {
    if (sql.slice(i, i + 2) === "$$") {
      dollar = !dollar;
      part += "$$";
      i++;
      continue;
    }
    part += sql[i];
    if (sql[i] === ";" && !dollar) {
      out.push(part);
      part = "";
    }
  }
  if (part.trim()) out.push(part);
  return out;
}
export function database() {
  return (globalDb.barberDb ??= (async () => {
    const db = await createDatabase();
    if (isDemo()) {
      const { seedDemo } = await import("./seed");
      await seedDemo(db);
    }
    return db;
  })());
}
export async function settings(db: Query) {
  return (
    await db.query<{ value: Settings }>("SELECT value FROM settings WHERE id=1")
  ).rows[0].value;
}
export async function locked<T>(db: Database, fn: (tx: Query) => Promise<T>) {
  return db.transaction(async (tx) => {
    await tx.query("SELECT id FROM settings WHERE id=1 FOR UPDATE");
    return fn(tx);
  });
}
