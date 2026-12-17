import { NextRequest, NextResponse } from "next/server";
import { guardApiRequest } from "@/lib/apiBotGuard";
import {
  getAuthenticatedContractUser,
  isAdminSocialUser,
} from "@/lib/sessionAuth";
import { getContractsByUserId } from "@/lib/db";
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
    const allowEmailMatch =
      user.provider === "kakao" ||
      user.provider === "google" ||
      user.provider === "naver";

    const [ownedBusinesses, requests, contractRows] = await Promise.all([
      getUserOwnedBusinesses(user.id),
      getUserVerificationRequests(user.id),
      getContractsByUserId(user.id, user.email, { allowEmailMatch }).catch(() => []),
    ]);

    const rows = Array.isArray(contractRows) ? contractRows : [];
    const completed = rows.filter(
      (c: any) => String(c.status || "").toUpperCase() === "COMPLETED"
    ).length;
    const pending = rows.length - completed;
    const userEmailLower = String(user.email || "").trim().toLowerCase();

    const recent = rows.slice(0, 3).map((c: any) => {
      const isSender =
        (Boolean(c.party_a_user_id) && c.party_a_user_id === user.id) ||
        (allowEmailMatch &&
          Boolean(c.party_a_email) &&
          String(c.party_a_email).toLowerCase() === userEmailLower);
      const counterparty = isSender
        ? String(c.party_b_company || c.party_b_name || "상대방 미지정").trim()
        : String(c.party_a_company || c.party_a_name || "발송자").trim();

      return {
        id: String(c.id),
        title: String(c.title || "전자계약서"),
        status: String(c.status || "WAITING_PARTY_B"),
        counterparty: counterparty || "계약 상대방",
        createdAt: c.created_at
          ? new Date(c.created_at).toISOString()
          : new Date().toISOString(),
      };
    });

    return NextResponse.json(
      {
        authenticated: true,
        isAdmin: isAdminSocialUser(user),
        user,
        ownedBusinesses,
        requests,
        contractSummary: {
          total: rows.length,
          completed,
          pending,
          recent,
        },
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
