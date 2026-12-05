"use client";

import React, { useEffect, useRef, useState } from "react";
import { vibrateDevice } from "@/lib/appBridge";

export interface CompareShareButtonProps {
  canonicalPath: string;
  nameA: string;
  nameB: string;
  fscSalaryA?: string | null;
  fscSalaryB?: string | null;
  npsSalaryA?: string | null;
  npsSalaryB?: string | null;
  tenureA?: string | null;
  tenureB?: string | null;
  employeesA?: number;
  employeesB?: number;
  revenueA?: string | null;
  revenueB?: string | null;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof window === "undefined") return false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    textarea.style.pointerEvents = "none";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export default function CompareShareButton({
  canonicalPath,
  nameA,
  nameB,
  fscSalaryA,
  fscSalaryB,
  npsSalaryA,
  npsSalaryB,
  tenureA,
  tenureB,
  employeesA = 0,
  employeesB = 0,
  revenueA,
  revenueB,
}: CompareShareButtonProps) {
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const showToast = (msg: string) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    setToastMessage(msg);
    timerRef.current = setTimeout(() => {
      setToastMessage(null);
      timerRef.current = null;
    }, 2500);
  };

  const getShareUrl = () => {
    if (typeof window === "undefined") {
      return `https://www.maumdata.com${canonicalPath}`;
    }
    return `${window.location.origin}${canonicalPath}`;
  };

  const handleShareLink = async () => {
    vibrateDevice(20);
    const shareUrl = getShareUrl();
    const copied = await copyTextToClipboard(shareUrl);
    if (copied) {
      showToast("비교 링크가 복사되었습니다.");
    } else {
      showToast("링크 복사에 실패했습니다.");
    }
  };

  const handleCopySummary = async () => {
    vibrateDevice(20);
    const shareUrl = getShareUrl();
    const lines: string[] = [`⚖️ ${nameA} vs ${nameB} 실데이터 비교 (마음데이타)`];

    if (fscSalaryA || fscSalaryB) {
      lines.push(
        `• 금융위 공시 평균급여: ${nameA} ${fscSalaryA || "미공시"} vs ${nameB} ${fscSalaryB || "미공시"}`
      );
    } else if (npsSalaryA || npsSalaryB) {
      lines.push(
        `• 추정 평균연봉(국민연금): ${nameA} ${npsSalaryA || "미제공"} vs ${nameB} ${npsSalaryB || "미제공"}`
      );
    }

    if (tenureA || tenureB) {
      lines.push(
        `• 평균 근속연수: ${nameA} ${tenureA || "미공시"} vs ${nameB} ${tenureB || "미공시"}`
      );
    }

    if (employeesA > 0 || employeesB > 0) {
      const empAText = employeesA > 0 ? `${employeesA.toLocaleString("ko-KR")}명` : "미연동";
      const empBText = employeesB > 0 ? `${employeesB.toLocaleString("ko-KR")}명` : "미연동";
      lines.push(`• 상시 임직원: ${nameA} ${empAText} vs ${nameB} ${empBText}`);
    }

    if (revenueA || revenueB) {
      lines.push(
        `• 최근 결산 매출: ${nameA} ${revenueA || "미공시"} vs ${nameB} ${revenueB || "미공시"}`
      );
    }

    lines.push(`🔗 ${shareUrl}`);

    const copied = await copyTextToClipboard(lines.join("\n"));
    if (copied) {
      showToast("비교 요약이 클립보드에 복사되었습니다.");
    } else {
      showToast("요약 복사에 실패했습니다.");
    }
  };

  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: "8px",
      }}
    >
      <button
        type="button"
        onClick={handleShareLink}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "5px",
          padding: "7px 13px",
          borderRadius: "10px",
          border: "1px solid var(--color-border)",
          backgroundColor: "var(--bg-color-card)",
          color: "var(--color-text-main)",
          fontSize: "0.81rem",
          fontWeight: 700,
          cursor: "pointer",
        }}
      >
        🔗 비교 링크 공유
      </button>

      <button
        type="button"
        onClick={handleCopySummary}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "5px",
          padding: "7px 13px",
          borderRadius: "10px",
          border: "1px solid var(--color-primary)",
          backgroundColor: "var(--color-primary-light)",
          color: "var(--color-primary)",
          fontSize: "0.81rem",
          fontWeight: 800,
          cursor: "pointer",
        }}
      >
        📋 비교 요약 복사
      </button>

      {toastMessage && (
        <span
          role="status"
          aria-live="polite"
          style={{
            display: "inline-flex",
            alignItems: "center",
            padding: "5px 11px",
            borderRadius: "999px",
            backgroundColor: "rgba(16, 185, 129, 0.14)",
            border: "1px solid rgba(16, 185, 129, 0.35)",
            color: "#059669",
            fontSize: "0.78rem",
            fontWeight: 700,
          }}
        >
          ✓ {toastMessage}
        </span>
      )}
    </div>
  );
}
