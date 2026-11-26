"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { BrandMark, BrandLogo } from "./brand-mark";
import { Connection, api } from "./shared";
import { Login } from "./login";
import { ClientSignup } from "./client-signup";
import auth from "./auth.module.css";
import styles from "./auth-switch.module.css";

export function AuthSwitch({
  initialMode = "login",
  audience = "client",
  demo = false,
  googleEnabled,
  signupEnabled,
  notice,
}: {
  initialMode?: "login" | "signup";
  audience?: "admin" | "client";
  demo?: boolean;
  googleEnabled?: boolean;
  signupEnabled?: boolean;
  notice?: string;
}) {
  const [isSignUp, setIsSignUp] = useState(initialMode === "signup");
  const [loginAudience, setLoginAudience] = useState(audience);
  const [moving, setMoving] = useState(false);
  const [canSignup, setCanSignup] = useState(signupEnabled ?? false);
  const root = useRef<HTMLDivElement>(null),
    transitioning = useRef(false),
    mode = useRef(initialMode === "signup"),
    focusRequested = useRef(false),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusForm = (signup: boolean) => {
    const title = root.current?.querySelector<HTMLHeadingElement>(
      `[data-auth-form="${signup ? "signup" : "login"}"] h1`,
    );
    if (title) {
      title.tabIndex = -1;
      title.focus();
    }
  };
  useLayoutEffect(() => {
    if (moving || !focusRequested.current) return;
    focusRequested.current = false;
    focusForm(isSignUp);
  }, [moving, isSignUp, loginAudience]);
  useEffect(() => {
    if (signupEnabled !== undefined) return;
    let active = true;
    void api("auth/config")
      .then((c) => {
        if (active) setCanSignup(!!c.recoveryEnabled);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [signupEnabled]);
  useEffect(() => {
    const onPop = () => {
      if (timer.current) clearTimeout(timer.current);
      root.current?.focus({ preventScroll: true });
      const signup = location.pathname === "/cliente/cadastro";
      transitioning.current = false;
      mode.current = signup;
      focusRequested.current = true;
      setIsSignUp(signup);
      setLoginAudience(
        location.pathname.startsWith("/admin") ? "admin" : "client",
      );
      setMoving(false);
    };
    window.addEventListener("popstate", onPop);
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const onMotionChange = () => {
      if (!preference.matches || !transitioning.current) return;
      if (timer.current) clearTimeout(timer.current);
      transitioning.current = false;
      focusRequested.current = true;
      setMoving(false);
    };
    preference.addEventListener("change", onMotionChange);
    return () => {
      window.removeEventListener("popstate", onPop);
      preference.removeEventListener("change", onMotionChange);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);
  function switchMode(signup: boolean) {
    if (
      transitioning.current ||
      signup === mode.current ||
      root.current?.querySelector('[aria-busy="true"]')
    )
      return;
    root.current?.focus({ preventScroll: true });
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    transitioning.current = !reduced;
    mode.current = signup;
    focusRequested.current = true;
    setMoving(!reduced);
    setIsSignUp(signup);
    // Public signup always returns to client login. Admin authorization remains separate.
    setLoginAudience("client");
    history.pushState(null, "", signup ? "/cliente/cadastro" : "/cliente");
    const done = () => {
      transitioning.current = false;
      setMoving(false);
    };
    if (reduced) done();
    else timer.current = setTimeout(done, 600);
  }
  return (
    <div
      ref={root}
      tabIndex={-1}
      className={`${auth.page} ${styles.stage} ${isSignUp ? `${styles.signUpMode} sign-up-mode` : ""}`}
      data-auth-mode={isSignUp ? "signup" : "login"}
      data-transitioning={moving}
    >
      <Connection />
      <div className={styles.circle} data-auth-circle aria-hidden="true" />
      <aside className={styles.visual} aria-label="Fade">
        <a className={styles.wordmark} href="/agendar" aria-label="Fade">
          <BrandLogo />
        </a>
        <div className={styles.panelBody}>
          <div className={styles.monogram} aria-hidden="true">
            <BrandMark />
          </div>
          <div className={styles.panelCopy} key={isSignUp ? "signup" : "login"}>
            <h2>{isSignUp ? "Já tem uma conta?" : "Novo por aqui?"}</h2>
            <p>
              {isSignUp
                ? "Entre para acompanhar seus horários."
                : "Crie sua conta para agendar."}
            </p>
          </div>
          <button
            type="button"
            className={styles.panelButton}
            disabled={moving}
            onClick={() => switchMode(!isSignUp)}
          >
            {isSignUp ? "Entrar" : "Criar conta"}
          </button>
        </div>
      </aside>
      <main className={styles.formsPane}>
        <a className={styles.mobileBrand} href="/agendar" aria-label="Fade">
          <span>
            <BrandMark />
          </span>
          Fade
        </a>
        {notice && (
          <p role="status" className={`${auth.notice} ${styles.feedback}`}>
            {notice}
          </p>
        )}
        <div
          className={styles.forms}
          onClickCapture={(event) => {
            const anchor = (event.target as HTMLElement).closest("a");
            if (
              anchor &&
              ["/cliente", "/cliente/cadastro"].includes(
                anchor.getAttribute("href") || "",
              )
            ) {
              event.preventDefault();
              switchMode(anchor.getAttribute("href") === "/cliente/cadastro");
            }
          }}
        >
          <section
            className={styles.form}
            data-auth-form="login"
            data-active={!isSignUp}
            aria-hidden={isSignUp}
            inert={isSignUp || moving}
          >
            <Login
              key={loginAudience}
              demo={demo}
              audience={loginAudience}
              googleEnabled={googleEnabled}
              embedded
            />
          </section>
          <section
            className={styles.form}
            data-auth-form="signup"
            data-active={isSignUp}
            aria-hidden={!isSignUp}
            inert={!isSignUp || moving}
          >
            <ClientSignup
              enabled={canSignup}
              googleEnabled={googleEnabled}
              embedded
            />
          </section>
        </div>
        <div className={styles.mobileSwitch}>
          <span>{isSignUp ? "Já tem uma conta?" : "Novo por aqui?"}</span>
          <button
            type="button"
            disabled={moving}
            onClick={() => switchMode(!isSignUp)}
          >
            {isSignUp ? "Entrar" : "Criar conta"}
          </button>
        </div>
        <footer className={styles.footer} inert={moving} aria-hidden={moving}>
          <a href="/agendar">Agendar</a>
          <a href={loginAudience === "admin" ? "/cliente" : "/admin/login"}>
            {loginAudience === "admin"
              ? "Área do cliente"
              : "Painel administrativo"}
          </a>
          <a href="/privacidade">Privacidade</a>
        </footer>
      </main>
    </div>
  );
}
