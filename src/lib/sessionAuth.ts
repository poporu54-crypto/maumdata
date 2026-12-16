import crypto from "crypto";
import { promisify } from "util";
import { NextRequest, NextResponse } from "next/server";

const scryptAsync = promisify(crypto.scrypt) as (
  password: crypto.BinaryLike,
  salt: crypto.BinaryLike,
  keylen: number
) => Promise<Buffer>;

export const ADMIN_COOKIE_NAME = "admin_session";
export const USER_COOKIE_NAME = "md_user_session";
export const OAUTH_NONCE_COOKIE_NAME = "maumdata_oauth_nonce";
export const MAX_PASSWORD_BYTES = 128;
const DEFAULT_ADMIN_EMAILS = ["mktf0092@naver.com"] as const;

export interface SessionUserPayload {
  id: string;
  email: string;
  name: string;
  company?: string;
  provider: "kakao" | "google" | "naver" | "quick";
}

function getSigningSecret(
  namespace: "admin" | "user" | "oauth" | "oauth_exchange"
): string {
  const primary = (process.env.SESSION_SECRET || process.env.ADMIN_SESSION_SECRET || "").trim();
  if (primary) {
    return crypto
      .createHmac("sha256", primary)
      .update(`maumdata-session-v2:${namespace}`)
      .digest("hex");
  }

  const fallback = (
    process.env.ADMIN_API_KEY ||
    process.env.ADMIN_PASSWORD ||
    process.env.GOOGLE_CLIENT_SECRET ||
    process.env.KAKAO_CLIENT_SECRET ||
    process.env.DATABASE_URL ||
    ""
  ).trim();
  if (!fallback) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("Missing required signing secret environment variable in production");
    }
    return crypto
      .createHash("sha256")
      .update(`maumdata-session-v2:${namespace}:dev-only:local`)
      .digest("hex");
  }
  const derivedFallback = crypto
    .createHash("sha256")
    .update(`maumdata-session-v2:${fallback}`)
    .digest("hex");
  return crypto
    .createHmac("sha256", derivedFallback)
    .update(`maumdata-ns:${namespace}`)
    .digest("hex");
}

function hmacSign(payloadB64: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payloadB64).digest("base64url");
}

export function safeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(String(a)).digest();
  const hashB = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(hashA, hashB) && a.length === b.length;
}

// ============================================================================
// 1. 관리자(Admin) 서명 세션 토큰 발급 · 검증
// ============================================================================

export function createAdminSessionToken(ttlSeconds = 60 * 60 * 24 * 7): string {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    role: "admin",
    jti: crypto.randomBytes(12).toString("hex"),
    iat: now,
    exp: now + ttlSeconds,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = hmacSign(payloadB64, getSigningSecret("admin"));
  return `${payloadB64}.${sig}`;
}

