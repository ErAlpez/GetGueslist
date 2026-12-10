"use client";

import Link from "next/link";
import type { ReactNode, MouseEvent } from "react";
import { useState } from "react";
import { isNavigationClick, notifyNavigationPending } from "@/components/event-navigation-pending";

export default function EventNameLink({
  children,
  href,
}: {
  children: ReactNode;
  href: string;
}) {
  const [prefetch, setPrefetch] = useState(false);

  return (
    <Link
      className="table-event-name"
      href={href}
      onFocus={() => setPrefetch(true)}
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        if (isNavigationClick(event)) notifyNavigationPending(href);
      }}
      onPointerEnter={() => setPrefetch(true)}
      prefetch={prefetch}
    >
      {children}
    </Link>
  );
}
