import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/sessionAuth";
import { listAdminVerificationRequests } from "@/lib/businessOwnerDb";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

export async function GET(req: NextRequest) {
  if (!isAdminRequest(req)) {
    return NextResponse.json(
      { error: "권한이 없습니다. 먼저 관리자 로그인을 진행해 주세요." },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const statusParam = (searchParams.get("status") || "").trim().toUpperCase();
    const statusFilter =
      statusParam === "PENDING" ||
      statusParam === "APPROVED" ||
      statusParam === "REJECTED"
        ? statusParam
        : undefined;

    const requests = await listAdminVerificationRequests(statusFilter);
    return NextResponse.json(
      { success: true, requests },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("[/api/admin/verifications] Error:", err);
    return NextResponse.json(
      { error: "기업 공식 인증 신청 목록을 불러오지 못했습니다." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
