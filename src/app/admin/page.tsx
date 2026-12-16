"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import AdminDashboard, {
  type EditRequest,
  type AdminStats,
  type NoNameBusiness,
} from "@/components/AdminDashboard";
import type { BusinessVerificationRequest } from "@/lib/businessOwnerDb";
import { setLoggedInUser } from "@/lib/contractStorage";

interface FeedbackItem {
  id: number;
  message: string;
  url: string;
  userAgent?: string;
  userId?: string;
  category?: string;
  status: string;
  createdAt: string;
}

function getSafeFeedbackHref(rawUrl: string | undefined | null): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//") && !trimmed.startsWith("/\\")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function isInAppMessengerWebView(): boolean {
  if (typeof navigator === "undefined") return false;
  return /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line|DaumApps/i.test(
    navigator.userAgent
  );
}

function getProviderLabel(provider?: string): string {
  if (provider === "naver") return "네이버 OAuth";
  if (provider === "kakao") return "카카오 OAuth";
  if (provider === "google") return "Google OAuth";
  return "소셜 계정";
}

interface AdminAccountInfo {
  id: string;
  email: string;
  name: string;
  provider: "naver" | "kakao" | "google" | "quick";
}

interface SignedInUserSummary {
  email: string;
  name: string;
  provider: string;
}

