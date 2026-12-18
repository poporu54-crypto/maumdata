import { NextRequest, NextResponse } from "next/server";
import { listAdminUsers } from "@/lib/db";
import { isAdminRequest, isAllowedAdminEmail } from "@/lib/sessionAuth";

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
    const page = Number(searchParams.get("page") || "1") || 1;
    const limit = Number(searchParams.get("limit") || "30") || 30;
    const provider = (searchParams.get("provider") || "").trim();
    const search = (searchParams.get("q") || "").trim();
    const onlyOwnersParam = (searchParams.get("onlyOwners") || "").trim().toLowerCase();
    const onlyOwners = onlyOwnersParam === "1" || onlyOwnersParam === "true";

    const result = await listAdminUsers({
      page,
      limit,
      provider,
      search,
      onlyOwners,
    });

    return NextResponse.json(
      {
        success: true,
        users: result.users.map((u) => ({
          ...u,
          isAdmin: isAllowedAdminEmail(u.email),
        })),
        summary: result.summary,
        pagination: result.pagination,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("[/api/admin/users] Error:", err);
    return NextResponse.json(
      { error: "가입 회원 목록을 불러오지 못했습니다." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
