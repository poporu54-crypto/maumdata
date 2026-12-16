import type { Metadata } from "next";
import { Suspense } from "react";
import WorkspaceClient from "./WorkspaceClient";

export const metadata: Metadata = {
  title: "내 기업 관리 센터 | 마음데이타",
  description:
    "기업 공식 관리자 본인인증 신청, 브랜드 프로필 꾸미기, 급여·재무·밸류에이션 비공개 설정을 관리하는 전용 워크스페이스입니다.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function WorkspacePage() {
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
          내 기업 관리 센터를 불러오는 중입니다...
        </div>
      }
    >
      <WorkspaceClient />
    </Suspense>
  );
}
