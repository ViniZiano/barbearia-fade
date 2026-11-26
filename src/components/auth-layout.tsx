import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import { BrandMark, BrandLogo } from "./brand-mark";
import { Connection } from "./shared";
import styles from "./auth.module.css";
export function AuthLayout({
  children,
  audience = "admin",
  bare = false,
}: {
  children: ReactNode;
  audience?: "admin" | "client";
  bare?: boolean;
}) {
  if (bare) return <>{children}</>;
  return (
    <div className={styles.page}>
      <Connection />
      <aside className={styles.brandPane} aria-label="Fade">
        <a className={styles.desktopWordmark} href="/agendar" aria-label="Fade">
          <BrandLogo />
          <ArrowUpRight size={20} aria-hidden="true" />
        </a>
        <div className={styles.identityArt} aria-hidden="true">
          <div className={styles.artFrame} />
          <div className={styles.artLine} />
          <div className={styles.heroMark}>
            <BrandMark />
          </div>
          {audience === "admin" && (
            <span className={styles.artLabel}>AGENDA · CLIENTES · GESTÃO</span>
          )}
        </div>
        {audience === "admin" && (
          <div className={styles.brandMessage}>
            <span>FEITO PARA A SUA ROTINA</span>
            <p>
              Sua barbearia,
              <br />
              no controle.
            </p>
          </div>
        )}
        <div className={styles.brandFooter}>
          <span>FADE</span>
          {audience === "admin" && <span>Seu próximo dia começa aqui.</span>}
        </div>
      </aside>
      <main className={styles.formPane}>
        <div className={`${styles.formInner} login-inner`}>
          <a className={styles.mobileBrand} href="/agendar" aria-label="Fade">
            <span>
              <BrandMark />
            </span>
            <span>
              <b>Fade</b>
            </span>
          </a>
          {children}
          <footer className={styles.formFooter}>
            <a href="/cliente">
              Área do cliente <ArrowUpRight size={14} aria-hidden="true" />
            </a>
            <a href="/privacidade">Privacidade</a>
          </footer>
        </div>
      </main>
    </div>
  );
}
