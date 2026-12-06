"use client";

import React, { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[MaumData GlobalError]", error);
  }, [error]);

  return (
    <html lang="ko">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>서비스 오류가 발생했습니다 | 마음데이타</title>
      </head>
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px 16px",
          backgroundColor: "#f2f4f6",
          color: "#191f28",
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif',
          boxSizing: "border-box",
        }}
      >
        <main
          style={{
            width: "100%",
            maxWidth: "500px",
            backgroundColor: "#ffffff",
            border: "1px solid #e5e8eb",
            borderRadius: "20px",
            padding: "36px 26px",
            boxShadow: "0 10px 30px rgba(0, 0, 0, 0.06)",
            textAlign: "center",
          }}
        >
          <div style={{ fontSize: "2.6rem", marginBottom: "12px" }} aria-hidden="true">
            🛠️
          </div>
          <h1
            style={{
              fontSize: "1.45rem",
              fontWeight: 800,
              margin: "0 0 10px 0",
              letterSpacing: "-0.02em",
              wordBreak: "keep-all",
            }}
          >
            서비스 화면을 불러오는 중 오류가 발생했습니다
          </h1>
          <p
            style={{
              fontSize: "0.92rem",
              color: "#4e5968",
              lineHeight: 1.65,
              margin: "0 0 24px 0",
              wordBreak: "keep-all",
            }}
          >
            일시적인 장애이거나 네트워크 연결이 불안정할 수 있습니다.
            <br />
            아래 버튼을 눌러 다시 시도해 주세요.
          </p>

          {error?.digest && (
            <div
              style={{
                display: "inline-block",
                marginBottom: "20px",
                padding: "5px 12px",
                borderRadius: "8px",
                backgroundColor: "#f2f4f6",
                color: "#4e5968",
                fontSize: "0.75rem",
                fontFamily: "monospace",
              }}
            >
              오류 코드: {error.digest}
            </div>
          )}

          <div
            style={{
              display: "flex",
              justifyContent: "center",
              flexWrap: "wrap",
              gap: "10px",
            }}
          >
            <button
              type="button"
              onClick={() => reset()}
              style={{
                padding: "11px 22px",
                borderRadius: "12px",
                border: "none",
                backgroundColor: "#3182f6",
                color: "#ffffff",
                fontSize: "0.92rem",
                fontWeight: 800,
                cursor: "pointer",
              }}
            >
              다시 시도
            </button>
            <a
              href="/"
              style={{
                padding: "11px 22px",
                borderRadius: "12px",
                backgroundColor: "#e8f3ff",
                color: "#3182f6",
                fontSize: "0.92rem",
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              홈으로 이동
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