export default function AdminPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [adminUser, setAdminUser] = useState<AdminAccountInfo | null>(null);
  const [unauthorizedUser, setUnauthorizedUser] = useState<SignedInUserSummary | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [adminMode, setAdminMode] = useState<"feedback" | "company" | "verifications">("feedback");

  const [feedbacks, setFeedbacks] = useState<FeedbackItem[]>([]);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const [editRequests, setEditRequests] = useState<EditRequest[]>([]);
  const [verifications, setVerifications] = useState<BusinessVerificationRequest[]>([]);
  const [verificationFilter, setVerificationFilter] = useState<"ALL" | "PENDING" | "APPROVED" | "REJECTED">("ALL");
  const [reviewerNotes, setReviewerNotes] = useState<Record<number, string>>({});
  const [reviewingId, setReviewingId] = useState<number | null>(null);
  const [companyStats, setCompanyStats] = useState<AdminStats>({
    totalBusinesses: 0,
    noNameBusinesses: 0,
    pendingRequests: 0,
    totalViews: 0,
  });
  const [noNameBusinesses, setNoNameBusinesses] = useState<NoNameBusiness[]>([]);

  const loadAllAdminData = useCallback(async () => {
    setLoading(true);
    try {
      const [fbRes, reqRes, statsRes, verRes] = await Promise.all([
        fetch("/api/feedback", { cache: "no-store" }),
        fetch("/api/admin/requests", { cache: "no-store" }),
        fetch("/api/admin/bulk-sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ onlyStats: true }),
        }),
        fetch("/api/admin/verifications", { cache: "no-store" }),
      ]);

      if (fbRes.status === 401 || fbRes.status === 403) {
        setIsAuthenticated(false);
        setAdminUser(null);
        return;
      }

      if (fbRes.ok) {
        const fbData = await fbRes.json();
        setFeedbacks(fbData.feedbacks || []);
      }

      if (reqRes.ok) {
        const reqData = await reqRes.json();
        setEditRequests(reqData.requests || []);
      }

      if (statsRes.ok) {
        const stData = await statsRes.json();
        if (stData.stats) setCompanyStats(stData.stats);
        if (Array.isArray(stData.noNameBusinesses)) {
          setNoNameBusinesses(stData.noNameBusinesses);
        }
      }

      if (verRes.ok) {
        const verData = await verRes.json();
        setVerifications(Array.isArray(verData.requests) ? verData.requests : []);
      }
    } catch (err) {
      console.error("관리자 데이터 로드 오류:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  // 마운트 시 레거시 평문 스토리지 정리 및 소셜 관리자 세션 쿠키 확인
  useEffect(() => {
    try {
      sessionStorage.removeItem("maumdata_admin_key");
      localStorage.removeItem("maumdata_admin_key");
    } catch {
      // ignore storage errors
    }

    let cancelled = false;
    (async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const oauthLogin = params.get("oauth_login");
        const authError = params.get("auth_error");

        if (authError && !cancelled) {
          if (
            authError === "kakao_not_configured" ||
            authError === "google_not_configured" ||
            authError === "naver_not_configured"
          ) {
            setError(
              "선택하신 소셜 로그인 연동이 일시적으로 준비 중입니다. 다른 공식 소셜 계정을 이용해 주세요."
            );
          } else if (authError === "oauth_state_invalid") {
            setError(
              "소셜 로그인 보안 검증이 만료되었거나 유효하지 않습니다. 다시 시도해 주세요."
            );
          } else {
            setError("소셜 로그인 인증 처리에 실패했습니다. 다시 시도해 주세요.");
          }
        }

        const res = await fetch("/api/admin/login", { cache: "no-store" });
        const data = await res.json().catch(() => ({}));

        if (oauthLogin === "1" || authError) {
          window.history.replaceState({}, "", "/admin");
        }

        if (!cancelled && res.ok && data.authenticated && data.admin) {
          setIsAuthenticated(true);
          setAdminUser(data.admin);
          setUnauthorizedUser(null);
          setLoggedInUser(data.admin);
          await loadAllAdminData();
        } else if (!cancelled && data.forbidden && data.signedInUser) {
          setIsAuthenticated(false);
          setAdminUser(null);
          setUnauthorizedUser(data.signedInUser);
        }
      } catch {
        // ignore network errors on initial check
      } finally {
        if (!cancelled) setCheckingSession(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loadAllAdminData]);

  const handleSocialLogin = (provider: "naver" | "kakao" | "google") => {
    setError("");
    const origin = window.location.origin;
    const adminReturnTo = "/admin";

    if (provider === "google" && isInAppMessengerWebView()) {
      const ua = navigator.userAgent || "";
      const target = `${origin}/api/auth/google?returnTo=${encodeURIComponent(adminReturnTo)}`;
      if (/Android/i.test(ua)) {
        const hostAndPath = target.replace(/^https?:\/\//, "");
        const scheme = target.startsWith("https") ? "https" : "http";
        window.location.href = `intent://${hostAndPath}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(
          target
        )};end`;
        return;
      }
      setError(
        "카카오톡·인앱 브라우저에서는 Google 보안 정책상 구글 로그인이 제한됩니다. 네이버 또는 카카오 로그인을 이용해 주세요."
      );
      return;
    }

    window.location.href = `/api/auth/${provider}?returnTo=${encodeURIComponent(adminReturnTo)}`;
  };

  const clearAdminClientState = () => {
    setLoggedInUser(null);
    setIsAuthenticated(false);
    setAdminUser(null);
    setUnauthorizedUser(null);
    setFeedbacks([]);
    setEditRequests([]);
    setVerifications([]);
    setNoNameBusinesses([]);
  };

  const handleSwitchAccount = async () => {
    setError("");
    try {
      await fetch("/api/admin/logout", { method: "POST" });
    } catch {
      // ignore logout network errors
    }
    clearAdminClientState();
  };

  const handleLogout = async () => {
    if (!confirm("관리자 세션을 로그아웃 하시겠습니까?")) return;
    try {
      await fetch("/api/admin/logout", { method: "POST" });
    } catch {
      // ignore logout network errors
    }
    clearAdminClientState();
  };

  const handleReviewVerification = async (
    id: number,
    decision: "APPROVED" | "REJECTED"
  ) => {
    const confirmMsg =
      decision === "APPROVED"
        ? "이 기업의 공식 관리자 인증을 승인하시겠습니까?"
        : "이 기업의 공식 관리자 인증 신청을 반려하시겠습니까?";
    if (!confirm(confirmMsg)) return;

    setReviewingId(id);
    try {
      const res = await fetch(`/api/admin/verifications/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          reviewerNote: (reviewerNotes[id] || "").trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "심사 처리에 실패했습니다.");
      }

      setVerifications((prev) =>
        prev.map((item) => (item.id === id ? data.request : item))
      );
    } catch (err: unknown) {
      alert(
        err instanceof Error ? err.message : "심사 처리 중 오류가 발생했습니다."
      );
    } finally {
      setReviewingId(null);
    }
  };

  const handleUpdateStatus = async (id: number, currentStatus: string) => {
    const nextStatus = currentStatus === "RESOLVED" ? "PENDING" : "RESOLVED";
    try {
      const res = await fetch(`/api/admin/feedback/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        setFeedbacks((prev) =>
          prev.map((f) => (f.id === id ? { ...f, status: nextStatus } : f))
        );
      } else {
        alert("상태 변경에 실패했습니다.");
      }
    } catch {
      alert("네트워크 오류");
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("해당 피드백을 삭제하시겠습니까?")) return;
    try {
      const res = await fetch(`/api/admin/feedback/${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setFeedbacks((prev) => prev.filter((f) => f.id !== id));
      } else {
        alert("삭제 실패");
      }
    } catch {
      alert("네트워크 오류");
    }
  };

  const filteredFeedbacks = feedbacks.filter((f) => {
    const matchesStatus = statusFilter === "ALL" ? true : f.status === statusFilter;
    const matchesSearch =
      searchQuery.trim() === ""
        ? true
        : f.message.toLowerCase().includes(searchQuery.toLowerCase()) ||
          Boolean(f.userId && f.userId.toLowerCase().includes(searchQuery.toLowerCase())) ||
          Boolean(f.url && f.url.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchesStatus && matchesSearch;
  });

  const pendingCount = feedbacks.filter((f) => f.status === "PENDING").length;
  const resolvedCount = feedbacks.filter((f) => f.status === "RESOLVED").length;
  const pendingVerificationsCount = verifications.filter(
    (v) => v.status === "PENDING"
  ).length;
  const filteredVerifications = verifications.filter((v) =>
    verificationFilter === "ALL" ? true : v.status === verificationFilter
  );

  const getCategoryBadge = (cat?: string) => {
    switch (cat) {
      case "bug":
        return { label: "🐛 버그 신고", bg: "rgba(239, 68, 68, 0.15)", color: "#ef4444" };
      case "data_error":
        return { label: "🏢 기업 정보 수정", bg: "rgba(245, 158, 11, 0.15)", color: "#f59e0b" };
      case "inquiry":
        return { label: "❓ 일반 문의", bg: "rgba(168, 85, 247, 0.15)", color: "#a855f7" };
      default:
        return { label: "💡 기능 제안", bg: "rgba(49, 130, 246, 0.15)", color: "#3182f6" };
    }
  };

  if (checkingSession) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#070b13",
          color: "#94a3b8",
          fontSize: "0.95rem",
          fontWeight: 600,
        }}
      >
        관리자 세션을 확인하고 있습니다...
      </div>
    );
  }

  // 1. 로그인 전 화면 (독립 전체화면 관리자 로그인)
  if (!isAuthenticated) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#070b13",
          padding: "24px",
        }}
      >
        <div
          style={{
            maxWidth: "410px",
            width: "100%",
            padding: "40px 32px",
            textAlign: "center",
            borderRadius: "24px",
            backgroundColor: "rgba(15, 23, 42, 0.92)",
            border: "1px solid rgba(148, 163, 184, 0.16)",
            boxShadow: "0 24px 60px rgba(0, 0, 0, 0.55)",
            color: "#f8fafc",
          }}
        >
          <div
            style={{
              width: "56px",
              height: "56px",
              borderRadius: "16px",
              backgroundColor: "rgba(59, 130, 246, 0.14)",
              border: "1px solid rgba(96, 165, 250, 0.3)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "1.7rem",
              marginBottom: "16px",
            }}
          >
            🛡️
          </div>
          <div
            style={{
              fontSize: "0.72rem",
              fontWeight: 800,
              letterSpacing: "0.1em",
              color: "#60a5fa",
              marginBottom: "6px",
            }}
          >
            MAUMDATA ADMIN CONSOLE
          </div>
          <h1 style={{ fontSize: "1.45rem", fontWeight: 800, color: "#ffffff", margin: "0 0 8px 0" }}>
            관리자 콘솔 로그인
          </h1>
          <p style={{ fontSize: "0.86rem", color: "#94a3b8", marginBottom: "22px", lineHeight: 1.55 }}>
            승인된 관리자 전용 독립 운영 포털입니다. 공식 소셜 계정으로 본인 인증 후 입장해 주세요.
          </p>

          {unauthorizedUser && (
            <div
              style={{
                marginBottom: "18px",
                padding: "14px 16px",
                borderRadius: "14px",
                backgroundColor: "rgba(239, 68, 68, 0.12)",
                border: "1px solid rgba(248, 113, 113, 0.35)",
                textAlign: "left",
                display: "flex",
                flexDirection: "column",
                gap: "8px",
              }}
            >
              <div style={{ fontSize: "0.84rem", fontWeight: 800, color: "#fca5a5" }}>
                ⛔ 관리자 접근 권한 없음
              </div>
              <div style={{ fontSize: "0.8rem", color: "#fecaca", lineHeight: 1.5 }}>
                현재 로그인된 계정(
                <strong>{unauthorizedUser.name || "회원"}</strong> · {unauthorizedUser.email} ·{" "}
                {getProviderLabel(unauthorizedUser.provider)})은 관리자 권한이 없는 계정입니다.
                승인된 관리자 소셜 계정으로 다시 로그인해 주세요.
              </div>
              <button
                type="button"
                onClick={handleSwitchAccount}
                style={{
                  alignSelf: "flex-start",
                  padding: "7px 12px",
                  borderRadius: "8px",
                  border: "1px solid rgba(252, 165, 165, 0.45)",
                  backgroundColor: "rgba(15, 23, 42, 0.7)",
                  color: "#fee2e2",
                  fontSize: "0.78rem",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                현재 계정 로그아웃 후 전환
              </button>
            </div>
          )}

          {error && (
            <div
              style={{
                marginBottom: "16px",
                padding: "11px 14px",
                borderRadius: "12px",
                backgroundColor: "rgba(245, 158, 11, 0.12)",
                border: "1px solid rgba(251, 191, 36, 0.3)",
                color: "#fcd34d",
                fontSize: "0.83rem",
                fontWeight: 600,
                lineHeight: 1.45,
              }}
            >
              ⚠️ {error}
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: "11px" }}>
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
              <span>네이버로 관리자 로그인</span>
            </button>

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
              <span>💬</span>
              <span>카카오로 관리자 로그인</span>
            </button>

            <button
              type="button"
              onClick={() => handleSocialLogin("google")}
              style={{
                width: "100%",
                padding: "14px 16px",
                borderRadius: "12px",
                border: "1px solid rgba(255, 255, 255, 0.16)",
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
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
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
              <span>Google 계정으로 관리자 로그인</span>
            </button>
          </div>

          <div
            style={{
              marginTop: "16px",
              fontSize: "0.75rem",
              color: "#64748b",
              lineHeight: 1.5,
            }}
          >
            비밀번호 로그인은 비활성화되었으며 공식 OAuth 2.0 소셜 세션으로만 접근할 수 있습니다.
          </div>

          <div style={{ marginTop: "22px" }}>
            <Link
              href="/"
              prefetch={false}
              style={{ color: "#94a3b8", fontSize: "0.84rem", textDecoration: "underline" }}
            >
              ← 공개 서비스 홈으로 이동
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const activeSectionTitle =
    adminMode === "verifications"
      ? "기업 공식 인증 심사"
      : adminMode === "company"
        ? "기업 수정 제안 · 누락 상호 관리"
        : "고객 피드백 · 버그 제보 관리";

  const activeSectionDesc =
    adminMode === "verifications"
      ? "국세청 3중 검증, 사내 도메인 일치, Cloudflare R2 증빙서류를 확인해 공식 기업 관리자 권한을 승인합니다."
      : adminMode === "company"
        ? "이용자의 기업정보 수정 요청과 상호 누락 DB를 검수하고 반영합니다."
        : "서비스 이용 중 접수된 버그 제보·기업정보 수정 요청·제휴 문의를 처리합니다.";

  // 2. 독립 SaaS 관리자 콘솔 (공개 사이트 헤더/풋터 분리)
  return (
    <div className="admin-console-layout animate-fade-in">
      <aside className="admin-console-sidebar">
        <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          <div style={{ padding: "4px 6px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
              <span style={{ fontSize: "1.3rem" }}>🛡️</span>
              <strong style={{ fontSize: "1.05rem", fontWeight: 800, color: "#ffffff" }}>
                마음데이타
              </strong>
              <span
                style={{
                  fontSize: "0.66rem",
                  fontWeight: 800,
                  padding: "2px 7px",
                  borderRadius: "6px",
                  backgroundColor: "rgba(59, 130, 246, 0.22)",
                  color: "#93c5fd",
                }}
              >
                ADMIN
              </span>
            </div>
            <div style={{ fontSize: "0.76rem", color: "#94a3b8" }}>
              독립 운영·심사 관리 콘솔
            </div>
          </div>

          {adminUser && (
            <div
              style={{
                padding: "12px",
                borderRadius: "12px",
                backgroundColor: "rgba(16, 185, 129, 0.08)",
                border: "1px solid rgba(52, 211, 153, 0.24)",
                display: "flex",
                flexDirection: "column",
                gap: "4px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "6px",
                }}
              >
                <strong style={{ fontSize: "0.84rem", color: "#f8fafc" }}>
                  {adminUser.name || "관리자"}
                </strong>
                <span
                  style={{
                    fontSize: "0.68rem",
                    fontWeight: 800,
                    padding: "2px 7px",
                    borderRadius: "999px",
                    backgroundColor: "rgba(16, 185, 129, 0.2)",
                    color: "#6ee7b7",
                  }}
                >
                  {getProviderLabel(adminUser.provider)}
                </span>
              </div>
              <div
                style={{
                  fontSize: "0.75rem",
                  color: "#cbd5e1",
                  wordBreak: "break-all",
                }}
              >
                {adminUser.email}
              </div>
            </div>
          )}

          <nav style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            {[
              {
                id: "verifications" as const,
                icon: "🛡️",
                label: "기업 공식 인증 심사",
                badge: pendingVerificationsCount,
              },
              {
                id: "feedback" as const,
                icon: "💬",
                label: "고객 피드백 관리",
                badge: pendingCount,
              },
              {
                id: "company" as const,
                icon: "🏢",
                label: "기업 수정 · 누락 DB",
                badge: editRequests.length,
              },
            ].map((item) => {
              const active = adminMode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setAdminMode(item.id)}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                    padding: "11px 12px",
                    borderRadius: "11px",
                    border: active
                      ? "1px solid rgba(59, 130, 246, 0.45)"
                      : "1px solid transparent",
                    backgroundColor: active
                      ? "rgba(59, 130, 246, 0.18)"
                      : "transparent",
                    color: active ? "#ffffff" : "#cbd5e1",
                    fontWeight: active ? 800 : 600,
                    fontSize: "0.87rem",
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                    <span>{item.icon}</span>
                    <span>{item.label}</span>
                  </span>
                  {item.badge > 0 && (
                    <span
                      style={{
                        minWidth: "22px",
                        padding: "2px 7px",
                        borderRadius: "999px",
                        fontSize: "0.72rem",
                        fontWeight: 800,
                        textAlign: "center",
                        backgroundColor: active ? "#3b82f6" : "#f59e0b",
                        color: "#ffffff",
                      }}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div
            style={{
              padding: "12px",
              borderRadius: "12px",
              backgroundColor: "rgba(255, 255, 255, 0.04)",
              border: "1px solid rgba(148, 163, 184, 0.14)",
              fontSize: "0.76rem",
              color: "#94a3b8",
              display: "flex",
              flexDirection: "column",
              gap: "6px",
            }}
          >
            <div style={{ fontWeight: 700, color: "#cbd5e1" }}>시스템 지표 요약</div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>등록 기업 수</span>
              <strong style={{ color: "#f8fafc" }}>
                {companyStats.totalBusinesses.toLocaleString()}
              </strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>누적 조회수</span>
              <strong style={{ color: "#f8fafc" }}>
                {companyStats.totalViews.toLocaleString()}
              </strong>
            </div>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "8px",
            borderTop: "1px solid rgba(148, 163, 184, 0.14)",
            paddingTop: "14px",
          }}
        >
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              padding: "9px 12px",
              borderRadius: "10px",
              backgroundColor: "rgba(255, 255, 255, 0.06)",
              border: "1px solid rgba(148, 163, 184, 0.18)",
              color: "#e2e8f0",
              fontSize: "0.82rem",
              fontWeight: 700,
              textAlign: "center",
              textDecoration: "none",
            }}
          >
            🌐 공개 서비스 새 창 열기 ↗
          </a>
          <button
            type="button"
            onClick={handleLogout}
            style={{
              padding: "9px 12px",
              borderRadius: "10px",
              backgroundColor: "rgba(239, 68, 68, 0.14)",
              border: "1px solid rgba(248, 113, 113, 0.25)",
              color: "#fca5a5",
              fontSize: "0.82rem",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            🚪 관리자 로그아웃
          </button>
        </div>
      </aside>

      <div className="admin-console-main">
        <header className="admin-console-topbar">
          <div>
            <h1 style={{ fontSize: "1.32rem", fontWeight: 800, color: "var(--color-text-main)", margin: 0 }}>
              {activeSectionTitle}
            </h1>
            <p style={{ margin: "3px 0 0 0", fontSize: "0.83rem", color: "var(--color-text-desc)" }}>
              {activeSectionDesc}
            </p>
          </div>

          <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <button
              type="button"
              onClick={loadAllAdminData}
              disabled={loading}
              style={{
                backgroundColor: "var(--bg-color-main)",
                color: "var(--color-text-main)",
                border: "1px solid var(--color-border)",
                padding: "9px 14px",
                borderRadius: "10px",
                fontWeight: 700,
                fontSize: "0.84rem",
                cursor: loading ? "wait" : "pointer",
              }}
            >
              🔄 {loading ? "동기화 중..." : "새로고침"}
            </button>
          </div>
        </header>

        <div className="admin-console-content">

        {adminMode === "company" ? (
          <AdminDashboard
            embedded
            initialRequests={editRequests}
            stats={companyStats}
            noNameBusinesses={noNameBusinesses}
          />
        ) : adminMode === "verifications" ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
            <div
              className="card"
              style={{
                padding: "16px 20px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "12px",
              }}
            >
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {[
                  { id: "ALL" as const, label: `전체 (${verifications.length})` },
                  {
                    id: "PENDING" as const,
                    label: `대기 중 (${verifications.filter((v) => v.status === "PENDING").length})`,
                  },
                  {
                    id: "APPROVED" as const,
                    label: `승인됨 (${verifications.filter((v) => v.status === "APPROVED").length})`,
                  },
                  {
                    id: "REJECTED" as const,
                    label: `반려됨 (${verifications.filter((v) => v.status === "REJECTED").length})`,
                  },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setVerificationFilter(tab.id)}
                    style={{
                      padding: "8px 14px",
                      borderRadius: "8px",
                      border: "none",
                      backgroundColor:
                        verificationFilter === tab.id
                          ? "var(--color-primary)"
                          : "var(--bg-color-main)",
                      color:
                        verificationFilter === tab.id
                          ? "#ffffff"
                          : "var(--color-text-sub)",
                      fontWeight: verificationFilter === tab.id ? 700 : 500,
                      fontSize: "0.85rem",
                      cursor: "pointer",
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div style={{ fontSize: "0.82rem", color: "var(--color-text-desc)" }}>
                국세청 3중 검증 · 사내 도메인 일치 · R2 증빙서류를 확인 후 승인/반려 처리합니다.
              </div>
            </div>

            {filteredVerifications.length === 0 ? (
              <div
                className="card"
                style={{
                  padding: "60px 20px",
                  textAlign: "center",
                  color: "var(--color-text-desc)",
                }}
              >
                <div style={{ fontSize: "2.4rem", marginBottom: "10px" }}>🏢</div>
                <p style={{ margin: 0 }}>해당 상태의 기업 공식 인증 신청 건이 없습니다.</p>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                {filteredVerifications.map((v) => {
                  const isPending = v.status === "PENDING";
                  const statusColor =
                    v.status === "APPROVED"
                      ? "var(--color-success)"
                      : v.status === "REJECTED"
                        ? "var(--color-danger)"
                        : "#f59e0b";

                  return (
                    <div
                      key={v.id}
                      className="card"
                      style={{
                        padding: "22px",
                        display: "flex",
                        flexDirection: "column",
                        gap: "12px",
                        borderLeft: `5px solid ${statusColor}`,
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
                        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                          <span
                            style={{
                              padding: "3px 9px",
                              borderRadius: "6px",
                              fontSize: "0.76rem",
                              fontWeight: 800,
                              backgroundColor:
                                v.status === "APPROVED"
                                  ? "rgba(16, 185, 129, 0.14)"
                                  : v.status === "REJECTED"
                                    ? "rgba(239, 68, 68, 0.14)"
                                    : "rgba(245, 158, 11, 0.14)",
                              color: statusColor,
                            }}
                          >
                            {v.status === "APPROVED"
                              ? "승인됨"
                              : v.status === "REJECTED"
                                ? "반려됨"
                                : "심사 대기"}
                          </span>
                          <strong style={{ fontSize: "1.05rem" }}>
                            {v.companyName || v.bNo}
                          </strong>
                          <Link
                            href={`/biz/${v.bNo}`}
                            prefetch={false}
                            style={{
                              fontSize: "0.8rem",
                              color: "var(--color-primary)",
                              textDecoration: "underline",
                            }}
                          >
                            ({v.bNo}) 상세보기
                          </Link>
                        </div>
                        <span style={{ fontSize: "0.8rem", color: "var(--color-text-desc)" }}>
                          #{v.id} · {new Date(v.createdAt).toLocaleString("ko-KR")}
                        </span>
                      </div>

                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", fontSize: "0.78rem" }}>
                        <span
                          style={{
                            padding: "4px 9px",
                            borderRadius: "6px",
                            fontWeight: 700,
                            backgroundColor:
                              v.ntsValidateCode === "01"
                                ? "rgba(16, 185, 129, 0.14)"
                                : v.ntsValidateCode === "02"
                                  ? "rgba(239, 68, 68, 0.12)"
                                  : "var(--bg-color-main)",
                            color:
                              v.ntsValidateCode === "01"
                                ? "var(--color-success)"
                                : v.ntsValidateCode === "02"
                                  ? "var(--color-danger)"
                                  : "var(--color-text-sub)",
                            border:
                              v.ntsValidateCode === "01" || v.ntsValidateCode === "02"
                                ? "none"
                                : "1px solid var(--color-border)",
                          }}
                        >
                          국세청 3중 검증:{" "}
                          {v.ntsValidateCode === "01"
                            ? "01 일치"
                            : v.ntsValidateCode === "02"
                              ? "불일치(02)"
                              : "미입력 (서류심사)"}
                        </span>

                        <span
                          style={{
                            padding: "4px 9px",
                            borderRadius: "6px",
                            fontWeight: 700,
                            backgroundColor: v.emailDomainMatched
                              ? "rgba(49, 130, 246, 0.14)"
                              : "var(--bg-color-main)",
                            color: v.emailDomainMatched
                              ? "var(--color-primary)"
                              : "var(--color-text-sub)",
                            border: "1px solid var(--color-border)",
                          }}
                        >
                          {v.emailDomainMatched
                            ? "✓ 사내 도메인 이메일 일치"
                            : "일반/개인 이메일"}
                        </span>

                        {v.proofR2Key ? (
                          <a
                            href={`/api/admin/verifications/${v.id}/proof`}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              padding: "4px 10px",
                              borderRadius: "6px",
                              fontWeight: 700,
                              backgroundColor: "rgba(59, 130, 246, 0.14)",
                              border: "1px solid rgba(59, 130, 246, 0.35)",
                              color: "var(--color-primary)",
                              textDecoration: "none",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "4px",
                            }}
                          >
                            ☁️ R2 증빙 열람 ({v.proofFilename || "파일"}) ↗
                          </a>
                        ) : (
                          <span
                            style={{
                              padding: "4px 9px",
                              borderRadius: "6px",
                              fontWeight: 600,
                              backgroundColor: "var(--bg-color-main)",
                              border: "1px solid var(--color-border)",
                              color: "var(--color-text-sub)",
                            }}
                          >
                            {v.proofFilename
                              ? `📎 파일명 기록 (${v.proofFilename})`
                              : "증빙서류 미첨부"}
                          </span>
                        )}
                      </div>

                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                          gap: "10px",
                          padding: "12px 14px",
                          borderRadius: "10px",
                          backgroundColor: "var(--bg-color-main)",
                          border: "1px solid var(--color-border)",
                          fontSize: "0.84rem",
                        }}
                      >
                        <div>
                          <strong>신청자:</strong> {v.applicantName} ({v.applicantRole})
                        </div>
                        <div>
                          <strong>연락처:</strong> {v.applicantPhone}
                        </div>
                        <div>
                          <strong>계정 이메일:</strong> {v.userEmail}
                        </div>
                        <div>
                          <strong>제출 대표자/개업일:</strong> {v.submittedCeoName || "미입력"} /{" "}
                          {v.submittedStartDt || "미입력"}
                        </div>
                      </div>

                      {v.note && (
                        <div
                          style={{
                            padding: "10px 12px",
                            borderRadius: "8px",
                            backgroundColor: "var(--bg-color-main)",
                            fontSize: "0.83rem",
                            color: "var(--color-text-sub)",
                          }}
                        >
                          <strong>신청 메모:</strong> {v.note}
                        </div>
                      )}

                      {v.reviewerNote && !isPending && (
                        <div
                          style={{
                            padding: "10px 12px",
                            borderRadius: "8px",
                            backgroundColor: "var(--bg-color-main)",
                            fontSize: "0.83rem",
                            color: "var(--color-text-main)",
                          }}
                        >
                          <strong>처리 코멘트:</strong> {v.reviewerNote}
                        </div>
                      )}

                      <div
                        style={{
                          display: "flex",
                          gap: "10px",
                          alignItems: "center",
                          flexWrap: "wrap",
                          borderTop: "1px solid var(--color-border)",
                          paddingTop: "12px",
                        }}
                      >
                        <input
                          type="text"
                          value={reviewerNotes[v.id] ?? v.reviewerNote ?? ""}
                          onChange={(e) =>
                            setReviewerNotes((prev) => ({
                              ...prev,
                              [v.id]: e.target.value,
                            }))
                          }
                          placeholder="심사 메모 / 반려 사유 입력 (선택)"
                          style={{
                            flex: 1,
                            minWidth: "220px",
                            padding: "9px 12px",
                            borderRadius: "8px",
                            border: "1px solid var(--color-border)",
                            backgroundColor: "var(--bg-color-main)",
                            fontSize: "0.84rem",
                          }}
                        />
                        <button
                          type="button"
                          disabled={reviewingId === v.id}
                          onClick={() => handleReviewVerification(v.id, "APPROVED")}
                          style={{
                            padding: "9px 16px",
                            borderRadius: "8px",
                            border: "none",
                            backgroundColor: "#059669",
                            color: "#ffffff",
                            fontWeight: 700,
                            fontSize: "0.84rem",
                            cursor: reviewingId === v.id ? "wait" : "pointer",
                          }}
                        >
                          ✓ 승인
                        </button>
                        <button
                          type="button"
                          disabled={reviewingId === v.id}
                          onClick={() => handleReviewVerification(v.id, "REJECTED")}
                          style={{
                            padding: "9px 16px",
                            borderRadius: "8px",
                            border: "1px solid rgba(239, 68, 68, 0.3)",
                            backgroundColor: "rgba(239, 68, 68, 0.1)",
                            color: "var(--color-danger)",
                            fontWeight: 700,
                            fontSize: "0.84rem",
                            cursor: reviewingId === v.id ? "wait" : "pointer",
                          }}
                        >
                          ✕ 반려
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <>
            {/* 핵심 통계 지표 카드 */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                gap: "16px",
                marginBottom: "32px",
              }}
            >
              <div className="card" style={{ padding: "20px 24px" }}>
                <div style={{ fontSize: "0.85rem", color: "var(--color-text-desc)", fontWeight: 600 }}>
                  총 접수된 피드백
                </div>
                <div style={{ fontSize: "2rem", fontWeight: 800, color: "var(--color-text-main)", marginTop: "8px" }}>
                  {feedbacks.length}건
                </div>
              </div>
              <div className="card" style={{ padding: "20px 24px", borderColor: "rgba(245, 158, 11, 0.3)" }}>
                <div style={{ fontSize: "0.85rem", color: "#f59e0b", fontWeight: 600 }}>
                  검토 대기 중 (PENDING)
                </div>
                <div style={{ fontSize: "2rem", fontWeight: 800, color: "#f59e0b", marginTop: "8px" }}>
                  {pendingCount}건
                </div>
              </div>
              <div className="card" style={{ padding: "20px 24px", borderColor: "rgba(16, 185, 129, 0.3)" }}>
                <div style={{ fontSize: "0.85rem", color: "var(--color-success)", fontWeight: 600 }}>
                  처리 완료 (RESOLVED)
                </div>
                <div style={{ fontSize: "2rem", fontWeight: 800, color: "var(--color-success)", marginTop: "8px" }}>
                  {resolvedCount}건
                </div>
              </div>
            </div>

            {/* 필터 및 검색 바 */}
            <div
              className="card"
              style={{
                padding: "16px 20px",
                marginBottom: "24px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "12px",
              }}
            >
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {[
                  { id: "ALL", label: `전체 (${feedbacks.length})` },
                  { id: "PENDING", label: `대기 중 (${pendingCount})` },
                  { id: "RESOLVED", label: `완료됨 (${resolvedCount})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setStatusFilter(tab.id)}
                    style={{
                      padding: "8px 14px",
                      borderRadius: "8px",
                      border: "none",
                      backgroundColor:
                        statusFilter === tab.id ? "var(--color-primary)" : "var(--bg-color-main)",
                      color: statusFilter === tab.id ? "#ffffff" : "var(--color-text-sub)",
                      fontWeight: statusFilter === tab.id ? 700 : 500,
                      fontSize: "0.85rem",
                      cursor: "pointer",
                      transition: "all 0.2s",
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div style={{ minWidth: "250px" }}>
                <input
                  type="text"
                  placeholder="내용, 연락처, URL 검색..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "8px 14px",
                    borderRadius: "8px",
                    border: "1px solid var(--color-border)",
                    backgroundColor: "var(--bg-color-main)",
                    color: "var(--color-text-main)",
                    fontSize: "0.85rem",
                    outline: "none",
                    boxSizing: "border-box",
                  }}
                />
              </div>
            </div>

            {/* 피드백 리스트 */}
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              {filteredFeedbacks.length === 0 ? (
                <div
                  className="card"
                  style={{
                    padding: "60px 20px",
                    textAlign: "center",
                    color: "var(--color-text-desc)",
                  }}
                >
                  <div style={{ fontSize: "2.5rem", marginBottom: "12px" }}>📭</div>
                  <p style={{ margin: 0, fontSize: "1rem" }}>해당 조건의 피드백이 존재하지 않습니다.</p>
                </div>
              ) : (
                filteredFeedbacks.map((f) => {
                  const badge = getCategoryBadge(f.category);
                  const isResolved = f.status === "RESOLVED";
                  const safeHref = getSafeFeedbackHref(f.url);

                  return (
                    <div
                      key={f.id}
                      className="card"
                      style={{
                        padding: "24px",
                        display: "flex",
                        flexDirection: "column",
                        gap: "14px",
                        borderLeft: `5px solid ${isResolved ? "var(--color-success)" : "#f59e0b"}`,
                        transition: "all 0.2s",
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
                        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                          <span
                            style={{
                              backgroundColor: badge.bg,
                              color: badge.color,
                              padding: "4px 8px",
                              borderRadius: "6px",
                              fontSize: "0.78rem",
                              fontWeight: 700,
                            }}
                          >
                            {badge.label}
                          </span>
                          <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--color-text-desc)" }}>
                            #{f.id}
                          </span>
                          <span style={{ fontSize: "0.82rem", color: "var(--color-text-desc)" }}>
                            {new Date(f.createdAt).toLocaleString("ko-KR")}
                          </span>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          <button
                            onClick={() => handleUpdateStatus(f.id, f.status)}
                            style={{
                              padding: "6px 12px",
                              borderRadius: "8px",
                              fontSize: "0.8rem",
                              fontWeight: 700,
                              cursor: "pointer",
                              border: `1px solid ${
                                isResolved ? "rgba(16, 185, 129, 0.3)" : "rgba(245, 158, 11, 0.3)"
                              }`,
                              backgroundColor: isResolved
                                ? "rgba(16, 185, 129, 0.1)"
                                : "rgba(245, 158, 11, 0.1)",
                              color: isResolved ? "var(--color-success)" : "#f59e0b",
                            }}
                          >
                            {isResolved ? "✓ 완료됨" : "⚡ 대기 중"} (클릭 전환)
                          </button>
                          <button
                            onClick={() => handleDelete(f.id)}
                            style={{
                              padding: "6px 10px",
                              borderRadius: "8px",
                              fontSize: "0.8rem",
                              fontWeight: 600,
                              cursor: "pointer",
                              border: "1px solid var(--color-border)",
                              backgroundColor: "transparent",
                              color: "var(--color-text-desc)",
                            }}
                            title="피드백 삭제"
                          >
                            🗑️
                          </button>
                        </div>
                      </div>

                      <div
                        style={{
                          fontSize: "0.95rem",
                          lineHeight: 1.6,
                          color: "var(--color-text-main)",
                          whiteSpace: "pre-wrap",
                          wordBreak: "break-all",
                          backgroundColor: "var(--bg-color-main)",
                          padding: "16px",
                          borderRadius: "10px",
                          border: "1px solid var(--color-border)",
                        }}
                      >
                        {f.message}
                      </div>

                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: "16px",
                          fontSize: "0.82rem",
                          color: "var(--color-text-desc)",
                          borderTop: "1px solid var(--color-border)",
                          paddingTop: "12px",
                        }}
                      >
                        {f.userId && f.userId !== "anonymous" && (
                          <div>
                            <strong>작성자/연락처:</strong>{" "}
                            <span style={{ color: "var(--color-primary)", fontWeight: 600 }}>{f.userId}</span>
                          </div>
                        )}
                        {f.url && (
                          <div>
                            <strong>접수 위치:</strong>{" "}
                            {safeHref ? (
                              <a
                                href={safeHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{
                                  color: "var(--color-primary)",
                                  textDecoration: "underline",
                                  wordBreak: "break-all",
                                }}
                              >
                                {safeHref}
                              </a>
                            ) : (
                              <span style={{ wordBreak: "break-all" }}>{f.url}</span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
        </div>
      </div>
    </div>
  );
}
