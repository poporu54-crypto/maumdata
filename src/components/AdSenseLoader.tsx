"use client";

import { useEffect } from "react";

const ADSENSE_SCRIPT_SRC =
  "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-3713361723411048";

/**
 * React 하이드레이션 완료 후 애드센스 스크립트를 <head>에 1회 비동기 주입합니다.
 * - Pre-hydration DOM 변조로 인한 React #418 하이드레이션 불일치 방지
 * - Next.js <Script>의 data-nscript 경고 제거
 * - localhost/127.0.0.1 로컬 개발 환경에서는 불필요한 외부 광고 요청 차단
 */
export default function AdSenseLoader() {
  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;

    const host = window.location.hostname;
    if (host === "localhost" || host === "127.0.0.1" || host === "::1") {
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]'
    );
    if (existing) return;

    const script = document.createElement("script");
    script.async = true;
    script.src = ADSENSE_SCRIPT_SRC;
    script.crossOrigin = "anonymous";
    document.head.appendChild(script);
  }, []);

  return null;
}
