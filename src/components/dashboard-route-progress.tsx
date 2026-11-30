"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

export function DashboardRouteProgress() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const currentRoute = `${pathname}?${search}`;
  const [pendingNavigation, setPendingNavigation] = useState<{ fromPath: string } | null>(null);
  if (pendingNavigation && pendingNavigation.fromPath !== currentRoute) setPendingNavigation(null);
  const pending = pendingNavigation?.fromPath === currentRoute;

  useEffect(() => {
    function handleClick(event: MouseEvent) {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (!(event.target instanceof Element)) return;

      const link = event.target.closest("a[href]");
      if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;

      const target = new URL(link.href);
      const isDashboardRoute =
        target.pathname === "/dashboard" || target.pathname.startsWith("/dashboard/");
      const targetRoute = `${target.pathname}?${target.searchParams.toString()}`;
      if (
        target.origin !== window.location.origin ||
        !isDashboardRoute ||
        targetRoute === `${window.location.pathname}?${window.location.search.slice(1)}`
      ) {
        return;
      }

      setPendingNavigation({ fromPath: currentRoute });
    }

    document.addEventListener("click", handleClick, true);
    return () => document.removeEventListener("click", handleClick, true);
  }, [currentRoute]);

  return (
    <>
      <div aria-hidden="true" className={`dashboard-route-progress${pending ? " is-pending" : ""}`}>
        <span />
      </div>
      <span className="sr-only" role="status">{pending ? "Loading new page" : ""}</span>
    </>
  );
}
