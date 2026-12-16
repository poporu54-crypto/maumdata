"use client";

import React, { useState } from "react";
import { ContractUser } from "@/lib/contractStorage";
import {
  startSocialLogin,
  useAppModalBack,
  isAppEnvironment,
  isIOSAppEnvironment,
} from "@/lib/appBridge";

interface ContractAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (user: ContractUser) => void;
}

function isInAppMessengerWebView(): boolean {
  if (typeof navigator === "undefined") return false;
  return /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line|DaumApps/i.test(navigator.userAgent);
}

export default function ContractAuthModal({
  isOpen,
  onClose,
}: ContractAuthModalProps) {
  const [errorMsg, setErrorMsg] = useState("");

  useAppModalBack(isOpen, onClose);

  if (!isOpen) return null;

  const handleSocialLogin = (provider: "kakao" | "google" | "naver") => {
    setErrorMsg("");

    if (isAppEnvironment()) {
      startSocialLogin(provider);
      return;
    }

    const currentPath =
      typeof window !== "undefined"
        ? `${window.location.pathname}${window.location.search}`
        : "/contracts";

    // 카카오톡·네이버·인스타그램 인앱 브라우저 내 Google 403 disallowed_useragent 방어
    if (provider === "google" && isInAppMessengerWebView()) {
      const ua = navigator.userAgent || "";
      if (/Android/i.test(ua)) {
        const target = `${window.location.origin}/api/auth/google?returnTo=${encodeURIComponent(
          currentPath
        )}`;
        const hostAndPath = target.replace(/^https?:\/\//, "");
        const scheme = target.startsWith("https") ? "https" : "http";
        window.location.href = `intent://${hostAndPath}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(
          target
        )};end`;
        return;
      }
      setErrorMsg(
        "카카오톡·인앱 브라우저에서는 Google 보안 정책상 구글 로그인이 차단됩니다. 위의 [카카오] 또는 [네이버] 1초 시작하기를 이용해 주세요."
      );
      return;
    }

    window.location.href = `/api/auth/${provider}?returnTo=${encodeURIComponent(currentPath)}`;
  };

  // Apple App Store 가이드라인 4.8 준수: iOS 네이티브 앱에서는 당사 자체 보안 이메일 인증을 기본 제공
  const hideThirdPartyOAuthOnIOS = isIOSAppEnvironment();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="내 계약 보관함 로그인"
      onClick={onClose}
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(15, 23, 42, 0.75)",
        backdropFilter: "blur(6px)",
        zIndex: 10000,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: "var(--bg-color-card)",
          border: "1px solid var(--color-border)",
          width: "100%",
          maxWidth: "440px",
          borderRadius: "22px",
          padding: "26px 22px",
          boxShadow: "0 20px 50px rgba(0,0,0,0.35)",
          display: "flex",
          flexDirection: "column",
          gap: "16px",
          maxHeight: "90vh",
          overflowY: "auto",
        }}
      >
        {/* 헤더 */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <span
              style={{
                fontSize: "0.75rem",
                fontWeight: 800,
                color: "var(--color-primary)",
                backgroundColor: "var(--color-primary-light)",
                padding: "3px 8px",
                borderRadius: "6px",
              }}
            >
              영구 클라우드 보관함
            </span>
            <h3 style={{ margin: "8px 0 0 0", fontSize: "1.28rem", fontWeight: 800, color: "var(--color-text-main)" }}>
              내 계약 보관함 로그인
            </h3>
            <p style={{ margin: "4px 0 0 0", fontSize: "0.82rem", color: "var(--color-text-sub)", lineHeight: 1.4 }}>
              한 번 로그인해 두면 파일을 따로 다운받지 않아도 내가 지우기 전까지 모든 계약서가 영구 보관됩니다.
            </p>
          </div>
          <button
            onClick={onClose}
            type="button"
            aria-label="로그인 창 닫기"
            style={{
              background: "none",
              border: "none",
              fontSize: "1.4rem",
              cursor: "pointer",
              color: "var(--color-text-desc)",
              padding: "4px",
            }}
          >
            ✕
          </button>
        </div>

        {/* 소셜 로그인 버튼 */}
        {!hideThirdPartyOAuthOnIOS ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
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
              padding: "14px",
              borderRadius: "12px",
              backgroundColor: "var(--bg-color-main)",
              border: "1px solid var(--color-border)",
              fontSize: "0.82rem",
              color: "var(--color-text-sub)",
              lineHeight: 1.55,
            }}
          >
            iOS 앱에서는 로그인 없이 모든 무료 기업 조회·서식 작성을 이용할 수 있으며, 영구 계약 보관함 로그인은 웹(<code style={{ color: "var(--color-primary)" }}>maumdata.com</code>)에서 공식 소셜 로그인으로 지원됩니다.
          </div>
        )}

        {errorMsg && (
          <div style={{ fontSize: "0.8rem", color: "var(--color-danger)", fontWeight: 600, lineHeight: 1.45 }}>
            ⚠️ {errorMsg}
          </div>
        )}

        <div
          style={{
            fontSize: "0.75rem",
            color: "var(--color-text-desc)",
            lineHeight: 1.5,
            backgroundColor: "var(--bg-color-main)",
            border: "1px solid var(--color-border)",
            borderRadius: "12px",
            padding: "11px 12px",
          }}
        >
          🔒 마음데이타는 비밀번호를 서버에 저장하지 않으며, 공식 소셜 OAuth 보안 인증과 HttpOnly 서명 세션으로 본인 계약서만 안전하게 보호합니다.
        </div>
      </div>
    </div>
  );
}
