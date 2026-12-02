"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import "@/lib/client-global-loading";

type LoadingEvent = { active?: boolean; message?: string };
export function GlobalLoadingIndicator() {
  const pathname = usePathname();
  const [active, setActive] = useState(false);
  const [message, setMessage] = useState("در حال بارگذاری صفحه...");

  useEffect(() => {
    const onLoading = (event: Event) => {
      const detail = (event as CustomEvent<LoadingEvent>).detail;
      setActive(Boolean(detail?.active));
      if (detail?.message) setMessage(detail.message);
    };
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname || url.hash) return;
      setMessage("در حال بارگذاری صفحه...");
      setActive(true);
    };
    const onPopState = () => { setMessage("در حال بارگذاری صفحه..."); setActive(true); };
    window.addEventListener("recreation:loading", onLoading);
    document.addEventListener("click", onClick);
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("recreation:loading", onLoading);
      document.removeEventListener("click", onClick);
      window.removeEventListener("popstate", onPopState);
    };
  }, []);

  useEffect(() => { setActive(false); }, [pathname]);
  if (!active) return null;
  return <div className="global-loading" role="status" aria-live="polite"><span className="global-loading__spinner"/><strong>{message}</strong></div>;
}
