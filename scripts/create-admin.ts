import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { z } from "zod";
import { database, isDemo } from "../src/lib/db";
import { id, passwordHash, audit } from "../src/lib/security";
try {
  process.loadEnvFile(".env.local");
} catch {}
if (isDemo()) {
  console.error(
    "Configure DATABASE_URL em .env.local antes de cadastrar o administrador real. A demonstração tem acesso próprio.",
  );
  process.exit(1);
}
let muted = false;
const output = new Writable({
  write(chunk, encoding, callback) {
    if (!muted) process.stdout.write(chunk, encoding as BufferEncoding);
    callback();
  },
});
const rl = createInterface({ input: process.stdin, output, terminal: true });
try {
  const name = z
    .string()
    .trim()
    .min(2)
    .max(100)
    .parse(await rl.question("Nome: "));
  const email = z
    .email()
    .parse((await rl.question("E-mail: ")).trim().toLowerCase());
  process.stdout.write("Senha (mínimo 12 caracteres, entrada oculta): ");
  muted = true;
  const password = z
    .string()
    .min(12)
    .max(200)
    .parse(await rl.question(""));
  muted = false;
  process.stdout.write("\n");
  const db = await database();
  await db.transaction(async (tx) => {
    const uid = id();
    await tx.query(
      "INSERT INTO users(id,name,email,password_hash) VALUES($1,$2,$3,$4)",
      [uid, name, email, passwordHash(password)],
    );
    await audit(tx, "admin.created", uid, "local-cli");
  });
  console.log("Administrador criado. Nenhuma senha foi salva em arquivo.");
} catch {
  console.error(
    "Não foi possível cadastrar. Revise os campos, a conexão e se o e-mail já existe.",
  );
  process.exitCode = 1;
} finally {
  muted = false;
  rl.close();
  process.exit(process.exitCode || 0);
}
