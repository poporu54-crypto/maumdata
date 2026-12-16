import React from "react";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "페이지를 찾을 수 없습니다",
  description: "요청하신 페이지를 찾을 수 없습니다. 마음데이타 주요 서비스로 바로 이동해 보세요.",
  robots: {
    index: false,
    follow: true,
  },
};

const QUICK_ROUTES = [
  {
    href: "/",
    icon: "🔍",
    title: "사업자번호 조회 홈",
    desc: "국세청 실시간 휴·폐업 및 기업 분석",
  },
  {
    href: "/bulk-check",
    icon: "⚡",
    title: "거래처 휴·폐업 일괄조회",
    desc: "최대 100건 사업자 상태 1초 검증",
  },
  {
    href: "/directory",
    icon: "🏆",
    title: "기업 랭킹 · 디렉토리",
    desc: "지역·업종별 연봉·매출 상위 기업",
  },
  {
    href: "/compare",
    icon: "⚖️",
    title: "기업 1:1 스펙 비교",
    desc: "두 기업의 연봉·임직원·실적 비교",
  },
  {
    href: "/form",
    icon: "📄",
    title: "무료 표준 서식 센터",
    desc: "300+종 계약서·문서 웹 작성 및 인쇄",
  },
  {
    href: "/contracts",
    icon: "📁",
    title: "계약 보관함",
    desc: "체결된 전자계약 영구 열람",
  },
] as const;

export default function NotFound() {
  return (
    <div
      className="animate-fade-in"
      style={{
        minHeight: "68vh",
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
          maxWidth: "720px",
          padding: "40px 28px",
          textAlign: "center",
          border: "1px solid var(--color-border)",
          backgroundColor: "var(--bg-color-card)",
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "6px 14px",
            borderRadius: "999px",
            backgroundColor: "var(--color-primary-light)",
            color: "var(--color-primary)",
            fontSize: "0.82rem",
            fontWeight: 800,
            marginBottom: "16px",
          }}
        >
          404 NOT FOUND
        </div>

        <h1
          style={{
            fontSize: "1.75rem",
            fontWeight: 850,
            color: "var(--color-text-main)",
            letterSpacing: "-0.025em",
            margin: "0 0 10px 0",
            wordBreak: "keep-all",
          }}
        >
          요청하신 페이지를 찾을 수 없습니다
        </h1>

        <p
          style={{
            fontSize: "0.94rem",
            color: "var(--color-text-sub)",
            lineHeight: 1.65,
            maxWidth: "500px",
            margin: "0 auto 26px auto",
            wordBreak: "keep-all",
          }}
        >
          주소가 변경되었거나 삭제된 페이지일 수 있습니다.
          <br />
          입력하신 주소를 다시 확인하시거나 아래 주요 서비스로 이동해 주세요.
        </p>

        <div style={{ display: "flex", justifyContent: "center", marginBottom: "28px" }}>
          <Link
            href="/"
            prefetch={false}
            className="btn-primary"
            style={{
              padding: "12px 24px",
              borderRadius: "12px",
              fontSize: "0.94rem",
              fontWeight: 800,
              textDecoration: "none",
            }}
          >
            마음데이타 홈으로 이동
          </Link>
        </div>

        <div
          style={{
            borderTop: "1px solid var(--color-border)",
            paddingTop: "22px",
            textAlign: "left",
          }}
        >
          <div
            style={{
              fontSize: "0.82rem",
              fontWeight: 800,
              color: "var(--color-text-sub)",
              marginBottom: "12px",
            }}
          >
            자주 찾는 마음데이타 서비스 바로가기
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(195px, 1fr))",
              gap: "10px",
            }}
          >
            {QUICK_ROUTES.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                className="related-card"
                style={{
                  padding: "14px 15px",
                  borderRadius: "12px",
                  border: "1px solid var(--color-border)",
                  backgroundColor: "var(--bg-color-main)",
                  textDecoration: "none",
                  color: "inherit",
                  display: "flex",
                  flexDirection: "column",
                  gap: "4px",
                }}
              >
                <strong style={{ fontSize: "0.88rem", fontWeight: 800, color: "var(--color-text-main)", wordBreak: "keep-all" }}>
                  {item.icon} {item.title}
                </strong>
                <span style={{ fontSize: "0.77rem", color: "var(--color-text-sub)", lineHeight: 1.4, wordBreak: "keep-all" }}>
                  {item.desc}
                </span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
