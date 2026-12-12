import { headers } from "next/headers";

const BOT_OR_PREVIEW_UA_REGEX =
  /bot|crawl|spider|slurp|yeti|kakaotalk-scrap|facebookexternalhit|preview|lighthouse|headlesschrome|whatsapp|telegrambot|discordbot|slackbot|gptbot|oai-searchbot|claudebot|perplexity|amazonbot|applebot|bytespider|petalbot|semrush|ahrefs|mj12|curl\/|wget\/|python-|httpx|axios\/|go-http-client/i;

/**
 * 현재 요청이 브라우저/Next.js 라우터의 백그라운드 프리패치 요청 또는 봇/크롤러/미리보기 요청인지 판별합니다.
 * 무거운 DB/API 모듈 의존성을 배제한 초경량 유틸리티로, 검색/조회 라우트의 서버리스 번들 비대화를 방지합니다.
 */
export async function isPrefetchRequest(): Promise<boolean> {
  try {
    const hdrs = await headers();
    const routerPrefetch = hdrs.get("next-router-prefetch");
    const middlewarePrefetch = hdrs.get("x-middleware-prefetch");
    const purpose = (hdrs.get("purpose") || "").toLowerCase();
    const secPurpose = (hdrs.get("sec-purpose") || "").toLowerCase();
    const moz = (hdrs.get("x-moz") || "").toLowerCase();
    const userAgent = hdrs.get("user-agent") || "";

    return (
      routerPrefetch === "1" ||
      middlewarePrefetch === "1" ||
      purpose.includes("prefetch") ||
      secPurpose.includes("prefetch") ||
      moz === "prefetch" ||
      BOT_OR_PREVIEW_UA_REGEX.test(userAgent)
    );
  } catch {
    return false;
  }
}

export const isBotOrPrefetchRequest = isPrefetchRequest;
