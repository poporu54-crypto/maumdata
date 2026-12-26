import type { Metadata } from "next";
import { Suspense } from "react";
import LoginClient from "./LoginClient";

export const metadata: Metadata = {
  title: "기업 관리자 · 회원 로그인",
  description:
    "마음데이타 기업 공식 프로필 관리 및 영구 전자계약 보관함 통합 로그인 포털입니다.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div
          style={{
            minHeight: "72vh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "40px 20px",
          }}
        >
          <div
            className="card"
            style={{
              width: "min(440px, 100%)",
              padding: "32px 28px",
              display: "flex",
              flexDirection: "column",
              gap: "14px",
              border: "1px solid var(--color-border)",
            }}
          >
            <div style={{ width: "120px", height: "18px", borderRadius: "8px", backgroundColor: "var(--color-border)", opacity: 0.45 }} />
            <div style={{ width: "75%", height: "28px", borderRadius: "8px", backgroundColor: "var(--color-border)", opacity: 0.5 }} />
            <div style={{ width: "100%", height: "48px", borderRadius: "12px", backgroundColor: "var(--color-border)", opacity: 0.35, marginTop: "8px" }} />
            <div style={{ width: "100%", height: "48px", borderRadius: "12px", backgroundColor: "var(--color-border)", opacity: 0.35 }} />
            <div style={{ width: "100%", height: "48px", borderRadius: "12px", backgroundColor: "var(--color-border)", opacity: 0.35 }} />
          </div>
        </div>
      }
    >
      <LoginClient />
    </Suspense>
  );
}
