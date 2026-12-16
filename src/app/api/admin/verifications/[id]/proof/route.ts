import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/sessionAuth";
import { getVerificationRequestById } from "@/lib/businessOwnerDb";
import { readVerificationProofFromR2 } from "@/lib/r2";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(req: NextRequest, { params }: RouteParams) {
  if (!isAdminRequest(req)) {
    return NextResponse.json(
      { error: "권한이 없습니다. 먼저 관리자 로그인을 진행해 주세요." },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const { id } = await params;
    const requestId = parseInt(id, 10);
    if (!Number.isFinite(requestId) || requestId <= 0) {
      return NextResponse.json(
        { error: "유효하지 않은 신청 ID입니다." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const row = await getVerificationRequestById(requestId);
    if (!row || !row.proofR2Key) {
      return NextResponse.json(
        { error: "첨부된 증빙 서류를 찾을 수 없습니다." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const obj = await readVerificationProofFromR2(row.proofR2Key);
    if (!obj) {
      return NextResponse.json(
        { error: "R2 저장소에서 증빙 서류를 읽어오지 못했습니다." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const safeName = (row.proofFilename || `${row.bNo}.webp`).replace(/[^a-zA-Z0-9._-]/g, "_");
    return new NextResponse(new Uint8Array(obj.buffer), {
      status: 200,
      headers: {
        ...NO_STORE_HEADERS,
        "Content-Type": obj.contentType,
        "Content-Disposition": `inline; filename="${safeName}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("[/api/admin/verifications/[id]/proof] Error:", err);
    return NextResponse.json(
      { error: "증빙 서류 열람 중 오류가 발생했습니다." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
