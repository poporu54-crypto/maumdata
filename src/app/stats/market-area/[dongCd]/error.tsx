"use client";

import React, { useEffect } from "react";
import Link from "next/link";

export default function MarketAreaError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  unstable_retry?: () => void;
}) {
  useEffect(() => {
    console.error("[MarketArea ErrorBoundary]", error);
  }, [error]);

  const handleRetry = () => {
    if (typeof unstable_retry === "function") {
      unstable_retry();
    } else if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  return (
    <div className="animate-fade-in" style={{ padding: "48px 0 84px 0" }}>
      <div className="container" style={{ maxWidth: "680px" }}>
        <div
          className="card"
          style={{
            padding: "36px 26px",
            textAlign: "center",
            border: "1px solid var(--color-border)",
            backgroundColor: "var(--bg-color-card)",
          }}
        >
          <div style={{ fontSize: "2.4rem", marginBottom: "12px" }} aria-hidden="true">
            ⏳
          </div>
          <h1
            style={{
              fontSize: "1.55rem",
              fontWeight: 850,
              color: "var(--color-text-main)",
              margin: "0 0 10px 0",
              wordBreak: "keep-all",
            }}
          >
            상권 데이터 연동이 일시 지연되고 있습니다
          </h1>
          <p
            style={{
              fontSize: "0.92rem",
              color: "var(--color-text-sub)",
              lineHeight: 1.65,
              maxWidth: "480px",
              margin: "0 auto 24px auto",
              wordBreak: "keep-all",
            }}
          >
            소상공인시장진흥공단 상가(상권)정보 공공 API 응답이 일시적으로 지연되거나 제한되었습니다.
            잠시 후 다시 시도해 주세요.
          </p>
          <div style={{ display: "flex", justifyContent: "center", flexWrap: "wrap", gap: "10px" }}>
            <button
              type="button"
              onClick={handleRetry}
              className="btn-primary"
              style={{
                padding: "11px 22px",
                borderRadius: "12px",
                fontSize: "0.9rem",
                fontWeight: 800,
                cursor: "pointer",
              }}
            >
              다시 불러오기
            </button>
            <Link
              href="/stats/market-area"
              prefetch={false}
              className="btn-secondary"
              style={{
                padding: "11px 22px",
                borderRadius: "12px",
                fontSize: "0.9rem",
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              전국 상권 분석 허브
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