export function verifyAdminSessionToken(token: string | undefined | null): boolean {
  if (!token || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return false;

  const expectedSig = hmacSign(payloadB64, getSigningSecret("admin"));
  if (!safeStringEqual(sig, expectedSig)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (parsed?.role !== "admin" || typeof parsed?.exp !== "number" || parsed.exp < now) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function getAllowedAdminEmails(): string[] {
  const raw = (process.env.ADMIN_EMAILS || "").trim();
  if (!raw) {
    return [...DEFAULT_ADMIN_EMAILS];
  }
  const parsed = raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.includes("@"));
  return parsed.length > 0 ? parsed : [...DEFAULT_ADMIN_EMAILS];
}

export function isAllowedAdminEmail(email: string | null | undefined): boolean {
  if (!email || typeof email !== "string") return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized || !normalized.includes("@")) return false;
  const allowlist = getAllowedAdminEmails();
  return allowlist.some((allowed) => safeStringEqual(normalized, allowed));
}

export function isAdminSocialUser(
  user: SessionUserPayload | null | undefined
): user is SessionUserPayload {
  if (!user) return false;
  if (
    user.provider !== "naver" &&
    user.provider !== "kakao" &&
    user.provider !== "google"
  ) {
    return false;
  }
  return isAllowedAdminEmail(user.email);
}

export function getAuthenticatedAdminUser(
  req: NextRequest
): SessionUserPayload | null {
  const cookieToken = req.cookies.get(USER_COOKIE_NAME)?.value;
  if (!cookieToken) return null;
  const user = verifySignedUserSessionToken(cookieToken);
  if (!isAdminSocialUser(user)) return null;
  return user;
}

export function verifyAdminPassword(inputKey: string | null | undefined): boolean {
  const configured = (process.env.ADMIN_PASSWORD || "").trim();
  if (!configured || !inputKey) return false;
  return safeStringEqual(inputKey.trim(), configured);
}

export function verifyAdminApiKey(inputKey: string | null | undefined): boolean {
  const configured = (process.env.ADMIN_API_KEY || "").trim();
  if (configured.length < 32 || !inputKey) return false;
  return safeStringEqual(inputKey.trim(), configured);
}

export function isAdminCookieRequest(req: NextRequest): boolean {
  return getAuthenticatedAdminUser(req) !== null;
}

export function isAdminRequest(req: NextRequest): boolean {
  if (isAdminCookieRequest(req)) {
    return true;
  }
  const headerKey = req.headers.get("x-admin-key");
  if (headerKey && verifyAdminApiKey(headerKey)) {
    return true;
  }
  return false;
}

export function setAdminSessionCookie(res: NextResponse, token: string): void {
  res.cookies.set(ADMIN_COOKIE_NAME, token, {
    path: "/",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export function clearAdminSessionCookie(res: NextResponse): void {
  res.cookies.set(ADMIN_COOKIE_NAME, "", {
    path: "/",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 0,
  });
}

// ============================================================================
// 2. 전자계약 사용자(User) 서명 세션 토큰 발급 · 검증
// ============================================================================

export function createSignedUserSessionToken(
  user: SessionUserPayload,
  ttlSeconds = 60 * 60 * 24 * 30
): string {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    id: String(user.id || ""),
    email: String(user.email || "").trim().toLowerCase(),
    name: String(user.name || ""),
    company: String(user.company || ""),
    provider: user.provider || "quick",
    iat: now,
    exp: now + ttlSeconds,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = hmacSign(payloadB64, getSigningSecret("user"));
  return `${payloadB64}.${sig}`;
}

export function verifySignedUserSessionToken(
  token: string | undefined | null
): SessionUserPayload | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return null;

  const expectedSig = hmacSign(payloadB64, getSigningSecret("user"));
  if (!safeStringEqual(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (
      parsed?.purpose === "oauth_exchange" ||
      !parsed?.id ||
      !parsed?.email ||
      typeof parsed?.exp !== "number" ||
      parsed.exp < now
    ) {
      return null;
    }
    return {
      id: String(parsed.id),
      email: String(parsed.email).trim().toLowerCase(),
      name: String(parsed.name || ""),
      company: String(parsed.company || ""),
      provider:
        parsed.provider === "google" || parsed.provider === "kakao" || parsed.provider === "naver"
          ? parsed.provider
          : "quick",
    };
  } catch {
    return null;
  }
}

export function getAuthenticatedContractUser(req: NextRequest): SessionUserPayload | null {
  const authHeader = req.headers.get("authorization") || "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    const bearerToken = authHeader.slice(7).trim();
    const verified = verifySignedUserSessionToken(bearerToken);
    if (verified) return verified;
  }

  const cookieToken = req.cookies.get(USER_COOKIE_NAME)?.value;
  if (cookieToken) {
    return verifySignedUserSessionToken(cookieToken);
  }

  return null;
}

export function setUserSessionCookie(res: NextResponse, token: string): void {
  res.cookies.set(USER_COOKIE_NAME, token, {
    path: "/",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export function clearUserSessionCookie(res: NextResponse): void {
  res.cookies.set(USER_COOKIE_NAME, "", {
    path: "/",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 0,
  });
}

// ============================================================================
// 3. OAuth State 서명 · Open Redirect 방지
// ============================================================================

export function sanitizeReturnToPath(rawPath: string | null | undefined): string {
  if (!rawPath || typeof rawPath !== "string") return "/contracts";
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return "/contracts";
  }
  return trimmed;
}

export function getSafeBaseOrigin(req: NextRequest): string {
  const configured = (process.env.NEXT_PUBLIC_SITE_URL || "").trim().replace(/\/+$/, "");
  if (configured && (configured.startsWith("https://") || configured.startsWith("http://"))) {
    return configured;
  }
  const host = (req.headers.get("host") || "www.maumdata.com").trim().toLowerCase();
  const isLocal = host.startsWith("localhost:") || host.startsWith("127.0.0.1:");
  if (isLocal && process.env.NODE_ENV !== "production") {
    return `http://${host}`;
  }
  const ownVercelHost = (process.env.VERCEL_URL || "").trim().toLowerCase();
  if (
    host === "maumdata.com" ||
    host === "www.maumdata.com" ||
    (ownVercelHost && host === ownVercelHost)
  ) {
    return `https://${host}`;
  }
  return "https://www.maumdata.com";
}

export function isTrustedAdminOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin")?.trim() || "";
  const referer = req.headers.get("referer")?.trim() || "";
  const secFetchSite = (req.headers.get("sec-fetch-site") || "").trim().toLowerCase();
  if (secFetchSite === "cross-site") return false;

  const checkHost = (rawUrl: string): boolean => {
    try {
      const h = new URL(rawUrl).hostname.toLowerCase();
      const ownVercel = (process.env.VERCEL_URL || "").trim().toLowerCase();
      if (h === "maumdata.com" || h === "www.maumdata.com" || h.endsWith(".maumdata.com")) {
        return true;
      }
      if (ownVercel && h === ownVercel) return true;
      if (process.env.NODE_ENV !== "production" && (h === "localhost" || h === "127.0.0.1")) {
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  if (origin) return checkHost(origin);
  if (referer) return checkHost(referer);
  // 유효한 고엔트로피 ADMIN_API_KEY CLI 호출은 허용, 쿠키 전용 브라우저 요청은 same-origin/none만 허용
  if (verifyAdminApiKey(req.headers.get("x-admin-key"))) return true;
  return secFetchSite === "same-origin" || secFetchSite === "same-site" || secFetchSite === "";
}

export function createOAuthNonce(): string {
  return crypto.randomBytes(16).toString("hex");
}

export function setOAuthNonceCookie(res: NextResponse, nonce: string): void {
  res.cookies.set(OAUTH_NONCE_COOKIE_NAME, nonce, {
    path: "/api/auth",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 600,
  });
}

export function clearOAuthNonceCookie(res: NextResponse): void {
  res.cookies.set(OAUTH_NONCE_COOKIE_NAME, "", {
    path: "/api/auth",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 0,
  });
}

export function createSignedOAuthState(params: {
  source?: string;
  returnTo?: string;
  nonce?: string;
}): string {
  const now = Math.floor(Date.now() / 1000);
  const nonce =
    typeof params.nonce === "string" && params.nonce.trim().length > 0
      ? params.nonce.trim()
      : createOAuthNonce();
  const payload = {
    s: params.source === "app" || params.source === "ios" ? params.source : "web",
    r: sanitizeReturnToPath(params.returnTo),
    n: nonce,
    exp: now + 60 * 15,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = hmacSign(payloadB64, getSigningSecret("oauth"));
  return `${payloadB64}.${sig}`;
}

export function verifySignedOAuthState(
  rawState: string | null | undefined,
  expectedNonce?: string | null
): {
  valid: boolean;
  nonceValid: boolean;
  source: "web" | "app" | "ios";
  returnTo: string;
} {
  if (!rawState) {
    return { valid: false, nonceValid: false, source: "web", returnTo: "/contracts" };
  }
  if (rawState === "app" || rawState === "ios") {
    return { valid: false, nonceValid: false, source: rawState, returnTo: "/contracts" };
  }
  const parts = rawState.split(".");
  if (parts.length !== 2) {
    return { valid: false, nonceValid: false, source: "web", returnTo: "/contracts" };
  }
  const [payloadB64, sig] = parts;
  const expectedSig = hmacSign(payloadB64, getSigningSecret("oauth"));
  if (!safeStringEqual(sig, expectedSig)) {
    return { valid: false, nonceValid: false, source: "web", returnTo: "/contracts" };
  }
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (typeof parsed?.exp !== "number" || parsed.exp < now) {
      return { valid: false, nonceValid: false, source: "web", returnTo: "/contracts" };
    }
    const source = parsed.s === "app" || parsed.s === "ios" ? parsed.s : "web";
    const stateNonce = typeof parsed?.n === "string" ? parsed.n.trim() : "";
    const hasExpected = typeof expectedNonce === "string" && expectedNonce.trim().length >= 16;
    const nonceValid =
      stateNonce.length >= 16 &&
      hasExpected &&
      safeStringEqual(stateNonce, expectedNonce.trim());
    const requireNonce = arguments.length >= 2 || expectedNonce !== undefined;
    const valid = requireNonce ? nonceValid : true;
    return {
      valid,
      nonceValid,
      source,
      returnTo: sanitizeReturnToPath(parsed.r),
    };
  } catch {
    return { valid: false, nonceValid: false, source: "web", returnTo: "/contracts" };
  }
}

const MAX_USED_OAUTH_JTI = 5000;
const globalOAuthJtiStore = globalThis as unknown as {
  __maumdataUsedOAuthJtis?: Map<string, number>;
};

export function createOAuthExchangeToken(
  user: SessionUserPayload,
  ttlSeconds = 60
): string {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    purpose: "oauth_exchange" as const,
    jti: crypto.randomBytes(12).toString("hex"),
    id: String(user.id || ""),
    email: String(user.email || "").trim().toLowerCase(),
    name: String(user.name || ""),
    company: String(user.company || ""),
    provider: user.provider || "quick",
    iat: now,
    exp: now + ttlSeconds,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = hmacSign(payloadB64, getSigningSecret("oauth_exchange"));
  return `${payloadB64}.${sig}`;
}

export function verifyAndConsumeOAuthExchangeToken(
  token: string | undefined | null
): SessionUserPayload | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return null;

  const expectedSig = hmacSign(payloadB64, getSigningSecret("oauth_exchange"));
  if (!safeStringEqual(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      parsed?.purpose !== "oauth_exchange" ||
      typeof parsed?.jti !== "string" ||
      parsed.jti.length < 16 ||
      !parsed?.id ||
      !parsed?.email ||
      typeof parsed?.exp !== "number" ||
      parsed.exp < nowSec
    ) {
      return null;
    }

    if (!globalOAuthJtiStore.__maumdataUsedOAuthJtis) {
      globalOAuthJtiStore.__maumdataUsedOAuthJtis = new Map();
    }
    const usedMap = globalOAuthJtiStore.__maumdataUsedOAuthJtis;
    const nowMs = Date.now();

    for (const [k, expMs] of usedMap.entries()) {
      if (expMs <= nowMs) usedMap.delete(k);
    }

    if (usedMap.has(parsed.jti)) {
      return null;
    }

    if (usedMap.size >= MAX_USED_OAUTH_JTI) {
      for (const k of usedMap.keys()) {
        usedMap.delete(k);
        if (usedMap.size < MAX_USED_OAUTH_JTI) break;
      }
    }

    usedMap.set(parsed.jti, parsed.exp * 1000);

    return {
      id: String(parsed.id),
      email: String(parsed.email).trim().toLowerCase(),
      name: String(parsed.name || ""),
      company: String(parsed.company || ""),
      provider:
        parsed.provider === "google" || parsed.provider === "kakao" || parsed.provider === "naver"
          ? parsed.provider
          : "quick",
    };
  } catch {
    return null;
  }
}

// ============================================================================
// 4. 비밀번호 해싱 (비동기 scrypt + 레거시 SHA-256 호환 마이그레이션)
// ============================================================================

export async function hashPasswordScrypt(password: string): Promise<string> {
  if (Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES) {
    throw new Error("Password exceeds maximum allowed length");
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = (await scryptAsync(password, salt, 64)).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export async function verifyUserPassword(
  password: string,
  storedHash: string | null | undefined
): Promise<{ valid: boolean; needsUpgrade: boolean }> {
  if (
    !storedHash ||
    typeof storedHash !== "string" ||
    storedHash.trim().length === 0 ||
    Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES
  ) {
    return { valid: false, needsUpgrade: false };
  }

  if (storedHash.startsWith("scrypt$")) {
    const parts = storedHash.split("$");
    if (parts.length !== 3) return { valid: false, needsUpgrade: false };
    const [, salt, hashHex] = parts;
    try {
      const derived = await scryptAsync(password, salt, 64);
      const storedBuf = Buffer.from(hashHex, "hex");
      if (derived.length !== storedBuf.length) {
        return { valid: false, needsUpgrade: false };
      }
      return {
        valid: crypto.timingSafeEqual(derived, storedBuf),
        needsUpgrade: false,
      };
    } catch {
      return { valid: false, needsUpgrade: false };
    }
  }

  // 기존 가입자 호환 (일치 시 scrypt로 자동 업그레이드)
  const legacyHash = crypto
    .createHash("sha256")
    .update(password + "_maumdata_salt_2026")
    .digest("hex");
  if (safeStringEqual(legacyHash, storedHash)) {
    return { valid: true, needsUpgrade: true };
  }

  return { valid: false, needsUpgrade: false };
}

// ============================================================================
// 5. 경량 Rate Limiter & 입력 새니타이저
// ============================================================================

interface RateBucket {
  count: number;
  resetAt: number;
}

const MAX_RATE_BUCKETS = 5000;

const globalRateStore = globalThis as unknown as {
  __maumdataRateBuckets?: Map<string, RateBucket>;
};

export function getClientIp(req: NextRequest | Request): string {
  const cfRay = req.headers.get("cf-ray")?.trim();
  const cfIp = req.headers.get("cf-connecting-ip")?.trim();
  if (cfRay && cfIp) {
    return cfIp.slice(0, 64);
  }
  const vercelForwarded = req.headers.get("x-vercel-forwarded-for")?.trim();
  if (vercelForwarded) {
    return (vercelForwarded.split(",")[0].trim() || "127.0.0.1").slice(0, 64);
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp.slice(0, 64);
  }
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return (forwarded.split(",")[0].trim() || "127.0.0.1").slice(0, 64);
  }
  return "127.0.0.1";
}

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  if (!globalRateStore.__maumdataRateBuckets) {
    globalRateStore.__maumdataRateBuckets = new Map();
  }
  const store = globalRateStore.__maumdataRateBuckets;
  const now = Date.now();

  const existing = store.get(key);
  if (existing && existing.resetAt > now) {
    if (existing.count >= maxRequests) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      };
    }
    existing.count += 1;
    return { allowed: true, retryAfterSec: 0 };
  }

  if (existing) {
    store.delete(key);
  }

  if (store.size >= MAX_RATE_BUCKETS) {
    for (const [k, v] of store.entries()) {
      if (v.resetAt <= now) store.delete(k);
    }
  }
  if (store.size >= MAX_RATE_BUCKETS) {
    for (const k of store.keys()) {
      store.delete(k);
      if (store.size < MAX_RATE_BUCKETS) break;
    }
  }

  store.set(key, { count: 1, resetAt: now + windowMs });
  return { allowed: true, retryAfterSec: 0 };
}

export function sanitizeHttpUrl(rawUrl: string | undefined | null): string {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim().slice(0, 1000);
  if (!trimmed) return "";
  if (trimmed.startsWith("/") && !trimmed.startsWith("//") && !trimmed.startsWith("/\\")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return "";
  } catch {
    return "";
  }
}

export function escapeHtml(raw: unknown): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
