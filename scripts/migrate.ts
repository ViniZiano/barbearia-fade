import { database, isDemo } from "../src/lib/db";
try {
  process.loadEnvFile(".env.local");
} catch {}
await database();
console.log(
  `Migrations aplicadas: ${isDemo() ? "demonstração isolada" : "PostgreSQL configurado"}.`,
);
process.exit(0);
