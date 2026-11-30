"use client";

import Link from "next/link";
import type { ReactNode, MouseEvent } from "react";
import { isNavigationClick, notifyNavigationPending } from "@/components/event-navigation-pending";

export default function EventNameLink({
  children,
  href,
}: {
  children: ReactNode;
  href: string;
}) {
  return (
    <Link
      className="table-event-name"
      href={href}
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        if (isNavigationClick(event)) notifyNavigationPending(href);
      }}
    >
      {children}
    </Link>
  );
}
