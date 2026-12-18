"use client";

import React, { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import type { FeedbackCategory } from "./FeedbackModal";

const FeedbackModal = dynamic(() => import("./FeedbackModal"), {
  ssr: false,
});

const VALID_CATEGORIES = new Set<FeedbackCategory>(["suggestion", "bug", "data_error", "inquiry"]);

/**
 * Cloudflare Email Address Obfuscation이 SSR HTML의 `mailto:`·이메일 문자열을
 * `/cdn-cgi/l/email-protection`으로 치환해 React 하이드레이션 불일치(#418)를 유발하는 것을 원천 방지합니다.
 */
export function SafeMailtoLink({
  user,
  domain,
  prefix = "",
  className,
  style,
}: {
  user: string;
  domain: string;
  prefix?: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const [href, setHref] = useState("#contact-email");

  useEffect(() => {
    setHref(`mailto:${user}@${domain}`);
  }, [user, domain]);

  return (
    <a
      href={href}
      className={className}
      style={style}
      onClick={(e) => {
        if (href === "#contact-email") {
          e.preventDefault();
          window.location.href = `mailto:${user}@${domain}`;
        }
      }}
    >
      {prefix}
      <span>{user}</span>
      <span>{"@"}</span>
      <span>{domain}</span>
    </a>
  );
}

export default function FeedbackFloatingTrigger() {
  const [isOpen, setIsOpen] = useState(false);
  const [initialCategory, setInitialCategory] = useState<FeedbackCategory>("suggestion");
  const [sourceTag, setSourceTag] = useState("");

  useEffect(() => {
    const handleOpenEvent = () => {
      setInitialCategory("suggestion");
      setSourceTag("");
      setIsOpen(true);
    };
    window.addEventListener("maumdata-open-feedback", handleOpenEvent);

    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("feedback") === "1") {
        const src = (params.get("source") || "").trim().slice(0, 40);
        const cat = (params.get("category") || "").trim() as FeedbackCategory;
        setSourceTag(src);
        setInitialCategory(VALID_CATEGORIES.has(cat) ? cat : "suggestion");
        setIsOpen(true);

        params.delete("feedback");
        params.delete("source");
        params.delete("category");
        const remaining = params.toString();
        const nextUrl = `${window.location.pathname}${remaining ? `?${remaining}` : ""}${window.location.hash}`;
        window.history.replaceState(null, "", nextUrl);
      }
    } catch {
      // ignore
    }

    return () => window.removeEventListener("maumdata-open-feedback", handleOpenEvent);
  }, []);

  return (
    <>
      <button
        type="button"
        className="feedback-floating-btn no-print"
        onClick={() => setIsOpen(true)}
        aria-label="사용자 의견 보내기"
        style={{
          position: "fixed",
          bottom: "16px",
          right: "16px",
          backgroundColor: "var(--bg-color-card)",
          color: "var(--color-primary)",
          border: "1px solid var(--color-border)",
          boxShadow: "0 8px 24px rgba(0, 0, 0, 0.2)",
          padding: "8px 14px",
          borderRadius: "30px",
          fontSize: "0.8rem",
          fontWeight: 700,
          display: "flex",
          alignItems: "center",
          gap: "6px",
          cursor: "pointer",
          zIndex: 900,
          transition: "all 0.2s ease-in-out",
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.transform = "translateY(-3px)";
          e.currentTarget.style.boxShadow = "0 12px 28px rgba(49, 130, 246, 0.25)";
          e.currentTarget.style.borderColor = "var(--color-primary)";
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.transform = "translateY(0)";
          e.currentTarget.style.boxShadow = "0 8px 24px rgba(0, 0, 0, 0.2)";
          e.currentTarget.style.borderColor = "var(--color-border)";
        }}
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
        <span>피드백</span>
      </button>

      {isOpen && (
        <FeedbackModal
          isOpen={isOpen}
          onClose={() => {
            setIsOpen(false);
            setSourceTag("");
          }}
          initialCategory={initialCategory}
          sourceTag={sourceTag}
        />
      )}
    </>
  );
}
