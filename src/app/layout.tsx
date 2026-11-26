import type { Metadata, Viewport } from "next";
import { ThemeSync } from "@/components/theme-sync";
import { AuthSessionMaintenance } from "@/components/auth-session-maintenance";
import "./globals.css";
import "./readability.css";
import "./focused.css";
import "./urban.css";
import "./pocket.css";
import "./product.css";
import "./theme.css";
import "@/components/growth.css";
export const metadata: Metadata = {
  title: "Fade",
  description: "Agendamentos e gestão da Fade.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/fade-icone.svg", apple: "/fade-icon-192.png" },
  appleWebApp: {
    capable: true,
    title: "Fade",
    statusBarStyle: "default",
  },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0b0d10",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{document.documentElement.dataset.theme=localStorage.getItem('ph-theme')==='light'?'light':'dark'}catch(e){}`,
          }}
        />
      </head>
      <body>
        <ThemeSync />
        <AuthSessionMaintenance />
        {children}
      </body>
    </html>
  );
}
