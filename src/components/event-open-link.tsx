"use client";

import Link from "next/link";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { isNavigationClick, notifyNavigationPending, usePendingNavigation } from "@/components/event-navigation-pending";

export default function EventOpenLink({ eventName, href }: { eventName: string; href: string }) {
  const pending = usePendingNavigation(href);
  const [prefetch, setPrefetch] = useState(false);

  return (
    <Link
      aria-label={`View ${eventName}`}
      className="table-row-action"
      href={href}
      onClick={(event) => {
        if (isNavigationClick(event)) notifyNavigationPending(href);
      }}
      onFocus={() => setPrefetch(true)}
      onPointerEnter={() => setPrefetch(true)}
      prefetch={prefetch}
    >
      {pending ? (
        <span aria-label={`Opening ${eventName}`} role="status">
          <LoaderCircle aria-hidden="true" className="spin" size={14} />
        </span>
      ) : (
        <ArrowRight aria-hidden="true" size={14} />
      )}
    </Link>
  );
}
