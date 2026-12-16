import { NextResponse, NextRequest } from "next/server";
import { upsertContractUser } from "@/lib/db";
import {
  clearOAuthNonceCookie,
  createOAuthExchangeToken,
  createSignedUserSessionToken,
  getSafeBaseOrigin,
  OAUTH_NONCE_COOKIE_NAME,
  setUserSessionCookie,
  verifySignedOAuthState,
} from "@/lib/sessionAuth";

export const dynamic = "force-dynamic";

function redirectWithClearedNonce(url: string): NextResponse {
  const res = NextResponse.redirect(url);
  clearOAuthNonceCookie(res);
  return res;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const rawState = searchParams.get("state") || "";
  const cookieNonce = request.cookies.get(OAUTH_NONCE_COOKIE_NAME)?.value ?? "";
  const baseOrigin = getSafeBaseOrigin(request);

  const stateInfo = verifySignedOAuthState(rawState, cookieNonce);
  const errorBasePath = stateInfo.valid
    ? stateInfo.returnTo.startsWith("/admin")
      ? "/admin"
      : stateInfo.returnTo.startsWith("/login")
        ? "/login"
        : "/contracts"
    : "/contracts";

  if (!code) {
    const safeTarget = stateInfo.valid ? stateInfo.returnTo : "/login";
    return redirectWithClearedNonce(`${baseOrigin}${safeTarget}`);
  }

  if (!stateInfo.valid) {
    return redirectWithClearedNonce(`${baseOrigin}/login?auth_error=oauth_state_invalid`);
  }

  try {
    const clientId = (process.env.NAVER_CLIENT_ID || "").trim();
    const clientSecret = (process.env.NAVER_CLIENT_SECRET || "").trim();

    if (!clientId || !clientSecret) {
      return redirectWithClearedNonce(
        `${baseOrigin}${errorBasePath}?auth_error=naver_not_configured`
      );
    }

    const tokenRes = await fetch("https://nid.naver.com/oauth2.0/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: clientId,
        client_secret: clientSecret,
        code,
        state: rawState,
      }).toString(),
    });
    const tokenData = await tokenRes.json().catch(() => ({}));

    if (!tokenRes.ok || !tokenData.access_token) {
      throw new Error("네이버 토큰 발급 실패");
    }

    const userRes = await fetch("https://openapi.naver.com/v1/nid/me", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const userData = await userRes.json().catch(() => ({}));

    if (!userRes.ok || userData?.resultcode !== "00" || !userData?.response?.id) {
      throw new Error("네이버 사용자 정보 조회 실패");
    }

    const profile = userData.response;
    const naverId = String(profile.id || "").trim();
    const name = String(profile.name || profile.nickname || "네이버 회원").trim();
    const rawEmail =
      typeof profile.email === "string" ? profile.email.trim().toLowerCase() : "";
    const isVerifiedEmail = Boolean(rawEmail && rawEmail.includes("@"));
    const email = isVerifiedEmail ? rawEmail : `naver_${naverId}@maumdata.user`;

    const saved = await upsertContractUser({
      id: `naver_${naverId}`,
      provider: "naver",
      email,
      name,
      verifiedEmail: isVerifiedEmail,
    });

    const userPayload = {
      id: saved.id,
      email: saved.email,
      name: saved.name || name,
      company: saved.company || "",
      provider: "naver" as const,
    };
    const signedSessionToken = createSignedUserSessionToken(userPayload);
    const separator = stateInfo.returnTo.includes("?") ? "&" : "?";

    // 모바일 네이티브 앱 딥링크 전용: 60초 단일 사용(one-time) 교환 토큰만 전달
    const appReturnQuery =
      stateInfo.returnTo && stateInfo.returnTo !== "/contracts"
        ? `&returnTo=${encodeURIComponent(stateInfo.returnTo)}`
        : "";

    if (stateInfo.source === "ios") {
      const shortExchangeToken = encodeURIComponent(createOAuthExchangeToken(userPayload, 60));
      return redirectWithClearedNonce(
        `maumdata://oauth?oauth_session=${shortExchangeToken}${appReturnQuery}`
      );
    }

    if (stateInfo.source === "app") {
      const shortExchangeToken = encodeURIComponent(createOAuthExchangeToken(userPayload, 60));
      const fallbackUrl = `${baseOrigin}${stateInfo.returnTo}${separator}oauth_login=1`;
      const appIntentUrl = `intent://oauth?oauth_session=${shortExchangeToken}${appReturnQuery}#Intent;scheme=maumdata;package=com.maumdata.dataapp;S.browser_fallback_url=${encodeURIComponent(
        fallbackUrl
      )};end`;
      const res = redirectWithClearedNonce(appIntentUrl);
      setUserSessionCookie(res, signedSessionToken);
      return res;
    }

    // 일반 웹 로그인: HttpOnly 쿠키로만 세션 전달 (URL 쿼리스트링 토큰 유출 원천 차단)
    const webTargetUrl = `${baseOrigin}${stateInfo.returnTo}${separator}oauth_login=1`;
    const res = redirectWithClearedNonce(webTargetUrl);
    setUserSessionCookie(res, signedSessionToken);
    return res;
  } catch (err) {
    console.error("Naver OAuth error:", err);
    return redirectWithClearedNonce(`${baseOrigin}${errorBasePath}?auth_error=oauth_failed`);
  }
}
