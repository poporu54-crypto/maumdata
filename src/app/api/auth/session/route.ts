import { NextResponse, NextRequest } from "next/server";
import { getContractUserByEmail, upsertContractUser, deleteContractUser } from "@/lib/db";
import crypto from "crypto";
import {
  checkRateLimit,
  clearUserSessionCookie,
  createSignedUserSessionToken,
  getAuthenticatedContractUser,
  getClientIp,
  hashPasswordScrypt,
  MAX_PASSWORD_BYTES,
  SessionUserPayload,
  setUserSessionCookie,
  verifyAndConsumeOAuthExchangeToken,
  verifyUserPassword,
} from "@/lib/sessionAuth";
import { guardApiRequest } from "@/lib/apiBotGuard";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" };

// 타이밍 오라클 완화용 더미 scrypt 해시 (항상 불일치)
const DUMMY_SCRYPT_HASH = `scrypt$00000000000000000000000000000000$${"0".repeat(128)}`;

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
      { authenticated: false, user: null },
      { headers: NO_STORE_HEADERS }
    );
  }
  const token = isNativeAppRequest(request) ? createSignedUserSessionToken(user) : undefined;
  return NextResponse.json(
    {
      authenticated: true,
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
          user: buildClientUserResponse(request, verified, freshToken),
        },
        { headers: NO_STORE_HEADERS }
      );
      setUserSessionCookie(res, freshToken);
      return res;
    }

    // 3. 이메일 · 비밀번호 기반 간편 로그인 / 신규 가입 (브루트포스 방어 적용)
    const ip = getClientIp(request);
    const limit = checkRateLimit(`auth_login:${ip}`, 15, 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: `로그인 시도가 너무 많습니다. ${limit.retryAfterSec}초 후 다시 시도해 주세요.` },
        { status: 429, headers: NO_STORE_HEADERS }
      );
    }

    const { email, password, name, company } = body || {};

    if (!email || typeof email !== "string" || !email.includes("@")) {
      return NextResponse.json(
        { error: "올바른 이메일 주소를 입력해 주세요." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const rawPassword = typeof password === "string" ? password.trim() : "";
    if (Buffer.byteLength(rawPassword, "utf8") > MAX_PASSWORD_BYTES) {
      return NextResponse.json(
        { error: "비밀번호 길이가 허용 범위를 초과했습니다." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
    if (rawPassword.length < 4) {
      return NextResponse.json(
        { error: "보안 비밀번호(신규 가입 시 6자리 이상)를 입력해 주세요." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const cleanEmail = email.trim().toLowerCase().slice(0, 200);
    const safeName = typeof name === "string" ? name.trim().slice(0, 80) : "";
    const safeCompany = typeof company === "string" ? company.trim().slice(0, 100) : "";

    const existing = await getContractUserByEmail(cleanEmail);
    const genericAuthError =
      rawPassword.length < 6
        ? "이메일 또는 비밀번호가 올바르지 않습니다. 신규 가입 시 비밀번호는 6자리 이상으로 입력해 주세요."
        : "이메일 또는 비밀번호가 올바르지 않습니다. 소셜 계정으로 가입하신 경우 상단 소셜 로그인을 이용해 주세요.";

    if (existing) {
      // 소셜 로그인 전용 계정(password_hash 없음)에 대한 비밀번호 덮어쓰기 및 이메일 열거 차단
      if (!existing.password_hash || String(existing.password_hash).trim() === "") {
        await verifyUserPassword(rawPassword, DUMMY_SCRYPT_HASH);
        return NextResponse.json(
          { error: genericAuthError },
          { status: 401, headers: NO_STORE_HEADERS }
        );
      }

      const pwCheck = await verifyUserPassword(rawPassword, existing.password_hash);
      if (!pwCheck.valid) {
        return NextResponse.json(
          { error: genericAuthError },
          { status: 401, headers: NO_STORE_HEADERS }
        );
      }

      const nextHash = pwCheck.needsUpgrade
        ? await hashPasswordScrypt(rawPassword)
        : existing.password_hash;

      const updated = await upsertContractUser({
        id: existing.id,
        provider: existing.provider || "quick",
        email: cleanEmail,
        name: safeName || existing.name,
        company: safeCompany || existing.company,
        passwordHash: nextHash,
      });

      const userPayload: SessionUserPayload = {
        id: updated.id,
        email: updated.email,
        name: updated.name || cleanEmail.split("@")[0],
        company: updated.company || "",
        provider: (updated.provider || "quick") as "kakao" | "google" | "naver" | "quick",
      };
      const sessionToken = createSignedUserSessionToken(userPayload);

      const res = NextResponse.json(
        {
          success: true,
          isNewUser: false,
          user: buildClientUserResponse(request, userPayload, sessionToken),
        },
        { headers: NO_STORE_HEADERS }
      );
      setUserSessionCookie(res, sessionToken);
      return res;
    } else {
      // 4~5자리 비밀번호는 미가입 계정과 기존 계정 실패 응답을 완전히 통일해 이메일 열거(Oracle) 차단
      if (rawPassword.length < 6) {
        await verifyUserPassword(rawPassword, DUMMY_SCRYPT_HASH);
        return NextResponse.json(
          { error: genericAuthError },
          { status: 401, headers: NO_STORE_HEADERS }
        );
      }

      const newUserId = `usr_${Date.now()}_${crypto.randomBytes(6).toString("hex")}`;
      const scryptHash = await hashPasswordScrypt(rawPassword);
      const created = await upsertContractUser({
        id: newUserId,
        provider: "quick",
        email: cleanEmail,
        name: safeName || cleanEmail.split("@")[0],
        company: safeCompany,
        passwordHash: scryptHash,
      });

      // 동시 소셜 가입 경합 방어: 기존 소셜 계정이 반환된 경우 세션 발급 차단
      if (created.provider !== "quick") {
        return NextResponse.json(
          { error: genericAuthError },
          { status: 401, headers: NO_STORE_HEADERS }
        );
      }

      const userPayload: SessionUserPayload = {
        id: created.id,
        email: created.email,
        name: created.name || cleanEmail.split("@")[0],
        company: created.company || "",
        provider: "quick",
      };
      const sessionToken = createSignedUserSessionToken(userPayload);

      const res = NextResponse.json(
        {
          success: true,
          isNewUser: true,
          user: buildClientUserResponse(request, userPayload, sessionToken),
        },
        { headers: NO_STORE_HEADERS }
      );
      setUserSessionCookie(res, sessionToken);
      return res;
    }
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
