"use client";

import React, { useEffect, useRef, useState } from "react";

export default function AdBanner() {
  const insRef = useRef<HTMLModElement>(null);
  const pushedRef = useRef(false);
  const [isUnfilled, setIsUnfilled] = useState(false);
  const [isFilled, setIsFilled] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const insEl = insRef.current;
    if (!insEl) return;

    const checkStatus = () => {
      const adStatus = insEl.getAttribute("data-ad-status");
      if (adStatus === "unfilled") {
        setIsUnfilled(true);
        return true;
      }
      if (adStatus === "filled") {
        setIsFilled(true);
        return true;
      }
      return false;
    };

    if (checkStatus()) return;

    const observer = new MutationObserver(() => {
      checkStatus();
    });
    observer.observe(insEl, { attributes: true, attributeFilter: ["data-ad-status"] });

    if (!pushedRef.current && !insEl.getAttribute("data-adsbygoogle-status")) {
      pushedRef.current = true;
      try {
        ((window as unknown as { adsbygoogle?: unknown[] }).adsbygoogle =
          (window as unknown as { adsbygoogle?: unknown[] }).adsbygoogle || []).push({});
      } catch {
        setIsUnfilled(true);
        observer.disconnect();
        return;
      }
    }

    // 애드블록·네트워크 차단 등으로 애드센스 스크립트가 응답하지 않으면 빈 박스를 깔끔하게 접음
    const fallbackTimer = window.setTimeout(() => {
      const currentStatus = insEl.getAttribute("data-ad-status");
      const hasIframe = Boolean(insEl.querySelector("iframe"));
      if (currentStatus === "unfilled" || (currentStatus !== "filled" && !hasIframe)) {
        setIsUnfilled(true);
      } else if (currentStatus === "filled" || hasIframe) {
        setIsFilled(true);
      }
    }, 3000);

    return () => {
      window.clearTimeout(fallbackTimer);
      observer.disconnect();
    };
  }, []);

  if (isUnfilled) {
    return null;
  }

  return (
    <div
      className="ad-wrapper ad-container no-print"
      style={{
        margin: isFilled ? "24px 0" : "0",
        padding: 0,
        textAlign: "center",
        width: "100%",
        maxWidth: "100%",
        minWidth: 0,
        maxHeight: isFilled ? "none" : "0px",
        opacity: isFilled ? 1 : 0,
        pointerEvents: isFilled ? "auto" : "none",
        backgroundColor: "transparent",
        overflow: "hidden",
        boxSizing: "border-box",
        position: "relative",
        zIndex: 1,
        isolation: "isolate",
        minHeight: 0,
        transition: "opacity 0.2s ease",
      }}
    >
      <ins
        ref={insRef}
        className="adsbygoogle"
        style={{
          display: "block",
          width: "100%",
          maxWidth: "100%",
          minWidth: 0,
          backgroundColor: "transparent",
          overflow: "hidden",
          boxSizing: "border-box",
        }}
        data-ad-client="ca-pub-3713361723411048"
        data-ad-slot="2095684443"
        data-ad-format="horizontal"
        data-full-width-responsive="true"
      />
    </div>
  );
}
