import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { isAdminRequest, isTrustedAdminOrigin } from "@/lib/sessionAuth";
import { reviewVerificationRequest } from "@/lib/businessOwnerDb";
import { purgeCloudflarePathsAsync } from "@/lib/cloudflare-purge";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function PATCH(req: NextRequest, { params }: RouteParams) {
  if (!isTrustedAdminOrigin(req) || !isAdminRequest(req)) {
    return NextResponse.json(
      { error: "관리자 인증 실패" },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const { id } = await params;
    const requestId = parseInt(id, 10);
    if (!Number.isFinite(requestId) || requestId <= 0) {
      return NextResponse.json(
        { error: "유효하지 않은 인증 신청 ID입니다." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const body = await req.json().catch(() => ({}));
    const rawDecision = String(body?.decision || "").trim().toUpperCase();
    if (rawDecision !== "APPROVED" && rawDecision !== "REJECTED") {
      return NextResponse.json(
        { error: "유효하지 않은 심사 결정(APPROVED 또는 REJECTED)입니다." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const reviewerNote =
      typeof body?.reviewerNote === "string"
        ? body.reviewerNote.trim().slice(0, 500)
        : undefined;

    const result = await reviewVerificationRequest(
      requestId,
      rawDecision,
      reviewerNote
    );

    if (!result) {
      return NextResponse.json(
        { error: "해당 기업 공식 인증 신청 건을 찾을 수 없습니다." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    revalidatePath(`/biz/${result.bNo}`);
    revalidatePath("/workspace");
    purgeCloudflarePathsAsync([`/biz/${result.bNo}`]);

    return NextResponse.json(
      {
        success: true,
        request: result.request,
        bNo: result.bNo,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("[/api/admin/verifications/[id]] Error:", err);
    return NextResponse.json(
      { error: "인증 심사 처리 중 오류가 발생했습니다." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
