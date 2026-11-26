import { ClientAccount } from "@/components/client-account";
import type { Metadata, Viewport } from "next";
import { VerifyClientSignup } from "@/components/client-signup";
import { AuthSwitch } from "@/components/auth-switch";
import { PasswordRecovery } from "@/components/password-recovery";
import { recoveryConfigured, publicAuthConfig } from "@/lib/auth-config";
export const metadata: Metadata = {
  title: "Minha Conta | Fade",
  description: "Seus agendamentos na Fade.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export const viewport: Viewport = {
  themeColor: "#0b0d10",
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};
export default async function CustomerPage({
  params,
}: {
  params: Promise<{ section?: string[] }>;
}) {
  const { section } = await params;
  if (section?.[0] === "cadastro")
    return (
      <AuthSwitch
        initialMode="signup"
        signupEnabled={recoveryConfigured()}
        googleEnabled={publicAuthConfig().googleEnabled}
      />
    );
  if (section?.[0] === "verificar") return <VerifyClientSignup />;
  if (section?.[0] === "redefinir" || section?.[0] === "recuperar-email")
    return (
      <PasswordRecovery
        audience="client"
        reset={section[0] === "redefinir"}
        enabled={recoveryConfigured()}
      />
    );
  return (
    <ClientAccount
      authConfig={publicAuthConfig()}
      initialMode={
        section?.[0] === "cadastro"
          ? "register"
          : section?.[0] === "recuperar"
            ? "recover"
            : "login"
      }
    />
  );
}
