import { NextRequest, NextResponse } from "next/server";
import { searchBusinesses } from "@/lib/db";
import { guardApiRequest } from "@/lib/apiBotGuard";

export async function GET(request: NextRequest) {
  const blocked = guardApiRequest(request, {
    bucket: "biz_search_suggest",
    maxRequests: 60,
    windowMs: 60_000,
    mode: "same-origin",
    rateLimitMessage: "자동완성 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.",
  });
  if (blocked) return blocked;

  const { searchParams } = new URL(request.url);
  const rawQuery = (searchParams.get("q") || searchParams.get("query") || "")
    .trim()
    .slice(0, 60);

  if (rawQuery.length < 2) {
    return NextResponse.json(
      { items: [] },
      {
        headers: {
          "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
        },
      }
    );
  }

  try {
    const cleanDigits = rawQuery.replace(/[^0-9]/g, "");
    const isNumericSearch =
      /^[0-9-\s]+$/.test(rawQuery) && (cleanDigits.length === 10 || cleanDigits.length === 13);
    const effectiveQuery = isNumericSearch ? cleanDigits : rawQuery;

    // 로컬 DB 인덱스만 조회 (외부 공공 API 호출 0건)
    const rows = await searchBusinesses(effectiveQuery, 8);
    const items = rows.map((row) => ({
      b_no: row.b_no,
      b_nm: row.b_nm,
      p_nm: row.p_nm || "",
      b_sector: row.b_sector || "",
      b_stt: row.bStt || "계속사업자",
      b_stt_cd: row.bSttCd || "01",
      market_board: row.marketBoard || null,
      employees: row.npsSbscrbNmps || 0,
    }));

    return NextResponse.json(
      { items },
      {
        headers: {
          "Cache-Control": "public, s-maxage=120, stale-while-revalidate=600",
        },
      }
    );
  } catch (err) {
    console.error("[Search Suggest] DB error:", err);
    return NextResponse.json(
      { items: [] },
      {
        status: 500,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
}
