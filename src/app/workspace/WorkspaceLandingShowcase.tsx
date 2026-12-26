"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import type { CoverThemeId } from "@/lib/businessOwnerDb";
import { COVER_THEMES, formatBNoDisplay } from "./workspaceShared";

interface WorkspaceLandingShowcaseProps {
  claimParam: string;
  loginHref: string;
}

const PR_BENEFITS = [
  {
    icon: "🔎",
    badge: "검색 유입 & 신뢰 PR",
    title: "거래처 실사·검색 시 공식 브랜드가 먼저 보입니다",
    desc: "영업 담당자와 투자사, 파트너사가 회사명이나 사업자번호를 검색할 때 공식 인증 배지와 사업 소개·홈페이지가 최상단에 노출됩니다.",
  },
  {
    icon: "🧑‍💼",
    badge: "인재 채용 브랜딩",
    title: "복지·조직문화·채용 공고를 수수료 없이 홍보하세요",
    desc: "구직자가 연봉과 업력을 확인하러 들어온 페이지에서 우리 회사만의 복지 태그와 적극 채용 배너, 채용 사이트 링크를 바로 안내합니다.",
  },
  {
    icon: "🔒",
    badge: "민감 지표 보호",
    title: "추정 급여·결산 재무·시가총액 비공개 제어",
    desc: "내부 정책이나 투자 라운드, 노무 상황에 따라 민감한 금액 지표를 원터치로 비공개 처리해 불필요한 오해를 막을 수 있습니다.",
  },
  {
    icon: "🛡️",
    badge: "연락처 오표기 차단",
    title: "예전 번호·잘못된 도메인 영구 덮어쓰기 보호",
    desc: "오래된 공공DB에 남아 있는 퇴사자 내선번호나 만료 도메인 대신, 공식 대표번호를 등록해 배치 동기화 시에도 안전하게 유지합니다.",
  },
];

const PLATFORM_FEATURES = [
  {
    icon: "🏛️",
    tag: "임원 사무실",
    title: "공식 기업 브랜드 스튜디오",
    desc: "5가지 이그제큐티브 커버 테마, 로고 리사이징, 공식 소개와 채용 배너를 내 회사 상세페이지에 실시간으로 반영합니다.",
    href: "/login?returnTo=%2Fworkspace",
    cta: "무료로 임원실 열기",
  },
  {
    icon: "📝",
    tag: "481종 무료 서식",
    title: "A4 인쇄 · PDF · 바로 편집 서식 센터",
    desc: "근로·용역·임대차 계약서부터 표준 견적서, 품의서, 내용증명까지 10개 카테고리 481종 서식을 로그인 없이도 바로 편집합니다.",
    href: "/form",
    cta: "무료 서식 둘러보기",
  },
  {
    icon: "✍️",
    tag: "비대면 전자계약",
    title: "카카오·링크 서명 & 영구 계약 보관함",
    desc: "상대방에게 서명 링크를 보내고, 체결이 끝난 PDF 계약서와 감사추적 정보를 내 계정 보안 보관함에서 언제든 열람합니다.",
    href: "/contracts",
    cta: "전자계약 보관함 열기",
  },
  {
    icon: "🔍",
    tag: "100건 일괄실사",
    title: "거래처 휴·폐업 대량 1초 검증",
    desc: "세금계산서 발행 전 거래처 사업자번호 목록을 붙여넣거나 엑셀로 올려 계속·휴업·폐업 상태를 한 번에 점검하세요.",
    href: "/bulk-check",
    cta: "대량조회 시작하기",
  },
  {
    icon: "⚖️",
    tag: "1:1 스펙 비교",
    title: "경쟁사·협력사 재무 · 급여 정밀 비교",
    desc: "두 기업을 나란히 놓고 업력, 국민연금 가입 인원, 추정 평균연봉, 매출·영업이익 추이를 한 화면에서 비교 분석합니다.",
    href: "/compare",
    cta: "기업 1:1 비교하기",
  },
  {
    icon: "📍",
    tag: "상권 & 확장앱",
    title: "전국 동네 상권 분석 & 크롬 확장앱",
    desc: "전국 읍·면·동 업종 밀집도와 신규 창업 추이를 살펴보고, 브라우저 확장 프로그램으로 어느 웹페이지에서나 기업을 즉시 조회합니다.",
    href: "/stats/market-area",
    cta: "상권 분석 보러가기",
  },
];

