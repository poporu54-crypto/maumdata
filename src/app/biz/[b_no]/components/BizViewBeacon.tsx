"use client";

import { useEffect } from "react";
import { notifyAppAhaMoment } from "@/lib/appBridge";

interface BizViewBeaconProps {
  bNo: string;
  enabled: boolean;
}

/**
 * 1시간 ISR 정적 캐싱된 `/biz/[b_no]` 페이지에서 실제 사용자 브라우저 진입 시에만
 * 세션당 1회 조회수 기록 및 만료(stale) 공공데이터 백그라운드 보강 비콘을 발사합니다.
 */
export default function BizViewBeacon({ bNo, enabled }: BizViewBeaconProps) {
  useEffect(() => {
    if (!enabled || !bNo || bNo.length !== 10) return;

    const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
    if (
      /googlebot|google-inspectiontool|adsbot-google|apis-google|mediapartners-google|bingbot|yeti|naverbot|daumoa|duckduckbot|applebot|slurp|yandex|crawler|spider|bot\b/i.test(
        ua
      )
    ) {
      return;
    }

    const cancelReviewSignal = notifyAppAhaMoment("biz_detail", 2500);

    const storageKey = `md_biz_view_${bNo}`;
    let alreadyTracked = false;
    try {
      if (window.sessionStorage.getItem(storageKey)) {
        alreadyTracked = true;
      } else {
        window.sessionStorage.setItem(storageKey, "1");
      }
    } catch {
      // 시크릿 모드 등으로 sessionStorage 접근 불가 시에도 마운트당 1회 비콘 전송
    }

    if (!alreadyTracked) {
      fetch(`/api/biz/${bNo}/view`, {
        method: "POST",
        keepalive: true,
      }).catch(() => {});
    }

    return () => cancelReviewSignal();
  }, [bNo, enabled]);

  return null;
}
