import { NextResponse, NextRequest } from "next/server";
import { searchCorpOutline } from "@/lib/corpApi";
import { searchBusinesses } from "@/lib/db";
import { buildExtensionCorsHeaders, guardApiRequest } from "@/lib/apiBotGuard";
import { consumeExternalApiBudget } from "@/lib/externalApiBudget";
import { isAdminRequest } from "@/lib/sessionAuth";

export async function GET(request: NextRequest) {
  const corsHeaders = buildExtensionCorsHeaders(request);
  const blocked = guardApiRequest(request, {
    bucket: "ext_biz_search",
    maxRequests: 45,
    windowMs: 60_000,
    mode: "extension",
    corsHeaders,
    rateLimitMessage: "검색 요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.",
  });
  if (blocked) return blocked;

  const { searchParams } = new URL(request.url);
  const searchQuery = (searchParams.get("query") || searchParams.get("q") || "").trim().slice(0, 80);

  if (searchQuery.length < 2) {
    return NextResponse.json(
      { error: "검색어는 2글자 이상 입력해 주세요." },
      {
        status: 400,
        headers: corsHeaders,
      }
    );
  }

  try {
    let localMatches: any[] = [];
    try {
      const list = await searchBusinesses(searchQuery);
      localMatches = list.map((item: any) => ({
        b_no: item.b_no,
        b_nm: item.b_nm,
        p_nm: item.p_nm,
        b_adr: item.b_adr || "-",
        b_sector: item.b_sector || "-",
        dataSource: "local",
        is_sme: item.is_sme || "소상공인",
        listing_status: item.listing_status || "비상장"
      }));
    } catch (err) {
      console.error("Local DB Search failed for extension:", err);
    }

    let publicMatches: any[] = [];
    let externalBudgetExhausted = false;
    if (localMatches.length === 0) {
      const allowLiveFsc =
        isAdminRequest(request) ||
        consumeExternalApiBudget("ext_search_fsc_fallback", {
          maxPerMinute: 35,
          maxPerHour: 500,
        }).allowed;

      if (!allowLiveFsc) {
        externalBudgetExhausted = true;
        console.warn("[Extension Search] Global FSC fallback budget exhausted; returning local results only.");
      } else {
        try {
          const publicList = await searchCorpOutline(searchQuery);
          publicMatches = publicList.map((item) => ({
            b_no: item.bizrNo ? item.bizrNo.replace(/[^0-9]/g, "") : "",
            b_nm: item.corpNm || "-",
            p_nm: item.enpRprFnm || "-",
            b_adr: item.enpBsadr || "-",
            b_sector: item.enpIndyNm || "-",
            dataSource: "public",
            is_sme: item.enpEntprScaleNm || "일반기업",
            listing_status:
              item.enpKoseYn === "Y"
                ? "코스피 상장"
                : item.enpKosdaqYn === "Y"
                  ? "코스닥 상장"
                  : item.enpKonexYn === "Y"
                    ? "코넥스 상장"
                    : "비상장",
          }));
        } catch (err) {
          console.error("Public API Search failed for extension:", err);
        }
      }
    }

    // 병합 및 중복제거
    const mergeMap = new Map<string, any>();
    localMatches.forEach(item => {
      const key = item.b_no.replace(/[^0-9]/g, "");
      if (key && key.length === 10) {
        mergeMap.set(key, item);
      }
    });

    publicMatches.forEach(item => {
      const key = item.b_no.replace(/[^0-9]/g, "");
      if (key && key.length === 10 && !mergeMap.has(key)) {
        mergeMap.set(key, item);
      }
    });

    const results = Array.from(mergeMap.values());

    return NextResponse.json(results, {
      headers: {
        ...corsHeaders,
        "Cache-Control": externalBudgetExhausted
          ? "private, no-store"
          : "public, s-maxage=120, stale-while-revalidate=600",
      }
    });
  } catch (error: unknown) {
    console.error("Extension Search Error:", error);
    return NextResponse.json(
      { error: "검색 중 오류가 발생했습니다." },
      {
        status: 500,
        headers: corsHeaders,
      }
    );
  }
}

// OPTIONS 요청 핸들링 (Preflight 대응)
export async function OPTIONS(request: NextRequest) {
  return new NextResponse(null, {
    status: 200,
    headers: buildExtensionCorsHeaders(request),
  });
}
