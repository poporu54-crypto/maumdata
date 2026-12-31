import { NextResponse, NextRequest } from "next/server";
import {
  getContractBySignToken,
  completePartyBSignature,
  bindUserToContract,
  getTemplateByIdFromDB,
  recordContractPinFailure,
  resetContractPinFailures,
  updateContractR2Key,
} from "@/lib/db";
import { getTemplateById } from "@/app/form/templatesData";
import { uploadContractSnapshotToR2 } from "@/lib/r2";
import {
  checkRateLimit,
  getAuthenticatedContractUser,
  getClientIp,
  safeStringEqual,
  SessionUserPayload,
} from "@/lib/sessionAuth";
import { guardApiRequest } from "@/lib/apiBotGuard";
import { containsMaliciousMarkup, validateSignatureDataUrl } from "@/lib/inputGuard";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" };

const STRIPPED_FORM_KEYS = new Set([
  "signatureImage",
  "stampImage",
  "partyBSignatureImage",
  "brandLogo",
  "partyASignature",
  "partyBSignature",
  "__proto__",
  "constructor",
  "prototype",
]);

function stripSignatureKeysFromFormData(raw: unknown): Record<string, any> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const cleaned: Record<string, any> = {};
  for (const [k, v] of Object.entries(raw as Record<string, any>)) {
    if (!STRIPPED_FORM_KEYS.has(k)) {
      cleaned[k] = v;
    }
  }
  return cleaned;
}

function isValidSignatureImage(val: unknown): val is string {
  return validateSignatureDataUrl(val).ok;
}

function isUserVerifiedParty(contract: any, authUser: SessionUserPayload | null): boolean {
  if (!authUser) return false;
  if (contract.party_a_user_id && contract.party_a_user_id === authUser.id) return true;
  if (contract.party_b_user_id && contract.party_b_user_id === authUser.id) return true;

  // 이메일 소유가 검증된 소셜 로그인(kakao/google/naver)만 이메일 매칭 허용 (미검증 quick 계정 우회 원천 차단)
  if (
    authUser.provider !== "kakao" &&
    authUser.provider !== "google" &&
    authUser.provider !== "naver"
  ) {
    return false;
  }

  const parsedForm =
    typeof contract.form_data === "string"
      ? (() => {
          try {
            return JSON.parse(contract.form_data);
          } catch {
            return {};
          }
        })()
      : contract.form_data || {};

  const emailLower = authUser.email.toLowerCase();
  if (parsedForm.partyAEmail && String(parsedForm.partyAEmail).toLowerCase() === emailLower) {
    return true;
  }
  if (parsedForm.partyBEmail && String(parsedForm.partyBEmail).toLowerCase() === emailLower) {
    return true;
  }
  return false;
}

function getActivePinLockInfo(contract: any): {
  isLocked: boolean;
  lockedUntilIso: string | null;
  retryAfterSec: number;
} {
  if (!contract?.pin_locked_until) {
    return { isLocked: false, lockedUntilIso: null, retryAfterSec: 0 };
  }
  const lockedMs = new Date(contract.pin_locked_until).getTime();
  const nowMs = Date.now();
  if (Number.isFinite(lockedMs) && lockedMs > nowMs) {
    return {
      isLocked: true,
      lockedUntilIso: new Date(lockedMs).toISOString(),
      retryAfterSec: Math.max(1, Math.ceil((lockedMs - nowMs) / 1000)),
    };
  }
  return { isLocked: false, lockedUntilIso: null, retryAfterSec: 0 };
}

