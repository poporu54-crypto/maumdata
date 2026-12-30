"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import type { ContractUser } from "@/lib/contractStorage";
import type { OwnedBusinessSummary } from "@/lib/businessOwnerDb";

type OfficeAmbiance = "morning" | "sunset" | "night";

interface ExecutiveOfficeBannerProps {
  currentUser: ContractUser;
  primaryBiz: OwnedBusinessSummary | null;
  ownedCount: number;
  isAdmin: boolean;
  onLogout: () => void;
}

const AMBIANCE_OPTIONS: Array<{
  id: OfficeAmbiance;
  label: string;
}> = [
  { id: "morning", label: "☀️ 테헤란로 오전" },
  { id: "sunset", label: "🌇 여의도 골든아워" },
  { id: "night", label: "🌃 강남 야경" },
];

const DESK_STATUSES = [
  "🟢 집무 중",
  "☕ 커피 브레이크",
  "📊 경영회의 중",
  "🚗 외근·미팅 중",
];

const ESPRESSO_QUOTES = [
  "에스프레소 한 잔 충전 완료! 오늘도 거래처 실사 1건부터 가볍게 시작해 볼까요?",
  "대표님 책상 위 결재 서류가 깔끔하게 정리되었습니다. 브랜드 프로필도 한 번 점검해 보세요.",
  "카페인 100% 충전! 우리 회사 소개 문구를 다듬어 검색 유입 신뢰도를 높여보세요.",
  "잠깐 창밖 야경 한 번 보고, 급여·재무 공개 범위가 의도대로 설정됐는지 확인해 보세요.",
];

const AMBIANCE_KEY = "maumdata_office_ambiance_v1";
const STATUS_KEY = "maumdata_office_status_v1";

function getProviderBadge(provider: ContractUser["provider"]): string {
  if (provider === "naver") return "네이버 인증";
  if (provider === "kakao") return "카카오 인증";
  if (provider === "google") return "Google 인증";
  return "계정 인증";
}

function getKstTimeGreeting(): string {
  const hour = Number(
    new Intl.DateTimeFormat("ko-KR", {
      timeZone: "Asia/Seoul",
      hour: "2-digit",
      hour12: false,
    }).format(new Date())
  );
  if (hour >= 5 && hour < 12) return "좋은 오전입니다";
  if (hour >= 12 && hour < 18) return "오후 업무도 힘내세요";
  if (hour >= 18 && hour < 22) return "오늘 하루도 수고하셨습니다";
  return "늦은 시간까지 수고 많으십니다";
}

