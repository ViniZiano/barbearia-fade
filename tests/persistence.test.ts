import { expect, it } from "vitest";
import path from "node:path";
import { createDatabase } from "../src/lib/db";
import { id } from "../src/lib/security";
it("registros e migrations persistem após fechar e reabrir o banco", async () => {
  const location = path.join(
    process.cwd(),
    ".data",
    "test-persistence-" + id(),
  );
  const first = await createDatabase(location);
  await first.query("INSERT INTO customers(id,name,phone) VALUES($1,$2,$3)", [
    "persistent",
    "Cliente persistido",
    "11912345678",
  ]);
  await first.close();
  const second = await createDatabase(location);
  expect(
    (
      await second.query("SELECT name FROM customers WHERE id=$1", [
        "persistent",
      ])
    ).rows[0].name,
  ).toBe("Cliente persistido");
  expect(
    (await second.query("SELECT version FROM schema_migrations")).rows,
  ).toHaveLength(10);
  await second.close();
});
