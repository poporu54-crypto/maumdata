"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ContractUser,
  getContractAuthHeaders,
  setLoggedInUser,
} from "@/lib/contractStorage";
import {
  isAppEnvironment,
  isIOSAppEnvironment,
  showAppToast,
  vibrateDevice,
} from "@/lib/appBridge";

function sanitizeInternalReturnTo(raw: string | null | undefined): string {
  if (!raw || typeof raw !== "string") return "/workspace";
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    trimmed.startsWith("/login")
  ) {
    return "/workspace";
  }
  return trimmed;
}

function isInAppMessengerWebView(): boolean {
  if (typeof navigator === "undefined") return false;
  return /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line|DaumApps/i.test(
    navigator.userAgent
  );
}

export default function LoginClient() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const returnTo = useMemo(
    () => sanitizeInternalReturnTo(searchParams.get("returnTo")),
    [searchParams]
  );

  const returnToContextLabel = useMemo(() => {
    if (returnTo.startsWith("/workspace")) {
      const claimMatch = returnTo.match(/[?&](?:claim|b_no|bNo)=(\d{10})/);
      if (claimMatch?.[1]) {
        const formatted = claimMatch[1].replace(/(\d{3})(\d{2})(\d{5})/, "$1-$2-$3");
        return `로그인 완료 시 ${formatted} 기업 공식 인증 화면으로 바로 이동합니다.`;
      }
      return "로그인 완료 시 내 기업 관리 센터(임원실)로 바로 이동합니다.";
    }
    if (returnTo.startsWith("/contracts")) {
      return "로그인 완료 시 내 전자계약 영구 보관함으로 바로 이동합니다.";
    }
    if (returnTo.startsWith("/form/")) {
      return "로그인 완료 시 작성 중이던 서식 화면으로 바로 돌아갑니다.";
    }
    return "";
  }, [returnTo]);

  const [checkingSession, setCheckingSession] = useState(true);
  const [currentUser, setCurrentUser] = useState<ContractUser | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isIOSApp, setIsIOSApp] = useState(false);

  const [errorMsg, setErrorMsg] = useState("");
  const [noticeMsg, setNoticeMsg] = useState("");

  useEffect(() => {
    setIsIOSApp(isIOSAppEnvironment());
  }, []);

  useEffect(() => {
    let cancelled = false;

    const initAuth = async () => {
      const oauthLogin = searchParams.get("oauth_login");
      const oauthSession = searchParams.get("oauth_session");
      const authError =
        searchParams.get("auth_error") || searchParams.get("auth_notice");

      try {
        if (oauthLogin === "1") {
          const chkRes = await fetch("/api/auth/session", { cache: "no-store" });
          const chkData = await chkRes.json().catch(() => ({}));
          if (!cancelled && chkRes.ok && chkData.authenticated && chkData.user?.id) {
            setLoggedInUser(chkData.user);
            setCurrentUser(chkData.user);
            setIsAdmin(Boolean(chkData.isAdmin));
            showAppToast(`${chkData.user.name}님 환영합니다!`);
            router.replace(returnTo);
            return;
          }
        } else if (oauthSession) {
          const exRes = await fetch("/api/auth/session", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "exchange_oauth",
              oauthToken: oauthSession,
            }),
          });
          const exData = await exRes.json().catch(() => ({}));
          if (!cancelled && exRes.ok && exData.success && exData.user?.id) {
            setLoggedInUser(exData.user);
            setCurrentUser(exData.user);
            setIsAdmin(Boolean(exData.isAdmin));
            showAppToast(`${exData.user.name}님 환영합니다!`);
            router.replace(returnTo);
            return;
          } else if (!cancelled) {
            setErrorMsg("소셜 로그인 세션 검증이 만료되었습니다. 다시 로그인해 주세요.");
          }
        } else if (authError && !cancelled) {
          if (
            authError === "kakao_not_configured" ||
            authError === "google_not_configured" ||
            authError === "naver_not_configured"
          ) {
            setNoticeMsg(
              "선택하신 소셜 로그인 연동이 일시적으로 준비 중입니다. 다른 소셜 로그인 수단을 이용해 주세요."
            );
          } else {
            setErrorMsg("소셜 로그인 인증이 취소되었거나 만료되었습니다. 다시 시도해 주세요.");
          }
        }

        const res = await fetch("/api/auth/session", {
          headers: getContractAuthHeaders(),
          cache: "no-store",
        });
        const data = await res.json().catch(() => ({}));
        if (!cancelled) {
          if (res.ok && data.authenticated && data.user?.id) {
            setLoggedInUser(data.user);
            setCurrentUser(data.user);
            setIsAdmin(Boolean(data.isAdmin));
          } else {
            setLoggedInUser(null);
            setCurrentUser(null);
            setIsAdmin(false);
          }
        }
      } catch {
        if (!cancelled) {
          setCurrentUser(null);
        }
      } finally {
        if (!cancelled) {
          setCheckingSession(false);
        }
      }
    };

    initAuth();
    return () => {
      cancelled = true;
    };
  }, [returnTo, router, searchParams]);

  const handleSocialLogin = (provider: "kakao" | "google" | "naver") => {
    setErrorMsg("");
    setNoticeMsg("");
    vibrateDevice(25);

    const origin = window.location.origin;
    const loginCallbackPath = `/login?returnTo=${encodeURIComponent(returnTo)}`;

    if (isAppEnvironment()) {
      const sourceTag = isIOSAppEnvironment() ? "ios" : "app";
      const appAuthUrl = `${origin}/api/auth/${provider}?source=${sourceTag}&returnTo=${encodeURIComponent(
        returnTo
      )}`;
      if (window.AndroidBridge?.openExternalAuth) {
        try {
          window.AndroidBridge.openExternalAuth(appAuthUrl);
          return;
        } catch (err) {
          console.warn("openExternalAuth failed", err);
        }
      }
      if (provider === "google") {
        const hostAndPath = appAuthUrl.replace(/^https?:\/\//, "");
        const scheme = appAuthUrl.startsWith("https") ? "https" : "http";
        window.location.href = `intent://${hostAndPath}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(
          `${origin}/api/auth/google?returnTo=${encodeURIComponent(loginCallbackPath)}`
        )};end`;
        return;
      }
    }

    if (provider === "google" && isInAppMessengerWebView()) {
      const ua = navigator.userAgent || "";
      const target = `${origin}/api/auth/google?returnTo=${encodeURIComponent(
        loginCallbackPath
      )}`;
      if (/Android/i.test(ua)) {
        const hostAndPath = target.replace(/^https?:\/\//, "");
        const scheme = target.startsWith("https") ? "https" : "http";
        window.location.href = `intent://${hostAndPath}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(
          target
        )};end`;
        return;
      }
      setErrorMsg(
        "카카오톡·인앱 브라우저에서는 Google 보안 정책상 구글 로그인이 제한됩니다. 위의 카카오 또는 네이버 로그인을 이용해 주세요."
      );
      return;
    }

    window.location.href = `/api/auth/${provider}?returnTo=${encodeURIComponent(
      loginCallbackPath
    )}`;
  };

  const handleLogout = async () => {
    vibrateDevice(20);
    try {
      await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
    } catch {
      // ignore
    }
    setLoggedInUser(null);
    setCurrentUser(null);
    setIsAdmin(false);
    showAppToast("로그아웃되었습니다.");
  };

  const providerLabel = (provider: ContractUser["provider"]) => {
    if (provider === "kakao") return "카카오 계정";
    if (provider === "naver") return "네이버 계정";
    if (provider === "google") return "Google 계정";
    return "이메일 계정";
  };

  return (
    <div
      style={{
        backgroundColor: "var(--bg-color-main)",
        minHeight: "calc(100vh - 64px)",
        padding: "40px 0 80px 0",
      }}
    >
      <div className="container" style={{ maxWidth: "980px" }}>
        <div style={{ marginBottom: "20px" }}>
          <Link
            href="/"
            prefetch={false}
            style={{
              fontSize: "0.86rem",
              color: "var(--color-text-sub)",
              fontWeight: 600,
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
            }}
          >
            ← 마음데이타 홈으로 돌아가기
          </Link>
        </div>

        {checkingSession ? (
          <div
            className="card"
            style={{
              padding: "60px 24px",
              textAlign: "center",
              borderRadius: "20px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
              color: "var(--color-text-desc)",
              fontWeight: 600,
            }}
          >
            로그인 세션을 확인하고 있습니다...
          </div>
        ) : currentUser ? (
          <div
            className="card"
            style={{
              maxWidth: "560px",
              margin: "24px auto",
              padding: "36px 30px",
              borderRadius: "22px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
              boxShadow: "var(--shadow-md)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "14px", marginBottom: "20px" }}>
              <div
                style={{
                  width: "52px",
                  height: "52px",
                  borderRadius: "16px",
                  backgroundColor: "var(--color-primary-light)",
                  color: "var(--color-primary)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "1.5rem",
                  fontWeight: 900,
                }}
              >
                👤
              </div>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <h1 style={{ margin: 0, fontSize: "1.3rem", fontWeight: 800, color: "var(--color-text-main)" }}>
                    {currentUser.name}님 로그인 중
                  </h1>
                  <span
                    style={{
                      fontSize: "0.74rem",
                      fontWeight: 700,
                      padding: "3px 8px",
                      borderRadius: "6px",
                      backgroundColor: "var(--color-success-bg)",
                      color: "var(--color-success-text)",
                      border: "1px solid var(--color-success-border)",
                    }}
                  >
                    {providerLabel(currentUser.provider)}
                  </span>
                </div>
                <p style={{ margin: "4px 0 0 0", fontSize: "0.86rem", color: "var(--color-text-sub)" }}>
                  {currentUser.email}
                  {currentUser.company ? ` · ${currentUser.company}` : ""}
                </p>
              </div>
            </div>

            <div
              style={{
                backgroundColor: "var(--bg-color-main)",
                border: "1px solid var(--color-border)",
                borderRadius: "14px",
                padding: "14px 16px",
                fontSize: "0.84rem",
                color: "var(--color-text-sub)",
                lineHeight: 1.55,
                marginBottom: "22px",
              }}
            >
              현재 계정의 보안 세션이 활성화되어 있습니다. 아래 메뉴에서 기업 공식 프로필을 관리하거나 영구 전자계약 보관함으로 이동할 수 있습니다.
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {isAdmin && (
                <Link
                  href="/admin"
                  prefetch={false}
                  style={{
                    padding: "13px 18px",
                    borderRadius: "12px",
                    backgroundColor: "#1e3a8a",
                    color: "#ffffff",
                    fontWeight: 800,
                    fontSize: "0.95rem",
                    textAlign: "center",
                    border: "1px solid rgba(147, 197, 253, 0.35)",
                  }}
                >
                  🛡️ 관리자 콘솔 (/admin)
                </Link>
              )}

              {returnTo !== "/workspace" && returnTo !== "/contracts" && (
                <Link
                  href={returnTo}
                  prefetch={false}
                  style={{
                    padding: "13px 18px",
                    borderRadius: "12px",
                    backgroundColor: "var(--color-primary)",
                    color: "#ffffff",
                    fontWeight: 800,
                    fontSize: "0.95rem",
                    textAlign: "center",
                  }}
                >
                  요청한 페이지로 계속 이동하기 ➔
                </Link>
              )}

              <Link
                href="/workspace"
                prefetch={false}
                style={{
                  padding: "13px 18px",
                  borderRadius: "12px",
                  backgroundColor: "#0f172a",
                  color: "#ffffff",
                  fontWeight: 800,
                  fontSize: "0.95rem",
                  textAlign: "center",
                }}
              >
                🏢 내 기업 관리 센터 (/workspace)
              </Link>

              <Link
                href="/contracts"
                prefetch={false}
                style={{
                  padding: "12px 18px",
                  borderRadius: "12px",
                  border: "1px solid var(--color-border)",
                  backgroundColor: "var(--bg-color-main)",
                  color: "var(--color-text-main)",
                  fontWeight: 700,
                  fontSize: "0.92rem",
                  textAlign: "center",
                }}
              >
                📁 내 전자계약 영구 보관함 (/contracts)
              </Link>

              <button
                type="button"
                onClick={handleLogout}
                style={{
                  marginTop: "6px",
                  padding: "11px 16px",
                  borderRadius: "12px",
                  border: "1px solid var(--color-danger-border)",
                  backgroundColor: "transparent",
                  color: "var(--color-danger-text)",
                  fontWeight: 700,
                  fontSize: "0.86rem",
                  cursor: "pointer",
                }}
              >
                다른 계정으로 전환 (로그아웃)
              </button>
            </div>
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 310px), 1fr))",
              gap: "24px",
              alignItems: "stretch",
            }}
          >
            {/* 왼쪽: 기업 관리자 · 통합 회원 안내 패널 */}
            <div
              style={{
                borderRadius: "22px",
                padding: "34px 28px",
                background: "linear-gradient(145deg, #0f172a 0%, #1e293b 100%)",
                color: "#f8fafc",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: "24px",
                boxShadow: "var(--shadow-md)",
              }}
            >
              <div>
                <span
                  style={{
                    display: "inline-block",
                    fontSize: "0.75rem",
                    fontWeight: 800,
                    padding: "4px 10px",
                    borderRadius: "999px",
                    backgroundColor: "rgba(59, 130, 246, 0.2)",
                    color: "#93c5fd",
                    border: "1px solid rgba(147, 197, 253, 0.3)",
                    marginBottom: "14px",
                  }}
                >
                  MaumData Executive Portal
                </span>
                <h1
                  style={{
                    margin: "0 0 12px 0",
                    fontSize: "1.65rem",
                    fontWeight: 800,
                    lineHeight: 1.35,
                    color: "#ffffff",
                  }}
                >
                  기업 공식 관리와 전자계약을
                  <br />
                  하나의 계정으로
                </h1>
                <p
                  style={{
                    margin: 0,
                    fontSize: "0.9rem",
                    color: "#cbd5e1",
                    lineHeight: 1.6,
                  }}
                >
                  사업자등록정보와 국세청 3중 진위 검증을 거쳐 우리 회사 페이지를 공식 인증하고 브랜드 프로필을 직접 운영하세요.
                </p>

                <div
                  style={{
                    marginTop: "24px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "12px",
                    fontSize: "0.85rem",
                    color: "#e2e8f0",
                  }}
                >
                  <div style={{ display: "flex", gap: "10px", alignItems: "flex-start" }}>
                    <span>🛡️</span>
                    <div>
                      <strong>공식 인증 배지 & 브랜드 스튜디오</strong>
                      <div style={{ color: "#94a3b8", fontSize: "0.8rem", marginTop: "2px" }}>
                        로고·배너·소개·복지 태그·채용 배너를 직접 관리합니다.
                      </div>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: "10px", alignItems: "flex-start" }}>
                    <span>🔒</span>
                    <div>
                      <strong>민감 금액 지표 비공개 컨트롤</strong>
                      <div style={{ color: "#94a3b8", fontSize: "0.8rem", marginTop: "2px" }}>
                        급여·결산 재무·밸류에이션 지표를 기업 정책에 따라 비공개로 전환할 수 있습니다.
                      </div>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: "10px", alignItems: "flex-start" }}>
                    <span>📁</span>
                    <div>
                      <strong>영구 전자계약 보관함 자동 연동</strong>
                      <div style={{ color: "#94a3b8", fontSize: "0.8rem", marginTop: "2px" }}>
                        작성·체결한 계약서가 암호화 보안 보관소에 안전하게 유지됩니다.
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div
                style={{
                  backgroundColor: "rgba(255, 255, 255, 0.08)",
                  border: "1px solid rgba(255, 255, 255, 0.14)",
                  borderRadius: "14px",
                  padding: "14px 16px",
                  fontSize: "0.82rem",
                  lineHeight: 1.55,
                  color: "#e2e8f0",
                }}
              >
                💡 <strong>빠른 기업 인증 팁:</strong>{" "}
                <code style={{ color: "#93c5fd" }}>hr@company.co.kr</code>처럼 Google Workspace 사내 계정으로 로그인하거나, 기업 인증 신청 시 공식 도메인 이메일을 함께 제출하면 자동 도메인 확인이 적용되어 승인 속도가 빨라집니다.
              </div>
            </div>

            {/* 오른쪽: 공식 소셜 보안 로그인 카드 */}
            <div
              className="card login-auth-card"
              style={{
                borderRadius: "22px",
                padding: "32px 28px",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--bg-color-card)",
                boxShadow: "var(--shadow-md)",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: "20px",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
                <div>
                  <span
                    style={{
                      display: "inline-block",
                      fontSize: "0.73rem",
                      fontWeight: 800,
                      padding: "3px 9px",
                      borderRadius: "999px",
                      backgroundColor: "var(--color-primary-light)",
                      color: "var(--color-primary)",
                      marginBottom: "10px",
                    }}
                  >
                    Zero-Password OAuth 2.0
                  </span>
                  <h2
                    style={{
                      margin: 0,
                      fontSize: "1.35rem",
                      fontWeight: 800,
                      color: "var(--color-text-main)",
                    }}
                  >
                    소셜 계정으로 안전하게 시작하기
                  </h2>
                  <p
                    style={{
                      margin: "6px 0 0 0",
                      fontSize: "0.84rem",
                      color: "var(--color-text-sub)",
                      lineHeight: 1.5,
                    }}
                  >
                    별도 회원가입이나 비밀번호 생성 없이 카카오 · 네이버 · Google 공식 보안 인증으로 1초 만에 로그인하세요.
                  </p>
                  {returnToContextLabel && (
                    <div
                      style={{
                        marginTop: "10px",
                        padding: "9px 12px",
                        borderRadius: "10px",
                        backgroundColor: "var(--color-primary-light)",
                        border: "1px solid rgba(49, 130, 246, 0.3)",
                        color: "var(--color-primary)",
                        fontSize: "0.8rem",
                        fontWeight: 700,
                        wordBreak: "keep-all",
                      }}
                    >
                      ↪ {returnToContextLabel}
                    </div>
                  )}
                </div>

                {!isIOSApp ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "11px" }}>
                    <button
                      type="button"
                      onClick={() => handleSocialLogin("kakao")}
                      style={{
                        width: "100%",
                        padding: "14px 16px",
                        borderRadius: "12px",
                        border: "none",
                        backgroundColor: "#FEE500",
                        color: "#191919",
                        fontWeight: 800,
                        fontSize: "0.95rem",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "8px",
                      }}
                    >
                      <span>
                        <svg
                          width="18"
                          height="18"
                          viewBox="0 0 24 24"
                          fill="#191919"
                          aria-hidden="true"
                          style={{ display: "block" }}
                        >
                          <path d="M12 3C6.477 3 2 6.463 2 10.737c0 2.752 1.844 5.166 4.621 6.535l-1.178 4.304a.5.5 0 0 0 .756.55l5.04-3.346c.25.02.504.031.761.031 5.523 0 10-3.463 10-7.737C22 6.463 17.523 3 12 3Z" />
                        </svg>
                      </span>
                      <span>카카오로 1초 시작하기</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSocialLogin("naver")}
                      style={{
                        width: "100%",
                        padding: "14px 16px",
                        borderRadius: "12px",
                        border: "none",
                        backgroundColor: "#03C75A",
                        color: "#ffffff",
                        fontWeight: 800,
                        fontSize: "0.95rem",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "8px",
                      }}
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 20 20"
                        fill="currentColor"
                        aria-hidden="true"
                      >
                        <path d="M13.5 10.6L6.2 0H0v20h6.5V9.4L13.8 20H20V0h-6.5v10.6z" />
                      </svg>
                      <span>네이버로 1초 시작하기</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSocialLogin("google")}
                      style={{
                        width: "100%",
                        padding: "14px 16px",
                        borderRadius: "12px",
                        border: "1px solid var(--color-border)",
                        backgroundColor: "#ffffff",
                        color: "#1e293b",
                        fontWeight: 700,
                        fontSize: "0.95rem",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "9px",
                      }}
                    >
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <path
                          fill="#4285F4"
                          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                        />
                      </svg>
                      <span>Google 계정으로 시작하기</span>
                    </button>
                  </div>
                ) : (
                  <div
                    style={{
                      padding: "16px",
                      borderRadius: "14px",
                      backgroundColor: "var(--bg-color-main)",
                      border: "1px solid var(--color-border)",
                      fontSize: "0.84rem",
                      color: "var(--color-text-sub)",
                      lineHeight: 1.6,
                    }}
                  >
                    <strong style={{ display: "block", color: "var(--color-text-main)", marginBottom: "6px" }}>
                      웹 포털 전용 공식 소셜 로그인 안내
                    </strong>
                    iOS 앱에서는 로그인 없이 기업 조회 · 비교 · 전자서식 작성 기능을 자유롭게 이용하실 수 있으며, 기업 공식 관리 센터 및 클라우드 계약 보관함 로그인은 PC/모바일 웹(<code style={{ color: "var(--color-primary)" }}>maumdata.com/login</code>)에서 공식 소셜 인증으로 지원됩니다.
                  </div>
                )}

                {noticeMsg && (
                  <div
                    style={{
                      padding: "11px 13px",
                      borderRadius: "10px",
                      backgroundColor: "var(--color-info-bg)",
                      border: "1px solid var(--color-info-border)",
                      color: "var(--color-info-text)",
                      fontSize: "0.82rem",
                      fontWeight: 600,
                      lineHeight: 1.45,
                    }}
                  >
                    {noticeMsg}
                  </div>
                )}

                {errorMsg && (
                  <div
                    style={{
                      padding: "11px 13px",
                      borderRadius: "10px",
                      backgroundColor: "var(--color-danger-bg)",
                      border: "1px solid var(--color-danger-border)",
                      color: "var(--color-danger-text)",
                      fontSize: "0.82rem",
                      fontWeight: 600,
                      lineHeight: 1.45,
                    }}
                  >
                    ⚠️ {errorMsg}
                  </div>
                )}

                <div
                  style={{
                    backgroundColor: "var(--bg-color-main)",
                    border: "1px solid var(--color-border)",
                    borderRadius: "14px",
                    padding: "15px 16px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                  }}
                >
                  <div
                    style={{
                      fontSize: "0.82rem",
                      fontWeight: 800,
                      color: "var(--color-text-main)",
                    }}
                  >
                    🔒 비밀번호 미저장 · 보안 인증 원칙
                  </div>
                  <ul
                    style={{
                      margin: 0,
                      paddingLeft: "18px",
                      fontSize: "0.78rem",
                      color: "var(--color-text-sub)",
                      lineHeight: 1.6,
                    }}
                  >
                    <li>자체 비밀번호를 서버 DB에 생성·보관하지 않아 유출 위험을 원천 차단합니다.</li>
                    <li>공식 OAuth 2.0 인증과 HttpOnly 서명 쿠키로만 관리자 세션을 보호합니다.</li>
                    <li>사용 후 언제든 즉시 로그아웃하거나 연결을 해제할 수 있습니다.</li>
                  </ul>
                </div>
              </div>

              <div
                style={{
                  fontSize: "0.76rem",
                  color: "var(--color-text-desc)",
                  lineHeight: 1.5,
                  borderTop: "1px solid var(--color-border)",
                  paddingTop: "12px",
                  paddingBottom: "calc(16px + env(safe-area-inset-bottom))",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "8px",
                }}
              >
                <span>로그인 시 서비스 약관 및 개인정보 처리방침에 동의합니다.</span>
                <span style={{ display: "inline-flex", gap: "10px" }}>
                  <Link href="/terms" prefetch={false} style={{ color: "var(--color-text-sub)", fontWeight: 700 }}>
                    이용약관
                  </Link>
                  <Link href="/privacy" prefetch={false} style={{ color: "var(--color-text-sub)", fontWeight: 700 }}>
                    개인정보처리방침
                  </Link>
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
