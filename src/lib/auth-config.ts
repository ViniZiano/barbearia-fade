import { isDemo } from "./db";
export function authOrigin() {
  const url = new URL(process.env.APP_URL || "http://127.0.0.1:3000");
  if (
    url.protocol !== "https:" &&
    !(
      process.env.NODE_ENV !== "production" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    )
  )
    throw Error("APP_URL exige HTTPS em produção.");
  return url.origin;
}
export function googleConfigured() {
  return (
    !isDemo() &&
    !!process.env.GOOGLE_CLIENT_ID &&
    !!process.env.GOOGLE_CLIENT_SECRET
  );
}
export function recoveryConfigured() {
  return !isDemo() && !!process.env.SMTP_URL && !!process.env.MAIL_FROM;
}
export function publicAuthConfig() {
  return {
    googleEnabled: googleConfigured(),
    recoveryEnabled: recoveryConfigured(),
  };
}
