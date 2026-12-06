"use client";

import React, { useEffect } from "react";
import Link from "next/link";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[MaumData ErrorBoundary]", error);
  }, [error]);

  return (
    <div
      className="animate-fade-in"
      style={{
        minHeight: "65vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "48px 16px 80px 16px",
      }}
    >
      <div
        className="card"
        style={{
          width: "100%",
          maxWidth: "560px",
          padding: "38px 28px",
          textAlign: "center",
          border: "1px solid var(--color-border)",
          backgroundColor: "var(--bg-color-card)",
        }}
      >
        <div style={{ fontSize: "2.6rem", marginBottom: "12px" }} aria-hidden="true">
          ⚠️
        </div>

        <h1
          style={{
            fontSize: "1.55rem",
            fontWeight: 850,
            color: "var(--color-text-main)",
            letterSpacing: "-0.02em",
            margin: "0 0 10px 0",
            wordBreak: "keep-all",
          }}
        >
          일시적인 오류가 발생했습니다
        </h1>

        <p
          style={{
            fontSize: "0.92rem",
            color: "var(--color-text-sub)",
            lineHeight: 1.65,
            margin: "0 auto 24px auto",
            maxWidth: "440px",
            wordBreak: "keep-all",
          }}
        >
          페이지를 불러오는 과정에서 예기치 않은 문제가 발생했습니다.
          <br />
          잠시 후 다시 시도하시거나 홈 화면으로 이동해 주세요.
        </p>

        {error?.digest && (
          <div
            style={{
              display: "inline-block",
              marginBottom: "22px",
              padding: "5px 12px",
              borderRadius: "8px",
              backgroundColor: "var(--bg-color-main)",
              border: "1px solid var(--color-border)",
              fontSize: "0.75rem",
              fontFamily: "monospace",
              color: "var(--color-text-sub)",
            }}
          >
            오류 코드: {error.digest}
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "center", flexWrap: "wrap", gap: "10px" }}>
          <button
            type="button"
            onClick={() => reset()}
            className="btn-primary"
            style={{
              padding: "11px 22px",
              borderRadius: "12px",
              fontSize: "0.92rem",
              fontWeight: 800,
              cursor: "pointer",
            }}
          >
            다시 시도
          </button>

          <Link
            href="/"
            prefetch={false}
            className="btn-secondary"
            style={{
              padding: "11px 22px",
              borderRadius: "12px",
              fontSize: "0.92rem",
              fontWeight: 700,
              textDecoration: "none",
            }}
          >
            홈으로 이동
          </Link>
        </div>
      </div>
    </div>
  );
}
