"use client";

import Image from "next/image";
import { usePreferences } from "@/components/preferences-provider";

export function LandingReportsPreview() {
  const { theme } = usePreferences();

  return (
    <Image
      alt=""
      className="landing-report-preview-image"
      height={768}
      sizes="(max-width: 760px) 100vw, 50vw"
      src={theme === "dark" ? "/landing/reports-dark.png" : "/landing/reports-light.png"}
      width={1377}
    />
  );
}
