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

  const [checkingSession, setCheckingSession] = useState(true);
  const [currentUser, setCurrentUser] = useState<ContractUser | null>(null);
  const [isIOSApp, setIsIOSApp] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [loading, setLoading] = useState(false);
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
              "현재 소셜 로그인 연동 설정이 준비 중입니다. 아래 사내 이메일·비밀번호 로그인으로 바로 시작하실 수 있습니다."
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
          } else {
            setLoggedInUser(null);
            setCurrentUser(null);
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
        "카카오톡·인앱 브라우저에서는 Google 보안 정책상 구글 로그인이 제한됩니다. 카카오·네이버 로그인이나 아래 이메일 로그인을 이용해 주세요."
      );
      return;
    }

    window.location.href = `/api/auth/${provider}?returnTo=${encodeURIComponent(
      loginCallbackPath
    )}`;
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setNoticeMsg("");

    const cleanEmail = email.trim();
    const cleanPassword = password.trim();

    if (!cleanEmail || !cleanEmail.includes("@")) {
      setErrorMsg("올바른 이메일 주소를 입력해 주세요.");
      return;
    }
    if (cleanPassword.length < 4) {
      setErrorMsg("비밀번호를 입력해 주세요. (신규 가입 시 6자리 이상)");
      return;
    }

    setLoading(true);
    vibrateDevice(20);

    try {
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: cleanEmail,
          password: cleanPassword,
          name: name.trim(),
          company: company.trim(),
          provider: "quick",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.user) {
        throw new Error(data.error || "로그인에 실패했습니다.");
      }

      setLoggedInUser(data.user);
      setCurrentUser(data.user);
      showAppToast(
        data.isNewUser
          ? `${data.user.name}님 계정이 생성되었습니다.`
          : `${data.user.name}님 환영합니다!`
      );
      router.push(returnTo);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : "로그인 처리 중 오류가 발생했습니다."
      );
    } finally {
      setLoading(false);
    }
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
              gridTemplateColumns: "repeat(auto-fit, minmax(310px, 1fr))",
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
                        작성·체결한 계약서가 Cloudflare R2 보안 보관소에 안전하게 유지됩니다.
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
                <code style={{ color: "#93c5fd" }}>hr@company.co.kr</code>처럼 회사 공식 홈페이지 도메인과 일치하는 이메일로 로그인하면 심사 시 자동 도메인 확인이 적용되어 승인 속도가 빨라집니다.
              </div>
            </div>

            {/* 오른쪽: 로그인 / 간편 가입 카드 */}
            <div
              className="card"
              style={{
                borderRadius: "22px",
                padding: "32px 28px",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--bg-color-card)",
                boxShadow: "var(--shadow-md)",
                display: "flex",
                flexDirection: "column",
                gap: "18px",
              }}
            >
              <div>
                <h2
                  style={{
                    margin: 0,
                    fontSize: "1.35rem",
                    fontWeight: 800,
                    color: "var(--color-text-main)",
                  }}
                >
                  로그인 · 신규 시작하기
                </h2>
                <p
                  style={{
                    margin: "6px 0 0 0",
                    fontSize: "0.84rem",
                    color: "var(--color-text-sub)",
                  }}
                >
                  처음 오신 분도 별도 가입 절차 없이 바로 계정을 시작할 수 있습니다.
                </p>
              </div>

              {!isIOSApp && (
                <>
                  <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                    <button
                      type="button"
                      onClick={() => handleSocialLogin("kakao")}
                      style={{
                        width: "100%",
                        padding: "13px 16px",
                        borderRadius: "12px",
                        border: "none",
                        backgroundColor: "#FEE500",
                        color: "#191919",
                        fontWeight: 800,
                        fontSize: "0.94rem",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "8px",
                      }}
                    >
                      <span>💬</span>
                      <span>카카오로 1초 시작하기</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSocialLogin("naver")}
                      style={{
                        width: "100%",
                        padding: "13px 16px",
                        borderRadius: "12px",
                        border: "none",
                        backgroundColor: "#03C75A",
                        color: "#ffffff",
                        fontWeight: 800,
                        fontSize: "0.94rem",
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
                        padding: "13px 16px",
                        borderRadius: "12px",
                        border: "1px solid var(--color-border)",
                        backgroundColor: "#ffffff",
                        color: "#1e293b",
                        fontWeight: 700,
                        fontSize: "0.94rem",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "8px",
                      }}
                    >
                      <span style={{ fontWeight: 900, color: "#ea4335" }}>G</span>
                      <span>Google 계정으로 시작하기</span>
                    </button>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <div style={{ flex: 1, height: "1px", backgroundColor: "var(--color-border)" }} />
                    <span style={{ fontSize: "0.76rem", color: "var(--color-text-desc)", fontWeight: 600 }}>
                      또는 사내 이메일 · 비밀번호 로그인
                    </span>
                    <div style={{ flex: 1, height: "1px", backgroundColor: "var(--color-border)" }} />
                  </div>
                </>
              )}

              <form
                onSubmit={handleEmailAuth}
                style={{ display: "flex", flexDirection: "column", gap: "12px" }}
              >
                <div>
                  <label
                    htmlFor="login-email"
                    style={{
                      display: "block",
                      fontSize: "0.8rem",
                      fontWeight: 700,
                      color: "var(--color-text-main)",
                      marginBottom: "5px",
                    }}
                  >
                    이메일 주소 (기업 도메인 이메일 권장)
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="예: hr@company.co.kr"
                    autoComplete="email"
                    required
                    style={{
                      width: "100%",
                      padding: "11px 13px",
                      borderRadius: "10px",
                      border: "1.5px solid var(--color-border)",
                      backgroundColor: "var(--bg-color-main)",
                      color: "var(--color-text-main)",
                      fontSize: "0.92rem",
                    }}
                  />
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    style={{
                      display: "block",
                      fontSize: "0.8rem",
                      fontWeight: 700,
                      color: "var(--color-text-main)",
                      marginBottom: "5px",
                    }}
                  >
                    비밀번호 (신규 가입 시 6자리 이상)
                  </label>
                  <input
                    id="login-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="보안 비밀번호 입력"
                    autoComplete="current-password"
                    required
                    style={{
                      width: "100%",
                      padding: "11px 13px",
                      borderRadius: "10px",
                      border: "1.5px solid var(--color-border)",
                      backgroundColor: "var(--bg-color-main)",
                      color: "var(--color-text-main)",
                      fontSize: "0.92rem",
                    }}
                  />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                  <div>
                    <label
                      htmlFor="login-name"
                      style={{
                        display: "block",
                        fontSize: "0.78rem",
                        color: "var(--color-text-desc)",
                        marginBottom: "4px",
                      }}
                    >
                      성명 (선택)
                    </label>
                    <input
                      id="login-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="예: 김민수"
                      autoComplete="name"
                      style={{
                        width: "100%",
                        padding: "10px 12px",
                        borderRadius: "10px",
                        border: "1.5px solid var(--color-border)",
                        backgroundColor: "var(--bg-color-main)",
                        color: "var(--color-text-main)",
                        fontSize: "0.9rem",
                      }}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="login-company"
                      style={{
                        display: "block",
                        fontSize: "0.78rem",
                        color: "var(--color-text-desc)",
                        marginBottom: "4px",
                      }}
                    >
                      소속 기업명 (선택)
                    </label>
                    <input
                      id="login-company"
                      type="text"
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                      placeholder="예: (주)마음"
                      autoComplete="organization"
                      style={{
                        width: "100%",
                        padding: "10px 12px",
                        borderRadius: "10px",
                        border: "1.5px solid var(--color-border)",
                        backgroundColor: "var(--bg-color-main)",
                        color: "var(--color-text-main)",
                        fontSize: "0.9rem",
                      }}
                    />
                  </div>
                </div>

                {noticeMsg && (
                  <div
                    style={{
                      padding: "10px 12px",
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
                      padding: "10px 12px",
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

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-primary"
                  style={{
                    marginTop: "4px",
                    padding: "13px",
                    borderRadius: "12px",
                    border: "none",
                    backgroundColor: "var(--color-primary)",
                    color: "#ffffff",
                    fontWeight: 800,
                    fontSize: "0.95rem",
                    cursor: loading ? "wait" : "pointer",
                  }}
                >
                  {loading ? "인증 확인 중..." : "이메일로 로그인 · 시작하기"}
                </button>
              </form>

              <div
                style={{
                  fontSize: "0.76rem",
                  color: "var(--color-text-desc)",
                  lineHeight: 1.5,
                  borderTop: "1px solid var(--color-border)",
                  paddingTop: "12px",
                }}
              >
                비밀번호는 scrypt 방식으로 암호화 저장되며, 웹 세션은 HttpOnly 서명 쿠키로 보호됩니다.
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
