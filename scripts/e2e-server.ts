import path from "node:path";
import { spawn } from "node:child_process";
import { createDatabase } from "../src/lib/db";
import { seedDemo } from "../src/lib/seed";
import { passwordHash, hash } from "../src/lib/security";
import { authFixtures as f } from "../e2e/auth-fixtures";
import { clientPasswordHash } from "../src/lib/client-password";

const directory = path.resolve(process.env.DEMO_DATA_DIR || "");
const parent = path.resolve(process.cwd(), ".data") + path.sep;
const origin = new URL(process.env.APP_URL || "http://127.0.0.1:3110");
if (
  process.env.DATABASE_URL ||
  !directory.startsWith(parent) ||
  !path.basename(directory).startsWith("e2e-") ||
  origin.hostname !== "127.0.0.1"
)
  throw Error("E2E fixtures require an isolated local e2e database.");
const db = await createDatabase(directory);
try {
  await seedDemo(db);
  const clientPassword = await clientPasswordHash("Minha conta pessoal 2026");
  for (let index = 0; index < 20; index++) {
    const phone = "81977" + String(index).padStart(6, "0");
    await db.query(
      "INSERT INTO client_accounts(id,name,phone,email,password_hash,recovery_hash) VALUES($1,'Cliente fixture',$2,$3,$4,$5)",
      [
        `fixture-client-${index}`,
        phone,
        `client-${index}@example.invalid`,
        clientPassword,
        hash(`PH-fixture-client-recovery-code-${index}-0123456789abcdef`),
      ],
    );
  }
  await db.query(
    "INSERT INTO client_signups(token_hash,name,email,phone,password_hash) VALUES($1,'Lucas Cadastro','signup-e2e@example.invalid','81977999999',$2)",
    [hash(f.signupToken), clientPassword],
  );
  const stored = passwordHash(f.password);
  for (const [id, email, role] of [
    ["auth-e2e-admin", f.email, "admin"],
    ["auth-e2e-staff", f.staffEmail, "staff"],
    ["auth-e2e-reset", f.resetEmail, "admin"],
  ])
    await db.query(
      "INSERT INTO users(id,name,email,password_hash,role) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO NOTHING",
      [id, "Teste isolado", email, stored, role],
    );
  await db.query(
    "INSERT INTO password_resets(token_hash,audience,target_id,password_snapshot) VALUES($1,'admin','auth-e2e-reset',$2)",
    [hash(f.resetToken), stored],
  );
  await db.query(
    "INSERT INTO sessions(id,user_id,expires_at,absolute_expires_at) VALUES($1,'auth-e2e-admin',now()-interval '1 second',now()-interval '1 second')",
    [hash(f.expiredToken)],
  );
  await db.query(
    "INSERT INTO client_accounts(id,name,email,password_hash) VALUES($1,'Cliente Google','google-client@example.invalid',NULL)",
    [f.googleClientId],
  );
  await db.query(
    "INSERT INTO google_identities(id,subject,audience,account_id,email) VALUES('fixture-google-identity','fixture-sub','client',$1,'google-client@example.invalid')",
    [f.googleClientId],
  );
  await db.query(
    "INSERT INTO client_sessions(id,account_id,expires_at,absolute_expires_at) VALUES($1,$2,now()+interval '1 hour',now()+interval '1 day')",
    [hash(f.googleClientToken), f.googleClientId],
  );
} finally {
  await db.close();
}
const child = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "dev",
    "--hostname",
    "127.0.0.1",
    "--port",
    origin.port || "3110",
  ],
  { stdio: "inherit", windowsHide: true, env: process.env },
);
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code || 0));
