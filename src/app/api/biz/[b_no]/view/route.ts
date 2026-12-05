import { NextRequest, NextResponse, after } from "next/server";
import { guardApiRequest } from "@/lib/apiBotGuard";
import { validateBizrNo } from "@/lib/bizValidation";
import { recordBusinessView } from "@/lib/db";
import { triggerBackgroundBizMaintenance } from "@/app/biz/[b_no]/utils/dataLoader";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ b_no: string }> }
) {
  const blocked = guardApiRequest(request, {
    bucket: "biz_view_beacon",
    maxRequests: 60,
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

  after(async () => {
    await recordBusinessView(cleanBNo);
    await triggerBackgroundBizMaintenance(cleanBNo).catch((err) => {
      console.error(`[View Beacon Maintenance Error] ${cleanBNo}:`, err);
    });
  });

  return NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } }
  );
}
