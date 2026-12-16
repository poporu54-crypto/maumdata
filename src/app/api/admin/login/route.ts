import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  USER_COOKIE_NAME,
  clearAdminSessionCookie,
  isAdminSocialUser,
  verifySignedUserSessionToken,
} from "@/lib/sessionAuth";
import { guardApiRequest } from "@/lib/apiBotGuard";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

export async function GET(req: NextRequest) {
  const blocked = guardApiRequest(req, {
    bucket: "admin_login_check",
    maxRequests: 60,
    windowMs: 60_000,
    mode: "same-origin",
  });
  if (blocked) return blocked;

  const userToken = req.cookies.get(USER_COOKIE_NAME)?.value;
  const sessionUser = verifySignedUserSessionToken(userToken);
  const adminUser = isAdminSocialUser(sessionUser) ? sessionUser : null;

  const res = NextResponse.json(
    {
      authenticated: Boolean(adminUser),
      forbidden: Boolean(sessionUser && !adminUser),
      admin: adminUser
        ? {
            id: adminUser.id,
            email: adminUser.email,
            name: adminUser.name,
            provider: adminUser.provider,
          }
        : null,
      signedInUser: sessionUser
        ? {
            email: sessionUser.email,
            name: sessionUser.name,
            provider: sessionUser.provider,
          }
        : null,
    },
    { headers: NO_STORE_HEADERS }
  );

  if (req.cookies.get(ADMIN_COOKIE_NAME)?.value) {
    clearAdminSessionCookie(res);
  }

  return res;
}

export async function POST(req: NextRequest) {
  const blocked = guardApiRequest(req, {
    bucket: "admin_login",
    maxRequests: 10,
    windowMs: 5 * 60 * 1000,
    mode: "same-origin",
    rateLimitMessage: "로그인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.",
  });
  if (blocked) return blocked;

  const res = NextResponse.json(
    {
      success: false,
      error:
        "보안 강화를 위해 관리자 비밀번호 로그인은 비활성화되었습니다. 승인된 공식 소셜 계정으로 로그인해 주세요.",
    },
    { status: 403, headers: NO_STORE_HEADERS }
  );
  clearAdminSessionCookie(res);
  return res;
}
