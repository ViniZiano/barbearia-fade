import { expect, it } from "vitest";
import { Pool } from "pg";
import { createDatabase, defaults } from "../src/lib/db";
import { book } from "../src/lib/service";
import { addDay, dayKey, localDate } from "../src/lib/time";
import { id } from "../src/lib/security";

it.skipIf(!process.env.TEST_POSTGRES_URL)(
  "PostgreSQL externo: migrations, concorrência e pagamentos de pacotes",
  async () => {
    const connection = process.env.TEST_POSTGRES_URL!;
    // This test uses a newly created schema, never a configured application schema.
    const schema = `barber_test_${id()}`;
    if (!/^barber_test_[a-f0-9]{32}$/.test(schema))
      throw Error("Schema inválido");
    const pool = new Pool({ connectionString: connection });
    const original = process.env.DATABASE_URL;
    let db: Awaited<ReturnType<typeof createDatabase>> | undefined;
    try {
      await pool.query(`CREATE SCHEMA ${schema}`);
      const url = new URL(connection);
      url.searchParams.set("options", `-csearch_path=${schema},public`);
      process.env.DATABASE_URL = url.toString();
      db = await createDatabase();
      await db.query("UPDATE settings SET value=$1 WHERE id=1", [
        JSON.stringify({
          ...defaults,
          closedDays: [],
          timezone: "America/Sao_Paulo",
        }),
      ]);
      await db.query(
        "INSERT INTO services(id,name,price,duration,preparation) VALUES('cut','Corte',4500,30,0)",
      );
      const start = localDate(
        addDay(dayKey(), 3),
        540,
        "America/Sao_Paulo",
      ).toISOString();
      const create = () =>
        book(
          {
            name: "Cliente PostgreSQL",
            phone: "11987654321",
            email: "",
            serviceIds: ["cut"],
            start,
            key: id(),
          },
          "visitor",
          db,
        );
      const results = await Promise.allSettled([create(), create()]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(
        (
          await db.query(
            "SELECT version FROM schema_migrations WHERE version=9",
          )
        ).rows,
      ).toHaveLength(1);
    } finally {
      await db?.close();
      if (original === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = original;
      await pool.query(`DROP SCHEMA ${schema} CASCADE`);
      await pool.end();
    }
  },
  60000,
);
