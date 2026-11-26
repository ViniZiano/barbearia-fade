// Test-only identities. scripts/e2e-server.ts refuses production/existing demo paths.
export const authFixtures = {
  email: "auth-admin@example.invalid",
  password: "Senha do teste administrativo 2026",
  staffEmail: "auth-staff@example.invalid",
  expiredToken: "fixture-only-expired-session-0123456789abcdef0123456789abcd",
  resetEmail: "auth-reset@example.invalid",
  resetToken: "fixture-only-password-reset-token-0123456789abcdef0123456789",
  googleClientId: "fixture-google-client",
  signupToken: "fixture-only-email-verification-0123456789abcdef0123456789",
  googleClientToken:
    "fixture-only-client-session-0123456789abcdef0123456789abcdef",
};
