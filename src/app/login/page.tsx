import type { Metadata } from "next";
import { Suspense } from "react";
import LoginClient from "./LoginClient";

export const metadata: Metadata = {
  title: "기업 관리자 · 회원 로그인 | 마음데이타",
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
            minHeight: "70vh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "var(--color-text-desc)",
            fontSize: "0.95rem",
            fontWeight: 600,
          }}
        >
          로그인 페이지를 준비하고 있습니다...
        </div>
      }
    >
      <LoginClient />
    </Suspense>
  );
}
