import { NextRequest, NextResponse } from "next/server";
import { getAllTemplateSummariesServer } from "@/lib/formSummaries";
import { matchesTagRule } from "@/lib/tagRules";
import { guardApiRequest } from "@/lib/apiBotGuard";

const CACHE_HEADERS = {
  "Cache-Control": "public, s-maxage=600, stale-while-revalidate=3600",
};

const MAX_PARAM_LEN = 80;
const MAX_LIMIT = 100;
const MAX_OFFSET = 1500;

// 서식 카탈로그 경량 검색·필터·페이지네이션 API (10분 서버 메모리 캐시 + CDN 캐시)
export async function GET(request: NextRequest) {
  const blocked = guardApiRequest(request, {
    bucket: "form_search",
    maxRequests: 60,
    windowMs: 60_000,
    mode: "public-read",
  });
  if (blocked) return blocked;

  try {
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") || "").trim().slice(0, MAX_PARAM_LEN);
    const rawTag = (searchParams.get("tag") || "").trim().slice(0, MAX_PARAM_LEN);
    const rawCategory = (searchParams.get("category") || "").trim().slice(0, MAX_PARAM_LEN);
    const sortParam = searchParams.get("sort") === "alpha" ? "alpha" : "popular";
    const tag = rawTag || null;
    const category = rawCategory || null;
    const rawOffset = searchParams.get("offset");
    const rawPage = searchParams.get("page");
    const hasPagination = rawOffset !== null || rawPage !== null;

    // 파라미터 미지정 시 전체 테이블 JSON 풀덤프 원천 차단
    if (!q && !tag && !category && !hasPagination && sortParam === "popular") {
      return NextResponse.json(
        {
          success: true,
          data: [],
          total: 0,
          hasMore: false,
        },
        { headers: CACHE_HEADERS }
      );
    }

    const parsedLimit = Number(searchParams.get("limit"));
    const limit = Number.isFinite(parsedLimit)
      ? Math.min(MAX_LIMIT, Math.max(1, Math.floor(parsedLimit)))
      : 60;

    let offset = 0;
    if (rawOffset !== null) {
      const parsedOffset = Number(rawOffset);
      offset = Number.isFinite(parsedOffset)
        ? Math.min(MAX_OFFSET, Math.max(0, Math.floor(parsedOffset)))
        : 0;
    } else if (rawPage !== null) {
      const parsedPage = Number(rawPage);
      const safePage = Number.isFinite(parsedPage) ? Math.max(1, Math.floor(parsedPage)) : 1;
      offset = Math.min(MAX_OFFSET, (safePage - 1) * limit);
    }

    const allSummaries = await getAllTemplateSummariesServer();
    const qLower = q.toLowerCase();

    const filtered = allSummaries.filter((tpl) => {
      if (category && tpl.category !== category) return false;
      if (tag && !matchesTagRule(tpl, tag)) return false;
      if (qLower) {
        const hit =
          tpl.title.toLowerCase().includes(qLower) ||
          tpl.desc.toLowerCase().includes(qLower) ||
          tpl.tags.some((t) => t.toLowerCase().includes(qLower));
        if (!hit) return false;
      }
      return true;
    });

    const sorted =
      sortParam === "alpha"
        ? [...filtered].sort((a, b) => a.title.localeCompare(b.title, "ko"))
        : filtered;

    const data = sorted.slice(offset, offset + limit);
    const hasMore = offset + data.length < sorted.length;

    return NextResponse.json(
      {
        success: true,
        data,
        total: sorted.length,
        offset,
        limit,
        hasMore,
      },
      { headers: CACHE_HEADERS }
    );
  } catch (err: unknown) {
    console.error("API Search Templates Error:", err);
    return NextResponse.json(
      { success: false, error: "서식 목록을 불러오는 중 서버 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}
