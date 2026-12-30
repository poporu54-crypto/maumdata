"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { getLoggedInUser, type ContractUser } from "@/lib/contractStorage";

export default function HeaderAuthButton() {
  const [user, setUser] = useState<ContractUser | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);

    const syncUser = () => {
      setUser(getLoggedInUser());
    };

    syncUser();
    window.addEventListener("maumdata-auth-change", syncUser);
    window.addEventListener("storage", syncUser);

    return () => {
      window.removeEventListener("maumdata-auth-change", syncUser);
      window.removeEventListener("storage", syncUser);
    };
  }, []);

  if (!mounted || !user) {
    return (
      <Link href="/login" prefetch={false} className="header-auth-pill" aria-label="기업 및 회원 로그인">
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        </svg>
        <span>로그인</span>
      </Link>
    );
  }

  const displayName = (user.company || user.name || "내 기업").trim();
  const initial = displayName.charAt(0).toUpperCase() || "기";

  return (
    <Link
      href="/workspace"
      prefetch={false}
      className="header-auth-pill is-signed-in"
      aria-label={`${displayName} 기업관리`}
      title={`${displayName} 기업관리 워크스페이스로 이동`}
    >
      <span className="header-auth-avatar" aria-hidden="true">
        {initial}
      </span>
      <span className="header-auth-name">{displayName}</span>
      <span className="header-auth-role">기업관리</span>
    </Link>
  );
}
