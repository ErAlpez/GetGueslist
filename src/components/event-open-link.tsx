"use client";

import Link, { useLinkStatus } from "next/link";
import { ArrowRight, LoaderCircle } from "lucide-react";

function EventOpenLinkIcon({ eventName }: { eventName: string }) {
  const { pending } = useLinkStatus();
  if (!pending) return <ArrowRight aria-hidden="true" size={14} />;

  return (
    <span aria-label={`Opening ${eventName}`} role="status">
      <LoaderCircle aria-hidden="true" className="spin" size={14} />
    </span>
  );
}

export function EventOpenLink({ eventName, href }: { eventName: string; href: string }) {
  return (
    <Link aria-label={`View ${eventName}`} className="table-row-action" href={href} prefetch={false}>
      <EventOpenLinkIcon eventName={eventName} />
    </Link>
  );
}