export default function WorkspaceLandingShowcase({
  claimParam,
  loginHref,
}: WorkspaceLandingShowcaseProps) {
  const [previewMode, setPreviewMode] = useState<"after" | "before">("after");
  const [previewTheme, setPreviewTheme] = useState<CoverThemeId>("executive-navy");
  const [previewPrivateMode, setPreviewPrivateMode] = useState(false);
  const [claimedCompanyName, setClaimedCompanyName] = useState<string>("");

  useEffect(() => {
    if (!claimParam || claimParam.length !== 10) {
      setClaimedCompanyName("");
      return;
    }
    const ctrl = new AbortController();
    fetch(`/api/search/suggest?q=${encodeURIComponent(claimParam)}`, { signal: ctrl.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        const hit = Array.isArray(json?.items)
          ? json.items.find((it: any) => String(it?.b_no || "") === claimParam)
          : null;
        if (hit?.b_nm) {
          setClaimedCompanyName(String(hit.b_nm));
        }
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [claimParam]);

  const selectedTheme =
    COVER_THEMES.find((t) => t.id === previewTheme) || COVER_THEMES[0];

  return (
    <div
      style={{
        backgroundColor: "var(--bg-color-main)",
        minHeight: "calc(100vh - 64px)",
        padding: "36px 0 88px 0",
      }}
    >
      <div className="workspace-container">
        {/* 1. 1440px Executive Landing Hero Split */}
        <section className="workspace-landing-hero">
          <div style={{ display: "flex", flexDirection: "column", gap: "18px", minWidth: 0 }}>
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                alignSelf: "flex-start",
                padding: "7px 14px",
                borderRadius: "999px",
                backgroundColor: "var(--color-primary-light)",
                border: "1px solid rgba(49, 130, 246, 0.25)",
                color: "var(--color-primary)",
                fontSize: "0.8rem",
                fontWeight: 800,
              }}
            >
              <span>🏛️</span>
              <span>EXECUTIVE WORKSPACE · 공식 기업 관리 센터</span>
            </div>

            <h1
              style={{
                margin: 0,
                fontSize: "clamp(1.85rem, 3.1vw, 2.75rem)",
                fontWeight: 850,
                lineHeight: 1.24,
                letterSpacing: "-0.03em",
                color: "var(--color-text-main)",
                wordBreak: "keep-all",
              }}
            >
              {claimParam ? (
                <>
                  {claimedCompanyName ? (
                    <>
                      {claimedCompanyName} ({formatBNoDisplay(claimParam)})
                    </>
                  ) : (
                    <>사업자번호 {formatBNoDisplay(claimParam)}</>
                  )}
                  <br />
                  <span className="exec-hero-title-accent">
                    우리 회사 공식 임원실을 열어보세요
                  </span>
                </>
              ) : (
                <>
                  거래처와 구직자가 가장 먼저 찾는
                  <br />
                  <span className="exec-hero-title-accent">
                    우리 회사 페이지, 직접 꾸미고 관리하세요
                  </span>
                </>
              )}
            </h1>

            <p
              style={{
                margin: 0,
                fontSize: "1.02rem",
                lineHeight: 1.65,
                color: "var(--color-text-sub)",
                wordBreak: "keep-all",
                maxWidth: "640px",
              }}
            >
              {claimParam
                ? "로그인 후 국세청 3중 진위 확인 또는 증빙 서류를 접수하면 공식 관리자 배지가 활성화되며, 브랜드 홍보 스튜디오와 급여·재무 비공개 컨트롤을 무료로 이용할 수 있습니다."
                : "국세청·금융위·국민연금 공공데이터가 모인 기업 상세페이지에 우리 회사 로고, 사업 소개, 채용 공고를 더해 신뢰도를 높이세요. 로그인하면 내 기업 전용 임원 사무실과 전자계약 서류함이 한곳에 열립니다."}
            </p>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
                gap: "8px",
                padding: "12px 14px",
                borderRadius: "12px",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--bg-color-card)",
                fontSize: "0.78rem",
                lineHeight: 1.5,
                color: "var(--color-text-sub)",
              }}
            >
              <div>
                <strong style={{ color: "var(--color-primary)" }}>이용 비용</strong>
                <div>공식 인증·프로필·비공개 설정 <strong>평생 무료</strong></div>
              </div>
              <div>
                <strong style={{ color: "var(--color-text-main)" }}>승인 소요시간</strong>
                <div>국세청 3중 대조 즉시 확인 · 서류 심사 <strong>영업일 1일 이내</strong></div>
              </div>
              <div>
                <strong style={{ color: "var(--color-text-main)" }}>증빙 서류 보안</strong>
                <div>사업자등록증 사본 암호화·외부 비공개 · 심사 완료/요청 시 파기</div>
              </div>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", paddingTop: "4px" }}>
              <Link
                href={loginHref}
                prefetch={false}
                className="btn-primary"
                style={{
                  padding: "14px 26px",
                  borderRadius: "12px",
                  backgroundColor: "var(--color-primary)",
                  color: "#ffffff",
                  fontWeight: 800,
                  fontSize: "0.96rem",
                  boxShadow: "0 8px 20px rgba(49, 130, 246, 0.25)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                }}
              >
                <span>로그인하고 임원실 입장하기</span>
                <span>➔</span>
              </Link>
              <Link
                href="/search"
                prefetch={false}
                style={{
                  padding: "14px 20px",
                  borderRadius: "12px",
                  border: "1px solid var(--color-border)",
                  backgroundColor: "var(--bg-color-card)",
                  color: "var(--color-text-main)",
                  fontWeight: 700,
                  fontSize: "0.94rem",
                }}
              >
                우리 회사 페이지 먼저 검색 ↗
              </Link>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", paddingTop: "4px" }}>
              {[
                "카카오·네이버·Google 1초 로그인",
                "기업 인증·브랜드 관리 평생 무료",
                "국세청 3중 진위 확인",
                "원천 공공데이터 무결성 준수",
              ].map((chip) => (
                <span
                  key={chip}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    padding: "5px 11px",
                    borderRadius: "999px",
                    backgroundColor: "var(--bg-color-card)",
                    border: "1px solid var(--color-border)",
                    color: "var(--color-text-sub)",
                    fontSize: "0.77rem",
                    fontWeight: 700,
                  }}
                >
                  <span
                    style={{
                      width: "6px",
                      height: "6px",
                      borderRadius: "50%",
                      backgroundColor: "var(--color-success)",
                    }}
                  />
                  {chip}
                </span>
              ))}
            </div>
          </div>

          {/* Right: Interactive Before / After + 5-Theme Live Preview */}
          <div
            className="card"
            style={{
              borderRadius: "24px",
              padding: "22px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
              boxShadow: "var(--shadow-md)",
              display: "flex",
              flexDirection: "column",
              gap: "14px",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "8px",
              }}
            >
              <span
                style={{
                  fontSize: "0.74rem",
                  fontWeight: 800,
                  padding: "4px 10px",
                  borderRadius: "999px",
                  backgroundColor: "var(--color-warning-bg)",
                  color: "var(--color-warning-text)",
                  border: "1px solid var(--color-warning-border)",
                }}
              >
                예시 미리보기 · 로그인 후 실제 기업 적용
              </span>

              <div
                style={{
                  display: "inline-flex",
                  padding: "3px",
                  borderRadius: "10px",
                  backgroundColor: "var(--bg-color-main)",
                  border: "1px solid var(--color-border)",
                  gap: "3px",
                }}
              >
                <button
                  type="button"
                  onClick={() => setPreviewMode("before")}
                  style={{
                    padding: "5px 10px",
                    borderRadius: "7px",
                    border: "none",
                    backgroundColor:
                      previewMode === "before"
                        ? "var(--bg-color-card)"
                        : "transparent",
                    color:
                      previewMode === "before"
                        ? "var(--color-text-main)"
                        : "var(--color-text-desc)",
                    fontSize: "0.76rem",
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >
                  적용 전 (기본)
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode("after")}
                  style={{
                    padding: "5px 10px",
                    borderRadius: "7px",
                    border: "none",
                    backgroundColor:
                      previewMode === "after" ? "var(--color-primary)" : "transparent",
                    color:
                      previewMode === "after" ? "#ffffff" : "var(--color-text-desc)",
                    fontSize: "0.76rem",
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >
                  공식 인증 적용 후 ✨
                </button>
              </div>
            </div>

            {previewMode === "before" ? (
              <div
                style={{
                  borderRadius: "16px",
                  padding: "20px",
                  border: "1px dashed var(--color-border)",
                  backgroundColor: "var(--bg-color-main)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "12px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <div
                    style={{
                      width: "48px",
                      height: "48px",
                      borderRadius: "12px",
                      backgroundColor: "var(--bg-color-card)",
                      border: "1px solid var(--color-border)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "var(--color-text-desc)",
                      fontWeight: 800,
                    }}
                  >
                    미
                  </div>
                  <div>
                    <div style={{ fontSize: "0.74rem", color: "var(--color-text-desc)" }}>
                      기본 공공데이터 표준 화면
                    </div>
                    <strong style={{ fontSize: "1.08rem", color: "var(--color-text-main)" }}>
                      (주)미래비즈솔루션 <span style={{ whiteSpace: "nowrap" }}>(예시)</span>
                    </strong>
                  </div>
                </div>
                <div
                  style={{
                    fontSize: "0.82rem",
                    color: "var(--color-text-sub)",
                    lineHeight: 1.55,
                  }}
                >
                  대표 로고, 한 줄 슬로건, 복지 태그, 채용 공고 배너가 등록되지 않아 기본 사업자 상태와 재무 표만 노출됩니다.
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: "8px",
                    fontSize: "0.78rem",
                  }}
                >
                  <div
                    style={{
                      padding: "10px",
                      borderRadius: "10px",
                      backgroundColor: "var(--bg-color-card)",
                      border: "1px solid var(--color-border)",
                    }}
                  >
                    <div style={{ color: "var(--color-text-desc)" }}>추정 평균연봉</div>
                    <strong>공개 노출 중</strong>
                  </div>
                  <div
                    style={{
                      padding: "10px",
                      borderRadius: "10px",
                      backgroundColor: "var(--bg-color-card)",
                      border: "1px solid var(--color-border)",
                    }}
                  >
                    <div style={{ color: "var(--color-text-desc)" }}>브랜드 홍보 배너</div>
                    <strong>미등록</strong>
                  </div>
                </div>
              </div>
            ) : (
              <div
                style={{
                  borderRadius: "16px",
                  overflow: "hidden",
                  border: "1px solid var(--color-border)",
                  backgroundColor: "var(--bg-color-main)",
                }}
              >
                <div
                  style={{
                    padding: "20px",
                    background: selectedTheme.gradient,
                    color: "#ffffff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "12px",
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                    <div
                      style={{
                        width: "52px",
                        height: "52px",
                        borderRadius: "14px",
                        backgroundColor: "rgba(255,255,255,0.95)",
                        color: "#0f172a",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontWeight: 900,
                        fontSize: "1.2rem",
                      }}
                    >
                      M
                    </div>
                    <div>
                      <div style={{ fontSize: "0.72rem", opacity: 0.9, fontWeight: 700 }}>
                        ✓ 공식 관리자 인증 기업
                      </div>
                      <div style={{ fontSize: "1.1rem", fontWeight: 850 }}>
                        (주)미래비즈솔루션 <span style={{ whiteSpace: "nowrap" }}>(예시)</span>
                      </div>
                      <div style={{ fontSize: "0.79rem", opacity: 0.88 }}>
                        데이터와 신뢰로 연결하는 B2B 클라우드 파트너
                      </div>
                    </div>
                  </div>
                </div>

                <div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: "10px" }}>
                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                    {["#주4.5일제", "#유연근무제", "#성과급", "#복지포인트"].map((tag) => (
                      <span
                        key={tag}
                        style={{
                          padding: "3px 9px",
                          borderRadius: "999px",
                          backgroundColor: "var(--color-primary-light)",
                          color: "var(--color-primary)",
                          fontSize: "0.74rem",
                          fontWeight: 800,
                        }}
                      >
                        {tag}
                      </span>
                    ))}
                  </div>

                  <div
                    style={{
                      padding: "9px 12px",
                      borderRadius: "10px",
                      backgroundColor: "var(--color-success-bg)",
                      border: "1px solid var(--color-success-border)",
                      color: "var(--color-success-text)",
                      fontSize: "0.78rem",
                      fontWeight: 800,
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "8px",
                    }}
                  >
                    <span>🔥 적극 채용 중 · 백엔드 · 사업개발 포지션</span>
                    <span style={{ whiteSpace: "nowrap", flexShrink: 0 }}>공고 보기 ↗</span>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "8px",
                      padding: "9px 12px",
                      borderRadius: "10px",
                      backgroundColor: "var(--bg-color-card)",
                      border: "1px solid var(--color-border)",
                      fontSize: "0.77rem",
                    }}
                  >
                    <span style={{ color: "var(--color-text-sub)", fontWeight: 700 }}>
                      {previewPrivateMode
                        ? "🔒 급여 · 결산 재무 · 시가총액 비공개 보호 중"
                        : "👁️ 급여 · 재무 지표 공개 중 (언제든 비공개 전환 가능)"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPreviewPrivateMode((prev) => !prev)}
                      style={{
                        padding: "4px 9px",
                        borderRadius: "7px",
                        border: "1px solid var(--color-border)",
                        backgroundColor: "var(--bg-color-main)",
                        color: "var(--color-primary)",
                        fontSize: "0.72rem",
                        fontWeight: 800,
                        cursor: "pointer",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {previewPrivateMode ? "공개 보기" : "비공개 체험"}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Theme Swatches */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "8px",
                paddingTop: "4px",
              }}
            >
              <span style={{ fontSize: "0.76rem", fontWeight: 700, color: "var(--color-text-desc)" }}>
                커버 테마 5종 미리보기: {selectedTheme.label}
              </span>
              <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                {COVER_THEMES.map((theme) => {
                  const active = theme.id === previewTheme;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      title={theme.label}
                      aria-label={`${theme.label} 테마 미리보기`}
                      onClick={() => {
                        setPreviewMode("after");
                        setPreviewTheme(theme.id);
                      }}
                      style={{
                        width: "24px",
                        height: "24px",
                        borderRadius: "999px",
                        background: theme.gradient,
                        border: active
                          ? "2.5px solid var(--color-primary)"
                          : "2px solid var(--bg-color-card)",
                        boxShadow: active ? "0 0 0 2px rgba(49,130,246,0.35)" : "none",
                        cursor: "pointer",
                      }}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* 2. 홍보 · 브랜드 효과 4대 강점 */}
        <section style={{ marginBottom: "44px" }}>
          <div style={{ marginBottom: "18px" }}>
            <div
              style={{
                fontSize: "0.76rem",
                fontWeight: 800,
                color: "var(--color-primary)",
                letterSpacing: "0.04em",
                marginBottom: "4px",
              }}
            >
              WHY MAUMDATA WORKSPACE
            </div>
            <h2
              style={{
                margin: 0,
                fontSize: "1.45rem",
                fontWeight: 850,
                color: "var(--color-text-main)",
                wordBreak: "keep-all",
              }}
            >
              공식 기업 등록만으로 얻는 4가지 홍보·보호 효과
            </h2>
          </div>

          <div className="workspace-benefit-grid">
            {PR_BENEFITS.map((item) => (
              <div
                key={item.badge}
                className="card exec-office-card-hover"
                style={{
                  padding: "22px",
                  borderRadius: "20px",
                  border: "1px solid var(--color-border)",
                  backgroundColor: "var(--bg-color-card)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "10px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: "1.6rem" }}>{item.icon}</span>
                  <span
                    style={{
                      fontSize: "0.72rem",
                      fontWeight: 800,
                      padding: "3px 9px",
                      borderRadius: "999px",
                      backgroundColor: "var(--color-primary-light)",
                      color: "var(--color-primary)",
                    }}
                  >
                    {item.badge}
                  </span>
                </div>
                <h3
                  style={{
                    margin: 0,
                    fontSize: "1.02rem",
                    fontWeight: 850,
                    color: "var(--color-text-main)",
                    lineHeight: 1.4,
                    wordBreak: "keep-all",
                  }}
                >
                  {item.title}
                </h3>
                <p
                  style={{
                    margin: 0,
                    fontSize: "0.84rem",
                    color: "var(--color-text-sub)",
                    lineHeight: 1.6,
                    wordBreak: "keep-all",
                  }}
                >
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* 3. 마음데이타 6대 실무 기능 안내 */}
        <section style={{ marginBottom: "44px" }}>
          <div style={{ marginBottom: "18px" }}>
            <div
              style={{
                fontSize: "0.76rem",
                fontWeight: 800,
                color: "var(--color-primary)",
                letterSpacing: "0.04em",
                marginBottom: "4px",
              }}
            >
              ALL-IN-ONE B2B PLATFORM
            </div>
            <h2
              style={{
                margin: 0,
                fontSize: "1.45rem",
                fontWeight: 850,
                color: "var(--color-text-main)",
                wordBreak: "keep-all",
              }}
            >
              경영지원 · 거래처 실사 · 전자계약까지 한곳에서
            </h2>
          </div>

          <div className="workspace-feature-grid">
            {PLATFORM_FEATURES.map((feat) => (
              <Link
                key={feat.title}
                href={feat.href}
                prefetch={false}
                className="card exec-office-card-hover"
                style={{
                  padding: "22px",
                  borderRadius: "20px",
                  border: "1px solid var(--color-border)",
                  backgroundColor: "var(--bg-color-card)",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: "14px",
                  textDecoration: "none",
                  color: "inherit",
                }}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: "1.55rem" }}>{feat.icon}</span>
                    <span
                      style={{
                        fontSize: "0.72rem",
                        fontWeight: 800,
                        padding: "3px 9px",
                        borderRadius: "999px",
                        backgroundColor: "var(--bg-color-main)",
                        border: "1px solid var(--color-border)",
                        color: "var(--color-text-sub)",
                      }}
                    >
                      {feat.tag}
                    </span>
                  </div>
                  <h3
                    style={{
                      margin: 0,
                      fontSize: "1.04rem",
                      fontWeight: 850,
                      color: "var(--color-text-main)",
                      wordBreak: "keep-all",
                    }}
                  >
                    {feat.title}
                  </h3>
                  <p
                    style={{
                      margin: 0,
                      fontSize: "0.84rem",
                      color: "var(--color-text-sub)",
                      lineHeight: 1.58,
                      wordBreak: "keep-all",
                    }}
                  >
                    {feat.desc}
                  </p>
                </div>

                <div
                  style={{
                    fontSize: "0.82rem",
                    fontWeight: 800,
                    color: "var(--color-primary)",
                    paddingTop: "10px",
                    borderTop: "1px solid var(--color-border)",
                  }}
                >
                  {feat.cta} ➔
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* 4. 3단계 개설 절차 */}
        <section style={{ marginBottom: "40px" }}>
          <div className="workspace-step-grid">
            {[
              {
                step: "STEP 01",
                title: "소셜 계정으로 1초 로그인",
                desc: "별도 비밀번호를 만들지 않고 카카오 · 네이버 · Google 공식 OAuth로 안전하게 입장합니다.",
              },
              {
                step: "STEP 02",
                title: "사업자번호 조회 · 3중 진위 확인",
                desc: "대표자명·개업일 자동 대조 또는 사업자등록증 사본(자동 경량화 보관)으로 관리 권한을 신청합니다.",
              },
              {
                step: "STEP 03",
                title: "임원 사무실에서 브랜드 · 비공개 제어",
                desc: "승인 즉시 우리 회사 로고, 소개, 채용 공고, 급여·재무 비공개 설정을 직접 관리합니다.",
              },
            ].map((s) => (
              <div
                key={s.step}
                className="card"
                style={{
                  padding: "20px 22px",
                  borderRadius: "18px",
                  border: "1px solid var(--color-border)",
                  backgroundColor: "var(--bg-color-card)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                }}
              >
                <span
                  style={{
                    fontSize: "0.73rem",
                    fontWeight: 900,
                    color: "var(--color-primary)",
                  }}
                >
                  {s.step}
                </span>
                <h3 style={{ margin: 0, fontSize: "1rem", fontWeight: 850, color: "var(--color-text-main)" }}>
                  {s.title}
                </h3>
                <p style={{ margin: 0, fontSize: "0.83rem", color: "var(--color-text-sub)", lineHeight: 1.55 }}>
                  {s.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* 5. 하단 Corner Office 초대 배너 */}
        <section className="exec-spotlight-card" style={{ marginBottom: 0 }}>
          <div className="exec-spotlight-copy">
            <div className="exec-spotlight-eyebrow">
              <span>🏛️</span>
              <span>EXECUTIVE CORNER OFFICE</span>
            </div>
            <h2 className="exec-spotlight-title">
              로그인하면 우리 회사 임원 사무실과 전자계약 보관함이 바로 열립니다
            </h2>
            <p className="exec-spotlight-desc">
              기업 관리자 권한 인증부터 브랜드 프로필 관리, 급여·재무 비공개, 계약서 보관까지 모두 무료로 시작하세요.
            </p>
          </div>
          <div className="exec-spotlight-actions">
            <Link href={loginHref} prefetch={false} className="exec-spotlight-btn-primary">
              로그인하고 무료 임원실 열기 ➔
            </Link>
            <Link href="/" prefetch={false} className="exec-spotlight-btn-secondary">
              홈으로 돌아가기
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