export default function ExecutiveOfficeBanner({
  currentUser,
  primaryBiz,
  ownedCount,
  isAdmin,
  onLogout,
}: ExecutiveOfficeBannerProps) {
  const [ambiance, setAmbiance] = useState<OfficeAmbiance>("morning");
  const [deskStatus, setDeskStatus] = useState<string>(DESK_STATUSES[0]);
  const [greeting, setGreeting] = useState<string>("임원 사무실에 오신 것을 환영합니다");
  const [espressoQuoteIdx, setEspressoQuoteIdx] = useState<number | null>(null);
  const [steamBurst, setSteamBurst] = useState(false);

  useEffect(() => {
    setGreeting(getKstTimeGreeting());
    try {
      const savedAmb = localStorage.getItem(AMBIANCE_KEY) as OfficeAmbiance | null;
      if (savedAmb === "morning" || savedAmb === "sunset" || savedAmb === "night") {
        setAmbiance(savedAmb);
      }
      const savedStatus = localStorage.getItem(STATUS_KEY);
      if (savedStatus && DESK_STATUSES.includes(savedStatus)) {
        setDeskStatus(savedStatus);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleAmbianceChange = (next: OfficeAmbiance) => {
    setAmbiance(next);
    try {
      localStorage.setItem(AMBIANCE_KEY, next);
    } catch {
      // ignore
    }
  };

  const handleStatusChange = (next: string) => {
    setDeskStatus(next);
    try {
      localStorage.setItem(STATUS_KEY, next);
    } catch {
      // ignore
    }
  };

  const handleEspressoClick = () => {
    setSteamBurst(true);
    setEspressoQuoteIdx((prev) =>
      prev === null ? 0 : (prev + 1) % ESPRESSO_QUOTES.length
    );
    window.setTimeout(() => setSteamBurst(false), 1800);
  };

  return (
    <section className="exec-office-banner" data-ambiance={ambiance}>
      {/* Animated Architectural Skyline Window SVG Backdrop */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1200 280"
        preserveAspectRatio="none"
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          pointerEvents: "none",
          opacity: ambiance === "night" ? 0.55 : 0.34,
        }}
      >
        <defs>
          <linearGradient id="skylineGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(255,255,255,0.22)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0.03)" />
          </linearGradient>
        </defs>

        {/* Window mullions */}
        <line x1="300" y1="0" x2="300" y2="280" stroke="rgba(255,255,255,0.12)" strokeWidth="2" />
        <line x1="600" y1="0" x2="600" y2="280" stroke="rgba(255,255,255,0.12)" strokeWidth="2" />
        <line x1="900" y1="0" x2="900" y2="280" stroke="rgba(255,255,255,0.12)" strokeWidth="2" />

        {/* Sun / Moon / Drifting Clouds */}
        {ambiance === "night" ? (
          <g>
            <circle cx="990" cy="64" r="24" fill="rgba(254, 240, 138, 0.85)" />
            <circle cx="150" cy="52" r="2" fill="#ffffff" className="office-svg-twinkle" />
            <circle cx="420" cy="38" r="2.2" fill="#ffffff" className="office-svg-twinkle" />
            <circle cx="770" cy="48" r="1.8" fill="#ffffff" className="office-svg-twinkle" />
          </g>
        ) : (
          <g className="office-svg-cloud">
            <circle
              cx="980"
              cy="66"
              r={ambiance === "sunset" ? "34" : "28"}
              fill={
                ambiance === "sunset"
                  ? "rgba(253, 186, 116, 0.55)"
                  : "rgba(255, 255, 255, 0.4)"
              }
            />
            <ellipse cx="220" cy="64" rx="56" ry="16" fill="rgba(255,255,255,0.16)" />
            <ellipse cx="720" cy="52" rx="70" ry="18" fill="rgba(255,255,255,0.14)" />
          </g>
        )}

        {/* City skyline silhouette */}
        <path
          d="M0 280 L0 190 L55 190 L55 150 L125 150 L125 205 L180 205 L180 120 L250 120 L250 178 L315 178 L315 104 L390 104 L390 185 L455 185 L455 142 L530 142 L530 198 L610 198 L610 88 L685 88 L685 170 L755 170 L755 132 L840 132 L840 192 L925 192 L925 110 L1005 110 L1005 175 L1085 175 L1085 145 L1150 145 L1150 195 L1200 195 L1200 280 Z"
          fill="url(#skylineGrad)"
        />

        {/* Twinkling skyscraper office windows */}
        <rect x="200" y="140" width="8" height="10" fill="rgba(253,224,71,0.75)" className="office-svg-twinkle" />
        <rect x="336" y="128" width="8" height="10" fill="rgba(253,224,71,0.75)" className="office-svg-twinkle" />
        <rect x="635" y="114" width="9" height="11" fill="rgba(253,224,71,0.8)" className="office-svg-twinkle" />
        <rect x="655" y="138" width="9" height="11" fill="rgba(253,224,71,0.65)" className="office-svg-twinkle" />
        <rect x="948" y="136" width="8" height="10" fill="rgba(253,224,71,0.75)" className="office-svg-twinkle" />
        <rect x="970" y="156" width="8" height="10" fill="rgba(253,224,71,0.65)" className="office-svg-twinkle" />
      </svg>

      <div className="exec-office-banner-grid">
        {/* Left: Executive Doorplate & Desk Status */}
        <div style={{ display: "flex", flexDirection: "column", gap: "12px", minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "4px 11px",
                borderRadius: "999px",
                backgroundColor: "rgba(251, 191, 36, 0.16)",
                border: "1px solid rgba(251, 191, 36, 0.42)",
                color: "#fde68a",
                fontSize: "0.73rem",
                fontWeight: 800,
                letterSpacing: "0.04em",
              }}
            >
              <span>🏛️</span>
              <span>EXECUTIVE SUITE · 임원 사무실</span>
            </span>

            <span
              style={{
                padding: "4px 10px",
                borderRadius: "999px",
                backgroundColor: "rgba(255, 255, 255, 0.14)",
                color: "#e2e8f0",
                fontSize: "0.73rem",
                fontWeight: 700,
              }}
            >
              {getProviderBadge(currentUser.provider)}
            </span>

            <span
              style={{
                padding: "4px 10px",
                borderRadius: "999px",
                backgroundColor: "rgba(59, 130, 246, 0.25)",
                border: "1px solid rgba(147, 197, 253, 0.35)",
                color: "#dbeafe",
                fontSize: "0.73rem",
                fontWeight: 800,
              }}
            >
              보유 기업 {ownedCount}곳
            </span>
          </div>

          <div>
            <div style={{ fontSize: "0.86rem", color: "#cbd5e1", fontWeight: 600, marginBottom: "4px" }}>
              {greeting},
            </div>
            <h1
              style={{
                margin: 0,
                fontSize: "clamp(1.45rem, 2.3vw, 1.9rem)",
                fontWeight: 850,
                color: "#ffffff",
                lineHeight: 1.25,
                wordBreak: "keep-all",
              }}
            >
              {currentUser.name}
              {primaryBiz ? (
                <span style={{ fontWeight: 600, fontSize: "0.72em", color: "#cbd5e1" }}>
                  {" "}
                  · {primaryBiz.companyName} ({primaryBiz.role})
                </span>
              ) : (
                <span style={{ fontWeight: 600, fontSize: "0.72em", color: "#cbd5e1" }}>
                  {" "}
                  임원실 ({currentUser.email})
                </span>
              )}
            </h1>
            {primaryBiz && (
              <div style={{ marginTop: "4px", fontSize: "0.82rem", color: "#cbd5e1" }}>
                연결 계정: {currentUser.email}
              </div>
            )}
          </div>

          {/* Interactive Desk Status Switcher */}
          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", paddingTop: "2px" }}>
            <span style={{ fontSize: "0.74rem", color: "#cbd5e1", fontWeight: 700, marginRight: "4px" }}>
              책상 명패:
            </span>
            {DESK_STATUSES.map((st) => {
              const active = deskStatus === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => handleStatusChange(st)}
                  style={{
                    padding: "5px 10px",
                    borderRadius: "999px",
                    border: active
                      ? "1px solid rgba(255,255,255,0.65)"
                      : "1px solid rgba(255,255,255,0.18)",
                    backgroundColor: active
                      ? "rgba(255,255,255,0.2)"
                      : "rgba(15, 23, 42, 0.35)",
                    color: "#ffffff",
                    fontSize: "0.75rem",
                    fontWeight: active ? 800 : 600,
                    cursor: "pointer",
                  }}
                >
                  {st}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Window Ambiance Selector, Espresso Toy, Quick Links */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            gap: "12px",
            minWidth: 0,
          }}
        >
          {/* Window View Ambiance Pills */}
          <div
            style={{
              display: "flex",
              gap: "6px",
              flexWrap: "wrap",
              justifyContent: "flex-end",
            }}
          >
            {AMBIANCE_OPTIONS.map((opt) => {
              const active = ambiance === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleAmbianceChange(opt.id)}
                  style={{
                    padding: "5px 10px",
                    borderRadius: "999px",
                    border: active
                      ? "1px solid rgba(253, 224, 71, 0.65)"
                      : "1px solid rgba(255, 255, 255, 0.18)",
                    backgroundColor: active
                      ? "rgba(253, 224, 71, 0.16)"
                      : "rgba(15, 23, 42, 0.4)",
                    color: active ? "#fef08a" : "#e2e8f0",
                    fontSize: "0.74rem",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Interactive Espresso Cup Widget */}
          <div
            style={{
              width: "100%",
              padding: "11px 14px",
              borderRadius: "14px",
              backgroundColor: "rgba(15, 23, 42, 0.52)",
              border: "1px solid rgba(255, 255, 255, 0.16)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "10px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
              <svg
                width="30"
                height="30"
                viewBox="0 0 32 32"
                fill="none"
                aria-hidden="true"
                style={{ flexShrink: 0 }}
              >
                <path
                  d="M11 8 C11 5, 13 5, 13 3"
                  stroke="#fde68a"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  className={steamBurst ? "office-svg-steam" : undefined}
                  opacity={steamBurst ? 1 : 0.65}
                />
                <path
                  d="M17 8 C17 5, 19 5, 19 3"
                  stroke="#fde68a"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  className={steamBurst ? "office-svg-steam" : undefined}
                  opacity={steamBurst ? 1 : 0.65}
                />
                <path
                  d="M7 12 H21 V20 C21 23.3 18.3 26 15 26 H13 C9.7 26 7 23.3 7 20 V12 Z"
                  fill="#f8fafc"
                />
                <path
                  d="M21 14 H23.5 C25 14 26 15 26 16.5 C26 18 25 19 23.5 19 H21"
                  stroke="#f8fafc"
                  strokeWidth="2"
                />
                <rect x="6" y="27" width="16" height="2" rx="1" fill="#cbd5e1" />
              </svg>
              <div style={{ fontSize: "0.78rem", color: "#e2e8f0", lineHeight: 1.45, wordBreak: "keep-all" }}>
                {espressoQuoteIdx !== null
                  ? ESPRESSO_QUOTES[espressoQuoteIdx]
                  : "임원실 에스프레소 머신 대기 중 · 한 잔 내리고 오늘 업무를 시작해 보세요."}
              </div>
            </div>

            <button
              type="button"
              onClick={handleEspressoClick}
              style={{
                padding: "6px 11px",
                borderRadius: "9px",
                border: "1px solid rgba(251, 191, 36, 0.45)",
                backgroundColor: "rgba(251, 191, 36, 0.16)",
                color: "#fef08a",
                fontSize: "0.74rem",
                fontWeight: 800,
                cursor: "pointer",
                whiteSpace: "nowrap",
                flexShrink: 0,
              }}
            >
              ☕ 한 잔 내리기
            </button>
          </div>

          {/* Quick Action Buttons */}
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "flex-end" }}>
            {isAdmin && (
              <Link
                href="/admin"
                prefetch={false}
                style={{
                  padding: "7px 12px",
                  borderRadius: "10px",
                  backgroundColor: "rgba(59, 130, 246, 0.25)",
                  border: "1px solid rgba(147, 197, 253, 0.45)",
                  color: "#ffffff",
                  fontSize: "0.79rem",
                  fontWeight: 800,
                }}
              >
                🛡️ 관리자 콘솔
              </Link>
            )}
            <Link
              href="/contracts"
              prefetch={false}
              style={{
                padding: "7px 12px",
                borderRadius: "10px",
                backgroundColor: "rgba(255, 255, 255, 0.12)",
                border: "1px solid rgba(255, 255, 255, 0.24)",
                color: "#ffffff",
                fontSize: "0.79rem",
                fontWeight: 700,
              }}
            >
              📁 계약 보관함
            </Link>
            <button
              type="button"
              onClick={onLogout}
              style={{
                padding: "7px 12px",
                borderRadius: "10px",
                backgroundColor: "rgba(239, 68, 68, 0.18)",
                border: "1px solid rgba(248, 113, 113, 0.4)",
                color: "#fecaca",
                fontSize: "0.79rem",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              로그아웃
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
