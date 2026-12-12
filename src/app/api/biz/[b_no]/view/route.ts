import { NextRequest, NextResponse, after } from "next/server";
import { guardApiRequest } from "@/lib/apiBotGuard";
import { validateBizrNo } from "@/lib/bizValidation";
import { recordBusinessView } from "@/lib/db";
import { triggerBackgroundBizMaintenance } from "@/app/biz/[b_no]/utils/dataLoader";
import { consumeExternalApiBudget } from "@/lib/externalApiBudget";
import { checkRateLimit, getClientIp, isAdminRequest } from "@/lib/sessionAuth";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ b_no: string }> }
) {
  const blocked = guardApiRequest(request, {
    bucket: "biz_view_beacon",
    maxRequests: 20,
    windowMs: 60_000,
    mode: "same-origin",
    rateLimitMessage: "조회 기록 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.",
  });
  if (blocked) return blocked;

  const resolvedParams = await params;
  const cleanBNo = String(resolvedParams?.b_no || "").replace(/[^0-9]/g, "");

  if (cleanBNo.length !== 10 || !validateBizrNo(cleanBNo)) {
    return NextResponse.json(
      { ok: false, error: "유효하지 않은 사업자등록번호입니다." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const isAdmin = isAdminRequest(request);
  if (!isAdmin) {
    // 동일 IP의 동일 사업자 반복 조회수 부풀리기 차단 (10분 중복 무시)
    const ip = getClientIp(request);
    const dedup = checkRateLimit(`biz_view_dedup:${ip}:${cleanBNo}`, 1, 10 * 60_000);
    if (!dedup.allowed) {
      return NextResponse.json(
        { ok: true, deduplicated: true },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // 분산 IP 봇의 business_view_logs 도배 차단 (전역 슬라이딩 윈도우 상한)
    const globalViewBudget = consumeExternalApiBudget("api_biz_view_global", {
      maxPerMinute: 300,
      maxPerHour: 6000,
    });
    if (!globalViewBudget.allowed) {
      return NextResponse.json(
        { ok: false, error: "조회 기록 전역 한도가 일시적으로 초과되었습니다." },
        {
          status: 429,
          headers: {
            "Cache-Control": "no-store",
            "Retry-After": String(globalViewBudget.retryAfterSec),
          },
        }
      );
    }
  }

  after(async () => {
    await recordBusinessView(cleanBNo);
    const maintenanceBudget = consumeExternalApiBudget("api_biz_view_maintenance", {
      maxPerMinute: 30,
      maxPerHour: 400,
    });
    if (maintenanceBudget.allowed) {
      await triggerBackgroundBizMaintenance(cleanBNo).catch((err) => {
        console.error(`[View Beacon Maintenance Error] ${cleanBNo}:`, err);
      });
    } else {
      console.warn(
        `[View Beacon] Skipped background maintenance for ${cleanBNo} (budget exhausted, retryAfter=${maintenanceBudget.retryAfterSec}s)`
      );
    }
  });

  return NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } }
  );
}
