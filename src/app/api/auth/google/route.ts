import { NextResponse, NextRequest } from "next/server";
import {
  createOAuthNonce,
  createSignedOAuthState,
  getSafeBaseOrigin,
  sanitizeReturnToPath,
  setOAuthNonceCookie,
} from "@/lib/sessionAuth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const source = searchParams.get("source") || "";
  const returnTo = sanitizeReturnToPath(searchParams.get("returnTo"));
  const baseOrigin = getSafeBaseOrigin(request);
  const errorBasePath = returnTo.startsWith("/admin")
    ? "/admin"
    : returnTo.startsWith("/login")
      ? "/login"
      : "/contracts";

  const clientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
  const redirectUri = `${baseOrigin}/api/auth/google/callback`;

  if (!clientId) {
    return NextResponse.redirect(`${baseOrigin}${errorBasePath}?auth_error=google_not_configured`);
  }

  const nonce = createOAuthNonce();
  const signedState = createSignedOAuthState({ source, returnTo, nonce });
  const googleAuthUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(
    clientId
  )}&redirect_uri=${encodeURIComponent(
    redirectUri
  )}&response_type=code&scope=${encodeURIComponent(
    "openid email profile"
  )}&state=${encodeURIComponent(signedState)}`;

  const res = NextResponse.redirect(googleAuthUrl);
  setOAuthNonceCookie(res, nonce);
  return res;
}
