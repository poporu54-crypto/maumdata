"use client";

import React from "react";
import type { SafeHomepageUrlItem } from "@/lib/bizStatusHelpers";

interface ExternalHomepageButtonProps {
  items: SafeHomepageUrlItem[];
}

/**
 * 검색엔진 크롤러의 외부 <a href> 백링크(PageRank 유출) 없이
 * 사용자가 클릭할 때만 새 창(noopener,noreferrer)으로 공식 홈페이지를 열어주는 버튼 컴포넌트입니다.
 */
export default function ExternalHomepageButton({
  items,
}: ExternalHomepageButtonProps) {
  if (!items || items.length === 0) return null;

  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: "6px",
        justifyContent: "flex-end",
        maxWidth: "360px",
        textAlign: "right",
      }}
    >
      {items.map((item, idx) => (
        <React.Fragment key={item.href}>
          <button
            type="button"
            onClick={() => {
              if (/^https?:\/\//i.test(item.href)) {
                window.open(item.href, "_blank", "noopener,noreferrer");
              }
            }}
            aria-label={`${item.display} 외부 웹사이트 새 창에서 열기`}
            title="외부 공식 웹사이트 열기 (새 창)"
            style={{
              background: "none",
              border: "none",
              padding: 0,
              margin: 0,
              cursor: "pointer",
              font: "inherit",
              fontWeight: 700,
              color: "var(--color-primary)",
              textDecoration: "underline",
              textUnderlineOffset: "2px",
              wordBreak: "break-all",
              textAlign: "right",
            }}
          >
            {item.display} ↗
          </button>
          {idx < items.length - 1 && (
            <span style={{ color: "var(--color-text-desc)" }}>,</span>
          )}
        </React.Fragment>
      ))}
    </div>
  );
}
