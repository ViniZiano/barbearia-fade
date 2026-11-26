"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";

/** Keep the browser chrome and other open tabs in step with the saved theme. */
export function ThemeSync() {
  const pathname = usePathname();
  useEffect(() => {
    function updateChrome() {
      const background = getComputedStyle(document.documentElement)
        .getPropertyValue("--background")
        .trim();
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", background);
    }
    function sync(event: StorageEvent) {
      if (event.key !== "ph-theme" && event.key !== null) return;
      let theme = "dark";
      try {
        if (localStorage.getItem("ph-theme") === "light") theme = "light";
      } catch {}
      document.documentElement.dataset.theme = theme;
      updateChrome();
    }
    const observer = new MutationObserver(updateChrome);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    updateChrome();
    window.addEventListener("storage", sync);
    return () => {
      observer.disconnect();
      window.removeEventListener("storage", sync);
    };
  }, [pathname]);
  return null;
}
