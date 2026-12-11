"use client";

import { usePreferences } from "@/components/preferences-provider";

export function DashboardLoadingHeading({ title, kicker, description }: { title: string; kicker: string; description: string }) {
  const { t } = usePreferences();
  return (
    <div>
      <div className="page-kicker">{t(kicker)}</div>
      <h1>{t(title)}</h1>
      <p>{t(description)}</p>
    </div>
  );
}
