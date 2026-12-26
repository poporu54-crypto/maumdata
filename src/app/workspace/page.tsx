import type { Metadata } from "next";
import { Suspense } from "react";
import WorkspaceClient from "./WorkspaceClient";

export const metadata: Metadata = {
  title: "내 기업 관리 센터",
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
            minHeight: "72vh",
            padding: "36px 20px",
            display: "flex",
            justifyContent: "center",
          }}
        >
          <div style={{ width: "min(1280px, 100%)", display: "flex", flexDirection: "column", gap: "18px" }}>
            <div className="card" style={{ height: "180px", border: "1px solid var(--color-border)", opacity: 0.6 }} />
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "14px" }}>
              <div className="card" style={{ height: "96px", border: "1px solid var(--color-border)", opacity: 0.55 }} />
              <div className="card" style={{ height: "96px", border: "1px solid var(--color-border)", opacity: 0.55 }} />
              <div className="card" style={{ height: "96px", border: "1px solid var(--color-border)", opacity: 0.55 }} />
              <div className="card" style={{ height: "96px", border: "1px solid var(--color-border)", opacity: 0.55 }} />
            </div>
          </div>
        </div>
      }
    >
      <WorkspaceClient />
    </Suspense>
  );
}
