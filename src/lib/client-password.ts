import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, 64, options, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  );
}
export async function clientPasswordHash(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `scrypt$32768$8$3$${salt}$${(await derive(password, salt)).toString("hex")}`;
}
let dummy: Promise<string> | undefined;
export async function clientPasswordMatches(password: string, stored?: string) {
  const target =
    stored ||
    (await (dummy ??= clientPasswordHash(randomBytes(32).toString("hex"))));
  const [algorithm, n, r, p, salt, key] = target.split("$");
  if (
    algorithm !== "scrypt" ||
    n !== "32768" ||
    r !== "8" ||
    p !== "3" ||
    !salt ||
    !key ||
    !/^[a-f0-9]{128}$/.test(key)
  )
    return false;
  const actual = await derive(password, salt);
  return timingSafeEqual(actual, Buffer.from(key, "hex")) && !!stored;
}
