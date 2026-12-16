import { NextResponse, NextRequest } from "next/server";
import { deleteContractUser } from "@/lib/db";
import {
  clearUserSessionCookie,
  createSignedUserSessionToken,
  getAuthenticatedContractUser,
  isAdminSocialUser,
  SessionUserPayload,
  setUserSessionCookie,
  verifyAndConsumeOAuthExchangeToken,
} from "@/lib/sessionAuth";
import { guardApiRequest } from "@/lib/apiBotGuard";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" };

function isNativeAppRequest(req: NextRequest): boolean {
  const ua = req.headers.get("user-agent") || "";
  return /MAUMDATA_APP|MAUMDATA_IOS/i.test(ua);
}

function buildClientUserResponse(
  req: NextRequest,
  user: SessionUserPayload,
  sessionToken?: string
) {
  if (isNativeAppRequest(req) && sessionToken) {
    return { ...user, sessionToken };
  }
  return { ...user };
}

export async function GET(request: NextRequest) {
  const blocked = guardApiRequest(request, {
    bucket: "auth_session_get",
    maxRequests: 60,
    windowMs: 60_000,
    mode: "public-read",
  });
  if (blocked) return blocked;

  const user = getAuthenticatedContractUser(request);
  if (!user) {
    return NextResponse.json(
      { authenticated: false, user: null, isAdmin: false },
      { headers: NO_STORE_HEADERS }
    );
  }
  const token = isNativeAppRequest(request) ? createSignedUserSessionToken(user) : undefined;
  return NextResponse.json(
    {
      authenticated: true,
      isAdmin: isAdminSocialUser(user),
      user: buildClientUserResponse(request, user, token),
    },
    { headers: NO_STORE_HEADERS }
  );
}

export async function POST(request: NextRequest) {
  try {
    const blocked = guardApiRequest(request, {
      bucket: "auth_session_post",
      maxRequests: 25,
      windowMs: 60_000,
      mode: "same-origin",
    });
    if (blocked) return blocked;
    const body = await request.json().catch(() => ({}));
    const { action } = body || {};

    // 1. 로그아웃 요청 처리
    if (action === "logout") {
      const res = NextResponse.json({ success: true }, { headers: NO_STORE_HEADERS });
      clearUserSessionCookie(res);
      return res;
    }

    // 2. OAuth 단일 사용(one-time) 교환 토큰 검증 및 HttpOnly 쿠키 동기화 (모바일 앱 브릿지)
    if (action === "exchange_oauth") {
      const rawToken = typeof body.oauthToken === "string" ? body.oauthToken.trim() : "";
      const verified = verifyAndConsumeOAuthExchangeToken(rawToken);
      if (!verified) {
        return NextResponse.json(
          { error: "유효하지 않거나 만료된 소셜 인증 세션입니다." },
          { status: 401, headers: NO_STORE_HEADERS }
        );
      }
      const freshToken = createSignedUserSessionToken(verified);
      const res = NextResponse.json(
        {
          success: true,
          isAdmin: isAdminSocialUser(verified),
          user: buildClientUserResponse(request, verified, freshToken),
        },
        { headers: NO_STORE_HEADERS }
      );
      setUserSessionCookie(res, freshToken);
      return res;
    }

    // 3. 자체 이메일·비밀번호 로그인 차단 (공식 소셜 OAuth 2.0 인증만 허용)
    return NextResponse.json(
      {
        error:
          "보안 강화를 위해 자체 이메일·비밀번호 로그인은 지원하지 않습니다. 카카오·네이버·Google 공식 소셜 로그인을 이용해 주세요.",
      },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("Auth session error:", err);
    return NextResponse.json(
      { error: "로그인 처리 중 일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const blocked = guardApiRequest(request, {
    bucket: "auth_session_del",
    maxRequests: 5,
    windowMs: 60_000,
    mode: "same-origin",
  });
  if (blocked) return blocked;

  try {
    const authUser = getAuthenticatedContractUser(request);
    if (!authUser) {
      return NextResponse.json(
        { error: "본인 인증 세션이 만료되었습니다. 다시 로그인한 후 탈퇴를 진행해 주세요." },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    await deleteContractUser(authUser.id, authUser.email, {
      allowEmailMatch:
        authUser.provider === "kakao" ||
        authUser.provider === "google" ||
        authUser.provider === "naver",
    });
    const res = NextResponse.json({ success: true }, { headers: NO_STORE_HEADERS });
    clearUserSessionCookie(res);
    return res;
  } catch (err) {
    console.error("Account delete error:", err);
    return NextResponse.json(
      { error: "계정 탈퇴 처리 중 오류가 발생했습니다." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
