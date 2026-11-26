import { database } from "../src/lib/db";
import { runAutomations } from "../src/lib/automations";
const db = await database();
try {
  console.log(JSON.stringify(await runAutomations(db)));
} catch {
  console.error("AUTOMATIONS_FAILED: consulte o histórico de envios.");
  process.exitCode = 1;
} finally {
  await db.close();
}
