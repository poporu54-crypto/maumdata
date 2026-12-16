"use client";

import React, { useEffect } from "react";
import { usePathname } from "next/navigation";

interface PublicSiteShellProps {
  header: React.ReactNode;
  extras: React.ReactNode;
  footer: React.ReactNode;
  children: React.ReactNode;
}

export default function PublicSiteShell({
  header,
  extras,
  footer,
  children,
}: PublicSiteShellProps) {
  const pathname = usePathname();
  const isStandaloneAdmin =
    pathname === "/admin" || Boolean(pathname?.startsWith("/admin/"));

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (isStandaloneAdmin) {
      document.body.dataset.adminStandalone = "true";
    } else {
      delete document.body.dataset.adminStandalone;
    }
    return () => {
      delete document.body.dataset.adminStandalone;
    };
  }, [isStandaloneAdmin]);

  if (isStandaloneAdmin) {
    return <div className="admin-standalone-root">{children}</div>;
  }

  return (
    <>
      {header}
      <main style={{ flex: 1, display: "flex", flexDirection: "column" }}>
        {children}
      </main>
      {extras}
      {footer}
    </>
  );
}
