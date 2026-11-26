"use client";
import { useEffect, useRef, useState } from "react";
import { Modal } from "./shared";
export function useUnsavedChanges() {
  const dirty = useRef(false),
    [destination, setDestination] = useState("");
  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => {
      if (dirty.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    const navigate = (e: MouseEvent) => {
      if (
        !dirty.current ||
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      )
        return;
      const link = (e.target as Element).closest<HTMLAnchorElement>("a[href]");
      if (
        !link ||
        link.target === "_blank" ||
        link.download ||
        link.href === location.href
      )
        return;
      const url = new URL(link.href, location.href);
      if (url.origin !== location.origin) return;
      e.preventDefault();
      e.stopPropagation();
      setDestination(url.href);
    };
    window.addEventListener("beforeunload", leave);
    document.addEventListener("click", navigate, true);
    return () => {
      window.removeEventListener("beforeunload", leave);
      document.removeEventListener("click", navigate, true);
    };
  }, []);
  return {
    markDirty: () => {
      dirty.current = true;
    },
    markSaved: () => {
      dirty.current = false;
    },
    prompt: destination ? (
      <Modal
        contextual
        title="Alterações não salvas"
        onClose={() => setDestination("")}
      >
        <div className="quick-form">
          <h3>Descartar alterações?</h3>
          <p>O que você preencheu ainda não foi salvo.</p>
          <div className="unsaved-actions">
            <button
              type="button"
              className="btn"
              onClick={() => setDestination("")}
            >
              Continuar editando
            </button>
            <button
              type="button"
              className="btn danger"
              onClick={() => {
                dirty.current = false;
                location.assign(destination);
              }}
            >
              Descartar e sair
            </button>
          </div>
        </div>
      </Modal>
    ) : null,
  };
}
