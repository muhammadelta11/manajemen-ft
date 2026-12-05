"use client";

import { Suspense } from "react";
import { PwaInstallBanner, PwaRegister } from "@/components/pwa-install";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PwaRegister />
      {children}
      <Suspense fallback={null}>
        <PwaInstallBanner />
      </Suspense>
    </>
  );
}
