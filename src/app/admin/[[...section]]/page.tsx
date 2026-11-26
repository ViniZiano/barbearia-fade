import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { isDemo } from "@/lib/db";
import { AdminApp } from "@/components/admin";
import { AuthSwitch } from "@/components/auth-switch";
import { PasswordRecovery } from "@/components/password-recovery";
import { publicAuthConfig, recoveryConfigured } from "@/lib/auth-config";
export const viewport = {
  interactiveWidget: "resizes-content" as const,
  viewportFit: "cover" as const,
};
export const dynamic = "force-dynamic";
export const metadata = {
  referrer: "no-referrer" as const,
  robots: { index: false, follow: false },
};
export default async function AdminPage({
  params,
}: {
  params: Promise<{ section?: string[] }>;
}) {
  const { section } = await params;
  const page = section?.[0] || "inicio";
  const user = await currentUser();
  if (page === "login")
    return (
      <AuthSwitch
        audience="admin"
        demo={isDemo()}
        googleEnabled={publicAuthConfig().googleEnabled}
        signupEnabled={recoveryConfigured()}
      />
    );
  if (page === "recuperar" || page === "redefinir")
    return (
      <PasswordRecovery
        audience="admin"
        reset={page === "redefinir"}
        enabled={recoveryConfigured()}
      />
    );
  if (!user) redirect("/admin/login");
  if (user.role !== "admin")
    return (
      <main className="centered">
        Você não tem permissão para acessar este painel.
      </main>
    );
  return <AdminApp section={page} userId={user.id} />;
}
