import { useEffect, useState, type MouseEvent } from "react";

const pendingListeners = new Set<(href: string) => void>();

export function isNavigationClick(event: MouseEvent<HTMLAnchorElement>) {
  return !(
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  );
}

export function notifyNavigationPending(href: string) {
  pendingListeners.forEach((listener) => listener(href));
}

export function usePendingNavigation(href: string) {
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const listener = (pendingHref: string) => {
      if (pendingHref === href) setPending(true);
    };
    pendingListeners.add(listener);
    return () => {
      pendingListeners.delete(listener);
    };
  }, [href]);

  return pending;
}
