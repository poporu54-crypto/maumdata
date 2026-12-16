"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";

export interface BizQuickActionsProps {
  bNo: string;
  formattedBNo: string;
  companyName: string;
  representative?: string | null;
  bStt?: string | null;
  taxType?: string | null;
  address?: string | null;
  sector?: string | null;
}

const PLACEHOLDER_TOKENS = new Set([
  "",
  "-",
  "정보 없음",
  "주소 정보 없음",
  "소재지 정보 없음",
  "주소 정보 없음 (공시 비대상)",
  "상호 정보 없음",
  "상호 미등록 사업자",
  "미등록 업종",
  "미등록업종",
  "불러오는 중...",
  "정보 조회 중...",
  "BIZ_NO미존재사업장",
]);

function cleanField(val?: string | null): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  if (!trimmed || PLACEHOLDER_TOKENS.has(trimmed)) return null;
  return trimmed;
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below for restricted webviews or older browsers
  }

  try {
    if (typeof document === "undefined") return false;
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export default function BizQuickActions({
  bNo,
  formattedBNo,
  companyName,
  representative,
  bStt,
  taxType,
  address,
  sector,
}: BizQuickActionsProps) {
  const [copiedInfo, setCopiedInfo] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const infoTimerRef = useRef<number | null>(null);
  const linkTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (infoTimerRef.current) window.clearTimeout(infoTimerRef.current);
      if (linkTimerRef.current) window.clearTimeout(linkTimerRef.current);
    };
  }, []);

  const validName = cleanField(companyName);
  const canonicalUrl = `https://www.maumdata.com/biz/${bNo}`;
  const compareHref = validName
    ? `/compare?a=${bNo}&nameA=${encodeURIComponent(validName)}`
    : `/compare?a=${bNo}`;

  const handleCopyInfo = async () => {
    const lines: string[] = [];
    if (validName) lines.push(`[${validName}]`);
    lines.push(`사업자번호: ${formattedBNo}`);

    const rep = cleanField(representative);
    if (rep) lines.push(`대표자: ${rep}`);

    const stt = cleanField(bStt);
    if (stt) lines.push(`상태: ${stt}`);

    const tax = cleanField(taxType);
    if (tax) lines.push(`과세유형: ${tax}`);

    const sec = cleanField(sector);
    if (sec) lines.push(`업종: ${sec}`);

    const adr = cleanField(address);
    if (adr) lines.push(`주소: ${adr}`);

    const ok = await copyTextSafe(lines.join("\n"));
    if (!ok) return;

    setCopiedInfo(true);
    if (infoTimerRef.current) window.clearTimeout(infoTimerRef.current);
    infoTimerRef.current = window.setTimeout(() => {
      setCopiedInfo(false);
      infoTimerRef.current = null;
    }, 2500);
  };

  const handlePrintReport = () => {
    if (typeof window !== "undefined") {
      window.print();
    }
  };

  const triggerLinkCopiedToast = () => {
    setCopiedLink(true);
    if (linkTimerRef.current) window.clearTimeout(linkTimerRef.current);
    linkTimerRef.current = window.setTimeout(() => {
      setCopiedLink(false);
      linkTimerRef.current = null;
    }, 2500);
  };

  const handleShareLink = async () => {
    const isMobile =
      typeof navigator !== "undefined" &&
      (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
        (typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches));

    if (isMobile && typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: validName ? `${validName} (${formattedBNo}) 기업정보 | 마음데이타` : `사업자 ${formattedBNo} | 마음데이타`,
          text: validName
            ? `${validName} 사업자 상태·재무·고용 실사 리포트`
            : `사업자등록번호 ${formattedBNo} 실사 리포트`,
          url: canonicalUrl,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        // Native share failed -> fallback to clipboard copy
      }
    }

    const ok = await copyTextSafe(canonicalUrl);
    if (ok) {
      triggerLinkCopiedToast();
    }
  };

  return (
    <div
      className="no-print biz-quick-actions"
      role="toolbar"
      aria-label="B2B 기업 실사 빠른 도구"
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: "8px",
        paddingTop: "14px",
        borderTop: "1px solid var(--color-border)",
      }}
    >
      <button
        type="button"
        onClick={handleCopyInfo}
        className={`biz-quick-action-btn${copiedInfo ? " is-done" : ""}`}
        aria-label="사업자 기본 정보 클립보드 복사"
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
          {copiedInfo ? (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </svg>
          )}
          <span>{copiedInfo ? "복사 완료" : "사업자정보 복사"}</span>
        </span>
      </button>

      <button
        type="button"
        onClick={handlePrintReport}
        className="biz-quick-action-btn"
        aria-label="A4 기업 실사 리포트 인쇄 또는 PDF 저장"
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polyline points="6 9 6 2 18 2 18 9" />
            <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
            <rect x="6" y="14" width="12" height="8" />
          </svg>
          <span>A4 리포트 인쇄·PDF</span>
        </span>
      </button>

      <button
        type="button"
        onClick={handleShareLink}
        className={`biz-quick-action-btn${copiedLink ? " is-done" : ""}`}
        aria-label="기업 상세 페이지 링크 공유"
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
          {copiedLink ? (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
              <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
            </svg>
          )}
          <span>{copiedLink ? "링크 복사됨" : "링크 공유"}</span>
        </span>
      </button>

      <Link
        href={compareHref}
        prefetch={false}
        rel="nofollow"
        className="biz-quick-action-btn biz-quick-action-primary"
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" />
            <path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" />
            <path d="M7 21h10" />
            <path d="M12 3v18" />
            <path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2" />
          </svg>
          <span>1:1 비교</span>
        </span>
      </Link>

      <span className="sr-only" role="status" aria-live="polite">
        {copiedInfo ? "사업자 정보가 클립보드에 복사되었습니다." : copiedLink ? "기업 페이지 링크가 복사되었습니다." : ""}
      </span>
    </div>
  );
}
