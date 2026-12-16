import { NextRequest, NextResponse } from "next/server";
import { guardApiRequest } from "@/lib/apiBotGuard";
import { getAuthenticatedContractUser } from "@/lib/sessionAuth";
import {
  getUserOwnedBusinesses,
  getUserVerificationRequests,
} from "@/lib/businessOwnerDb";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

export async function GET(request: NextRequest) {
  const blocked = guardApiRequest(request, {
    bucket: "workspace_overview",
    mode: "same-origin",
    maxRequests: 60,
    windowMs: 60_000,
  });
  if (blocked) return blocked;

  const user = getAuthenticatedContractUser(request);
  if (!user) {
    return NextResponse.json(
      { authenticated: false, error: "로그인이 필요합니다." },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const [ownedBusinesses, requests] = await Promise.all([
      getUserOwnedBusinesses(user.id),
      getUserVerificationRequests(user.id),
    ]);

    return NextResponse.json(
      {
        authenticated: true,
        user,
        ownedBusinesses,
        requests,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("[/api/workspace/overview] Error:", err);
    return NextResponse.json(
      { error: "기업 관리 현황을 불러오는 중 오류가 발생했습니다." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
