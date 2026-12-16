"use client";

import React from "react";
import type { BusinessCustomProfile, CoverThemeId } from "@/lib/businessOwnerDb";

interface OfficialCompanyBannerProps {
  profile: BusinessCustomProfile;
  companyName: string;
}

interface CoverThemeStyle {
  gradient: string;
  accentColor: string;
  pillBg: string;
  pillBorder: string;
  pillText: string;
  shieldStroke: string;
  hiringBg: string;
  hiringBorder: string;
  hiringBadgeBg: string;
  hiringBadgeText: string;
  hiringBtnBg: string;
  hiringBtnText: string;
}

const COVER_THEMES: Record<CoverThemeId, CoverThemeStyle> = {
  "executive-navy": {
    gradient: "linear-gradient(135deg, #0b162c 0%, #152b52 55%, #1d3d74 100%)",
    accentColor: "#60a5fa",
    pillBg: "rgba(59, 130, 246, 0.22)",
    pillBorder: "rgba(96, 165, 250, 0.45)",
    pillText: "#dbeafe",
    shieldStroke: "#60a5fa",
    hiringBg: "rgba(49, 130, 246, 0.07)",
    hiringBorder: "rgba(49, 130, 246, 0.24)",
    hiringBadgeBg: "var(--color-info-bg)",
    hiringBadgeText: "var(--color-info-text)",
    hiringBtnBg: "#1d4ed8",
    hiringBtnText: "#ffffff",
  },
  "slate-platinum": {
    gradient: "linear-gradient(135deg, #161b26 0%, #273244 55%, #37455c 100%)",
    accentColor: "#cbd5e1",
    pillBg: "rgba(148, 163, 184, 0.22)",
    pillBorder: "rgba(203, 213, 225, 0.42)",
    pillText: "#f1f5f9",
    shieldStroke: "#e2e8f0",
    hiringBg: "rgba(100, 116, 139, 0.08)",
    hiringBorder: "rgba(100, 116, 139, 0.28)",
    hiringBadgeBg: "var(--bg-color-main)",
    hiringBadgeText: "var(--color-text-main)",
    hiringBtnBg: "#334155",
    hiringBtnText: "#ffffff",
  },
  "emerald-growth": {
    gradient: "linear-gradient(135deg, #07201a 0%, #0d3b2e 55%, #115542 100%)",
    accentColor: "#34d399",
    pillBg: "rgba(16, 185, 129, 0.22)",
    pillBorder: "rgba(52, 211, 153, 0.45)",
    pillText: "#d1fae5",
    shieldStroke: "#34d399",
    hiringBg: "rgba(16, 185, 129, 0.08)",
    hiringBorder: "rgba(16, 185, 129, 0.28)",
    hiringBadgeBg: "var(--color-success-bg)",
    hiringBadgeText: "var(--color-success-text)",
    hiringBtnBg: "#047857",
    hiringBtnText: "#ffffff",
  },
  "royal-indigo": {
    gradient: "linear-gradient(135deg, #131130 0%, #231e54 55%, #332c7a 100%)",
    accentColor: "#a5b4fc",
    pillBg: "rgba(129, 140, 248, 0.22)",
    pillBorder: "rgba(165, 180, 252, 0.45)",
    pillText: "#e0e7ff",
    shieldStroke: "#a5b4fc",
    hiringBg: "rgba(99, 102, 241, 0.08)",
    hiringBorder: "rgba(99, 102, 241, 0.26)",
    hiringBadgeBg: "var(--color-accent-bg)",
    hiringBadgeText: "var(--color-accent-text)",
    hiringBtnBg: "#4338ca",
    hiringBtnText: "#ffffff",
  },
  "warm-obsidian": {
    gradient: "linear-gradient(135deg, #181412 0%, #2b221c 55%, #3e3026 100%)",
    accentColor: "#fbbf24",
    pillBg: "rgba(245, 158, 11, 0.22)",
    pillBorder: "rgba(251, 191, 36, 0.45)",
    pillText: "#fef3c7",
    shieldStroke: "#fbbf24",
    hiringBg: "rgba(245, 158, 11, 0.08)",
    hiringBorder: "rgba(245, 158, 11, 0.28)",
    hiringBadgeBg: "var(--color-warning-bg)",
    hiringBadgeText: "var(--color-warning-text)",
    hiringBtnBg: "#b45309",
    hiringBtnText: "#ffffff",
  },
};

function getSafeExternalHttpUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || /^(?:javascript|data|vbscript):/i.test(trimmed)) return null;
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (!parsed.hostname || !parsed.hostname.includes(".")) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export default function OfficialCompanyBanner({
  profile,
  companyName,
}: OfficialCompanyBannerProps) {
  if (!profile?.isOfficialVerified) return null;

  const theme = COVER_THEMES[profile.coverTheme] || COVER_THEMES["executive-navy"];
  const hasSafeLogo = Boolean(
    profile.logoDataUrl && profile.logoDataUrl.startsWith("data:image/")
  );
  const cultureTags = Array.isArray(profile.cultureTags)
    ? profile.cultureTags.map((t) => String(t).trim()).filter(Boolean).slice(0, 8)
    : [];
  const isHiringActive = profile.hiringStatus === "HIRING" || profile.hiringStatus === "ALWAYS";
  const safeHiringUrl = getSafeExternalHttpUrl(profile.hiringUrl);
  const hasBodyContent = Boolean(
    profile.customIntro || cultureTags.length > 0 || isHiringActive
  );

  return (
    <section
      aria-label={`${companyName} 기업 공식 인증 브랜드 프로필`}
      style={{
        borderRadius: "var(--radius-md)",
        overflow: "hidden",
        border: "1px solid var(--color-border)",
        backgroundColor: "var(--bg-color-card)",
        boxShadow: "var(--shadow-sm)",
      }}
    >
      <style>{`
        @keyframes mdShieldCheckDraw {
          0% { stroke-dashoffset: 24; opacity: 0.5; }
          100% { stroke-dashoffset: 0; opacity: 1; }
        }
        @keyframes mdShieldPulse {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.04); }
        }
        .md-official-shield-svg {
          animation: mdShieldPulse 3.6s ease-in-out infinite;
        }
        .md-official-shield-check {
          stroke-dasharray: 24;
          stroke-dashoffset: 0;
          animation: mdShieldCheckDraw 0.9s ease-out 1;
        }
        @media (prefers-reduced-motion: reduce) {
          .md-official-shield-svg,
          .md-official-shield-check {
            animation: none;
          }
        }
      `}</style>

      {/* 상단 다크/이그제큐티브 그라데이션 배너 */}
      <div
        style={{
          background: theme.gradient,
          padding: "24px 28px",
          color: "#f8fafc",
          position: "relative",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "16px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "16px", minWidth: 0, flex: "1 1 280px" }}>
            {hasSafeLogo ? (
              <div
                style={{
                  width: "64px",
                  height: "64px",
                  borderRadius: "14px",
                  backgroundColor: "#ffffff",
                  border: "1px solid rgba(255, 255, 255, 0.28)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "6px",
                  flexShrink: 0,
                  boxShadow: "0 6px 18px rgba(0, 0, 0, 0.22)",
                }}
              >
                <img
                  src={profile.logoDataUrl!}
                  alt={`${companyName} 공식 로고`}
                  width={64}
                  height={64}
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "contain",
                    borderRadius: "8px",
                  }}
                />
              </div>
            ) : (
              <div
                aria-hidden="true"
                style={{
                  width: "52px",
                  height: "52px",
                  borderRadius: "14px",
                  backgroundColor: theme.pillBg,
                  border: `1px solid ${theme.pillBorder}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <svg
                  className="md-official-shield-svg"
                  width="28"
                  height="28"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    d="M12 2.5L4.5 5.8V11.6C4.5 16.4 7.7 20.8 12 22C16.3 20.8 19.5 16.4 19.5 11.6V5.8L12 2.5Z"
                    stroke={theme.shieldStroke}
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                  <path
                    className="md-official-shield-check"
                    d="M8.8 12.2L11.1 14.5L15.6 9.8"
                    stroke="#ffffff"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            )}

            <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: "6px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                    padding: "4px 10px",
                    borderRadius: "999px",
                    backgroundColor: theme.pillBg,
                    border: `1px solid ${theme.pillBorder}`,
                    color: theme.pillText,
                    fontSize: "0.75rem",
                    fontWeight: 800,
                    letterSpacing: "0.01em",
                  }}
                >
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M12 2.5L4.5 5.8V11.6C4.5 16.4 7.7 20.8 12 22C16.3 20.8 19.5 16.4 19.5 11.6V5.8L12 2.5Z"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M8.8 12.2L11.1 14.5L15.6 9.8"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  ✓ 기업 공식 인증
                </span>
                <span
                  style={{
                    fontSize: "0.76rem",
                    fontWeight: 600,
                    color: "rgba(241, 245, 249, 0.78)",
                  }}
                >
                  기업 관리자 직접 검증 · 공식 브랜드 프로필
                </span>
              </div>

              <div
                style={{
                  fontSize: "1.22rem",
                  fontWeight: 800,
                  color: "#ffffff",
                  letterSpacing: "-0.02em",
                  lineHeight: 1.3,
                  wordBreak: "keep-all",
                }}
              >
                {companyName}
              </div>

              {profile.tagline && (
                <p
                  style={{
                    margin: 0,
                    fontSize: "0.94rem",
                    fontWeight: 600,
                    color: "rgba(248, 250, 252, 0.9)",
                    lineHeight: 1.45,
                    wordBreak: "keep-all",
                  }}
                >
                  {profile.tagline}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 하단 본문 카드 영역 (라이트/다크 모드 가독성 토큰 준수) */}
      {hasBodyContent && (
        <div
          style={{
            padding: "22px 28px 24px 28px",
            backgroundColor: "var(--bg-color-card)",
            color: "var(--color-text-main)",
            display: "flex",
            flexDirection: "column",
            gap: "16px",
          }}
        >
          {profile.customIntro && (
            <p
              style={{
                margin: 0,
                fontSize: "0.95rem",
                lineHeight: 1.72,
                color: "var(--color-text-main)",
                whiteSpace: "pre-line",
                wordBreak: "keep-all",
              }}
            >
              {profile.customIntro}
            </p>
          )}

          {cultureTags.length > 0 && (
            <div
              aria-label="기업 핵심 키워드 및 조직 문화"
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "8px",
              }}
            >
              {cultureTags.map((tag) => (
                <span
                  key={tag}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    padding: "5px 12px",
                    borderRadius: "999px",
                    fontSize: "0.78rem",
                    fontWeight: 700,
                    backgroundColor: "var(--bg-color-main)",
                    border: "1px solid var(--color-border)",
                    color: "var(--color-text-sub)",
                  }}
                >
                  #{tag.replace(/^#+/, "")}
                </span>
              ))}
            </div>
          )}

          {isHiringActive && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "12px",
                padding: "14px 18px",
                borderRadius: "14px",
                backgroundColor: theme.hiringBg,
                border: `1px solid ${theme.hiringBorder}`,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", minWidth: 0, flex: "1 1 240px" }}>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                    padding: "4px 10px",
                    borderRadius: "999px",
                    fontSize: "0.74rem",
                    fontWeight: 800,
                    backgroundColor: theme.hiringBadgeBg,
                    color: theme.hiringBadgeText,
                    whiteSpace: "nowrap",
                  }}
                >
                  {profile.hiringStatus === "HIRING" ? "채용 진행 중" : "상시 인재 채용"}
                </span>
                <span
                  style={{
                    fontSize: "0.9rem",
                    fontWeight: 700,
                    color: "var(--color-text-main)",
                    wordBreak: "keep-all",
                    lineHeight: 1.45,
                  }}
                >
                  {profile.hiringHeadline || `${companyName}에서 함께 성장할 인재를 찾고 있습니다.`}
                </span>
              </div>

              {safeHiringUrl && (
                <button
                  type="button"
                  onClick={() => {
                    if (/^https?:\/\//i.test(safeHiringUrl)) {
                      window.open(safeHiringUrl, "_blank", "noopener,noreferrer");
                    }
                  }}
                  aria-label={`${companyName} 공식 채용 페이지 새 창에서 열기`}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    padding: "9px 16px",
                    borderRadius: "10px",
                    border: "none",
                    backgroundColor: theme.hiringBtnBg,
                    color: theme.hiringBtnText,
                    fontSize: "0.82rem",
                    fontWeight: 800,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                  }}
                >
                  <span>채용 페이지 바로가기</span>
                  <span aria-hidden="true">↗</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
