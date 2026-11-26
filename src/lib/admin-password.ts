import { passwordHash, secret, verifyPassword } from "./security";
// Unknown accounts still perform the same password derivation as known accounts.
let dummy: string | undefined;
export function adminPasswordMatches(password: string, stored?: string) {
  const target = stored || (dummy ??= passwordHash(secret()));
  return verifyPassword(password, target) && !!stored;
}