function buildMinimizedLockedMeta(contract: any, lockedUntilIso: string | null) {
  return {
    id: contract.id,
    status: contract.status,
    title: contract.title,
    createdAt: contract.created_at,
    lockedUntil: lockedUntilIso,
  };
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const blocked = guardApiRequest(request, {
    bucket: "contract_token_get",
    maxRequests: 40,
    windowMs: 60_000,
    mode: "public-read",
  });
  if (blocked) return blocked;

  try {
    const resolvedParams = await params;
    const token = resolvedParams.token;
    // URL 쿼리스트링(?pin=) 노출 차단: 오직 x-contract-pin 요청 헤더에서만 PIN 수신
    const inputPin = (request.headers.get("x-contract-pin") || "").trim();

    if (!token) {
      return NextResponse.json(
        { error: "유효하지 않은 토큰입니다." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const contract = await getContractBySignToken(token);
    if (!contract) {
      return NextResponse.json(
        { error: "계약서를 찾을 수 없습니다." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const storedPin = (contract.access_pin || "").trim();
    const authUser = getAuthenticatedContractUser(request);
    const verifiedParty = isUserVerifiedParty(contract, authUser);

    if (storedPin.length > 0 && !verifiedParty) {
      const lockInfo = getActivePinLockInfo(contract);

      if (lockInfo.isLocked) {
        const msg = `비밀번호 입력 횟수를 초과하여 임시 잠금되었습니다. ${Math.ceil(
          lockInfo.retryAfterSec / 60
        )}분 후 다시 시도해 주세요.`;
        return NextResponse.json(
          {
            success: false,
            error: msg,
            requiresPin: true,
            pinRequired: true,
            lockedUntil: lockInfo.lockedUntilIso,
            pinError: msg,
            contract: buildMinimizedLockedMeta(contract, lockInfo.lockedUntilIso),
          },
          {
            status: 429,
            headers: {
              ...NO_STORE_HEADERS,
              "Retry-After": String(lockInfo.retryAfterSec),
            },
          }
        );
      }

      if (inputPin.length === 0) {
        return NextResponse.json(
          {
            success: true,
            requiresPin: true,
            pinRequired: true,
            lockedUntil: null,
            contract: buildMinimizedLockedMeta(contract, null),
          },
          { headers: NO_STORE_HEADERS }
        );
      }

      const ip = getClientIp(request);
      const pinRate = checkRateLimit(`pin_verify:${token}:${ip}`, 10, 300_000);
      if (!pinRate.allowed) {
        const msg = `비밀번호 입력 횟수를 초과했습니다. ${pinRate.retryAfterSec}초 후 다시 시도해 주세요.`;
        return NextResponse.json(
          {
            success: false,
            error: msg,
            requiresPin: true,
            pinRequired: true,
            lockedUntil: null,
            pinError: msg,
            contract: buildMinimizedLockedMeta(contract, null),
          },
          {
            status: 429,
            headers: {
              ...NO_STORE_HEADERS,
              "Retry-After": String(pinRate.retryAfterSec),
            },
          }
        );
      }

      if (!safeStringEqual(inputPin, storedPin)) {
        const failState = await recordContractPinFailure(contract.id);
        if (failState.lockedUntil) {
          const retrySec = Math.max(
            1,
            Math.ceil((new Date(failState.lockedUntil).getTime() - Date.now()) / 1000)
          );
          const msg = "비밀번호를 10회 이상 잘못 입력하여 15분간 잠금 처리되었습니다.";
          return NextResponse.json(
            {
              success: false,
              error: msg,
              requiresPin: true,
              pinRequired: true,
              lockedUntil: failState.lockedUntil,
              pinError: msg,
              contract: buildMinimizedLockedMeta(contract, failState.lockedUntil),
            },
            {
              status: 429,
              headers: {
                ...NO_STORE_HEADERS,
                "Retry-After": String(retrySec),
              },
            }
          );
        }

        return NextResponse.json(
          {
            success: true,
            requiresPin: true,
            pinRequired: true,
            lockedUntil: null,
            pinError: "임시 비밀번호가 일치하지 않습니다.",
            contract: buildMinimizedLockedMeta(contract, null),
          },
          { headers: NO_STORE_HEADERS }
        );
      }

      await resetContractPinFailures(contract.id).catch(() => {});
    }

    // 계약 서식의 조항 레이아웃 및 한글 필드 스키마 함께 로드
    const rawTemplate =
      getTemplateById(contract.template_id) ||
      (await getTemplateByIdFromDB(contract.template_id));

    const templateMeta = rawTemplate
      ? {
          id: rawTemplate.id,
          title: rawTemplate.title,
          category: rawTemplate.category,
          docType: (rawTemplate as any).docType || null,
          fields: Array.isArray(rawTemplate.fields) ? rawTemplate.fields : [],
          initialValues: rawTemplate.initialValues || {},
          layout: (rawTemplate as any).layout || null,
        }
      : null;

    const rawFormData =
      typeof contract.form_data === "string"
        ? JSON.parse(contract.form_data)
        : contract.form_data;

    return NextResponse.json(
      {
        success: true,
        requiresPin: false,
        pinRequired: false,
        template: templateMeta,
        contract: {
          id: contract.id,
          templateId: contract.template_id,
          title: contract.title,
          status: contract.status,
          partyAName: contract.party_a_name,
          partyACompany: contract.party_a_company,
          partyABno: contract.party_a_bno,
          partyAPhone: contract.party_a_phone,
          partyASignature: contract.party_a_signature,
          partyASignedAt: contract.party_a_signed_at,
          partyBName: contract.party_b_name,
          partyBCompany: contract.party_b_company,
          partyBBno: contract.party_b_bno,
          partyBPhone: contract.party_b_phone,
          partyBSignature: contract.party_b_signature,
          partyBSignedAt: contract.party_b_signed_at,
          r2Key: contract.r2_key || "",
          formData: stripSignatureKeysFromFormData(rawFormData),
          createdAt: contract.created_at,
        },
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("Failed to get contract:", err);
    return NextResponse.json(
      { error: "계약서 조회 중 일시적인 오류가 발생했습니다." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const blocked = guardApiRequest(request, {
    bucket: "contract_token_post",
    maxRequests: 15,
    windowMs: 60_000,
    mode: "same-origin",
  });
  if (blocked) return blocked;

  try {
    const resolvedParams = await params;
    const token = resolvedParams.token;
    const body = await request.json().catch(() => ({}));
    const { signatureImage, signerName, action, pin } = body || {};

    if (!token) {
      return NextResponse.json(
        { error: "유효하지 않은 토큰입니다." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const existing = await getContractBySignToken(token);
    if (!existing) {
      return NextResponse.json(
        { error: "계약서를 찾을 수 없습니다." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const storedPin = (existing.access_pin || "").trim();
    const authUser = getAuthenticatedContractUser(request);
    const verifiedParty = isUserVerifiedParty(existing, authUser);
    const inputPin =
      (typeof pin === "string" ? pin.trim() : "") ||
      (request.headers.get("x-contract-pin") || "").trim();

    if (storedPin.length > 0 && !verifiedParty) {
      const lockInfo = getActivePinLockInfo(existing);
      if (lockInfo.isLocked) {
        return NextResponse.json(
          {
            error: `비밀번호 입력 횟수를 초과하여 임시 잠금되었습니다. ${Math.ceil(
              lockInfo.retryAfterSec / 60
            )}분 후 다시 시도해 주세요.`,
            lockedUntil: lockInfo.lockedUntilIso,
          },
          {
            status: 429,
            headers: {
              ...NO_STORE_HEADERS,
              "Retry-After": String(lockInfo.retryAfterSec),
            },
          }
        );
      }

      const ip = getClientIp(request);
      const pinRate = checkRateLimit(`pin_post:${token}:${ip}`, 10, 300_000);
      if (!pinRate.allowed) {
        return NextResponse.json(
          {
            error: `비밀번호 인증 시도가 너무 많습니다. ${pinRate.retryAfterSec}초 후 시도해 주세요.`,
          },
          {
            status: 429,
            headers: {
              ...NO_STORE_HEADERS,
              "Retry-After": String(pinRate.retryAfterSec),
            },
          }
        );
      }

      if (!inputPin || !safeStringEqual(inputPin, storedPin)) {
        if (inputPin.length > 0) {
          const failState = await recordContractPinFailure(existing.id);
          if (failState.lockedUntil) {
            const retrySec = Math.max(
              1,
              Math.ceil((new Date(failState.lockedUntil).getTime() - Date.now()) / 1000)
            );
            return NextResponse.json(
              {
                error: "비밀번호를 10회 이상 잘못 입력하여 15분간 잠금 처리되었습니다.",
                lockedUntil: failState.lockedUntil,
              },
              {
                status: 429,
                headers: {
                  ...NO_STORE_HEADERS,
                  "Retry-After": String(retrySec),
                },
              }
            );
          }
        }
        return NextResponse.json(
          { error: "계약서 보호 비밀번호가 일치하지 않습니다." },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }

      await resetContractPinFailures(existing.id).catch(() => {});
    }

    // 1. 보관함 영구 등록 전용 액션 (서버 인증 세션 + PIN 통과 필수, 기존 party_b_user_id 덮어쓰기 절대 차단)
    if (action === "bind_user") {
      if (!authUser) {
        return NextResponse.json(
          { error: "보관함 등록을 위해 본인 로그인이 필요합니다." },
          { status: 401, headers: NO_STORE_HEADERS }
        );
      }
      if (existing.party_a_user_id && existing.party_a_user_id === authUser.id) {
        return NextResponse.json({ success: true }, { headers: NO_STORE_HEADERS });
      }
      if (existing.party_b_user_id && existing.party_b_user_id !== authUser.id) {
        return NextResponse.json(
          { error: "이미 다른 계정의 보관함에 연결된 계약서입니다." },
          { status: 409, headers: NO_STORE_HEADERS }
        );
      }
      const bound = await bindUserToContract(token, authUser.id, "B");
      if (!bound) {
        return NextResponse.json(
          { error: "이미 다른 계정의 보관함에 연결된 계약서입니다." },
          { status: 409, headers: NO_STORE_HEADERS }
        );
      }
      return NextResponse.json({ success: true }, { headers: NO_STORE_HEADERS });
    }

    // 2. 이미 체결 완료된 계약서 재서명/덮어쓰기 원천 차단
    if (existing.status === "COMPLETED") {
      return NextResponse.json(
        { error: "이미 양측 서명이 완료되어 영구 봉인된 계약서입니다." },
        { status: 409, headers: NO_STORE_HEADERS }
      );
    }

    if (!isValidSignatureImage(signatureImage)) {
      return NextResponse.json(
        { error: "유효한 전자서명 이미지가 누락되었거나 형식이 올바르지 않습니다." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const clientIp = getClientIp(request);
    const safeSignerName =
      typeof signerName === "string" ? signerName.trim().slice(0, 120) : "";

    if (containsMaliciousMarkup(safeSignerName)) {
      return NextResponse.json(
        { error: "서명자 이름에 허용되지 않는 문자 또는 HTML 태그가 포함되어 있습니다." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const rawFormData =
      typeof existing.form_data === "string"
        ? JSON.parse(existing.form_data)
        : existing.form_data;
    const sanitizedFormData = stripSignatureKeysFromFormData(rawFormData);

    // 3. DB 원자적 상태 전이(WAITING_PARTY_B -> COMPLETED)를 먼저 확정 (R2 고아 불변 객체 생성 방지)
    const completed = await completePartyBSignature(
      token,
      signatureImage,
      clientIp,
      safeSignerName,
      authUser?.id || "",
      existing.r2_key || ""
    );

    if (!completed) {
      return NextResponse.json(
        { error: "이미 체결되었거나 서명 가능한 상태가 아닙니다." },
        { status: 409, headers: NO_STORE_HEADERS }
      );
    }

    const signedAtIso = completed.party_b_signed_at
      ? new Date(completed.party_b_signed_at).toISOString()
      : new Date().toISOString();

    // 4. DB 체결 확정 후 Cloudflare R2에 최종 불변 스냅샷(completed.json) 영구 보관
    const r2Key = await uploadContractSnapshotToR2(completed.id, {
      id: completed.id,
      templateId: completed.template_id,
      title: completed.title,
      status: "COMPLETED",
      partyAName: completed.party_a_name,
      partyACompany: completed.party_a_company,
      partyABno: completed.party_a_bno,
      partyAPhone: completed.party_a_phone,
      partyASignature: completed.party_a_signature,
      partyASignedAt: completed.party_a_signed_at,
      partyAIp: completed.party_a_ip,
      partyBName: completed.party_b_name || safeSignerName,
      partyBCompany: completed.party_b_company,
      partyBBno: completed.party_b_bno,
      partyBPhone: completed.party_b_phone,
      partyBSignature: signatureImage,
      partyBSignedAt: signedAtIso,
      partyBIp: clientIp,
      formData: sanitizedFormData,
      completedAt: signedAtIso,
    });

    let finalR2Key = completed.r2_key || "";
    if (r2Key && r2Key !== completed.r2_key) {
      finalR2Key = r2Key;
      await updateContractR2Key(completed.id, r2Key).catch((err) => {
        console.error("Failed to update completed contract r2_key:", err);
      });
    }

    return NextResponse.json(
      {
        success: true,
        contractId: completed.id,
        status: completed.status,
        signedAt: completed.party_b_signed_at,
        r2Key: finalR2Key,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("Failed to complete contract:", err);
    return NextResponse.json(
      { error: "서명 처리 중 일시적인 오류가 발생했습니다." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
