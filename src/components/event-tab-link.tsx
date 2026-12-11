"use client";

import Link, { useLinkStatus } from "next/link";
import type { ReactNode } from "react";

function PendingIndicator() {
  const { pending } = useLinkStatus();
  return pending ? <span className="event-tab-pending" role="status">Loading...</span> : null;
}

export function EventTabLink({ href, children }: { href: string; children: ReactNode }) {
  return <Link href={href}>{children}<PendingIndicator /></Link>;
}
