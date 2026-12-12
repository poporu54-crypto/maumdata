import { NextResponse, NextRequest } from "next/server";
import { createContract } from "@/lib/db";
import { uploadContractSnapshotToR2 } from "@/lib/r2";
import crypto from "crypto";
import {
  checkRateLimit,
  getAuthenticatedContractUser,
  getClientIp,
  getSafeBaseOrigin,
} from "@/lib/sessionAuth";
import { guardApiRequest } from "@/lib/apiBotGuard";

export const dynamic = "force-dynamic";

const DANGEROUS_FORM_DATA_KEYS = new Set([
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

function isValidRequiredSignatureDataUrl(val: unknown): val is string {
  if (typeof val !== "string" || val.length < 32 || val.length > 700_000) {
    return false;
  }
  return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=\s]+$/.test(val);
}

function sanitizeIncomingFormData(raw: Record<string, any>): Record<string, any> {
  const cleaned: Record<string, any> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!DANGEROUS_FORM_DATA_KEYS.has(k)) {
      cleaned[k] = v;
    }
  }
  return cleaned;
}

export async function POST(request: NextRequest) {
  try {
    const blocked = guardApiRequest(request, {
      bucket: "contract_create",
      maxRequests: 20,
      windowMs: 60_000,
      mode: "same-origin",
      rateLimitMessage: "계약 생성 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.",
    });
    if (blocked) return blocked;

    const ip = getClientIp(request);
    const authUser = getAuthenticatedContractUser(request);

    // 비로그인 게스트의 대량 계약 생성·스토리지 남용 차단 (10분당 5건)
    if (!authUser) {
      const guestLimit = checkRateLimit(`contract_create_guest:${ip}`, 5, 10 * 60 * 1000);
      if (!guestLimit.allowed) {
        return NextResponse.json(
          {
            error: `비회원 계약서 생성 횟수를 초과했습니다. 로그인하시거나 ${guestLimit.retryAfterSec}초 후 다시 시도해 주세요.`,
          },
          {
            status: 429,
            headers: {
              "Cache-Control": "private, no-store, max-age=0",
              "Retry-After": String(guestLimit.retryAfterSec),
            },
          }
        );
      }
    }

    const body = await request.json();
    const {
      templateId,
      title,
      partyAName,
      partyACompany,
      partyABno,
      partyAPhone,
      partyAEmail,
      partyASignature,
      partyBName,
      partyBCompany,
      partyBBno,
      partyBPhone,
      partyBEmail,
      accessPin,
      formData,
    } = body || {};

    if (!templateId || !title || !formData || typeof formData !== "object" || Array.isArray(formData)) {
      return NextResponse.json(
        { error: "필수 계약 정보가 누락되었습니다." },
        { status: 400 }
      );
    }

    // formData 내 위조 가능한 서명·도장·로고 이미지 키 제거 (H-3 차단)
    const sanitizedFormData = sanitizeIncomingFormData(formData);

    // JSONB / R2 스토리지 폭탄(DoS) 차단: 본문 데이터 최대 150KB 제한
    const serializedFormSize = Buffer.byteLength(JSON.stringify(sanitizedFormData), "utf8");
    if (serializedFormSize > 150_000) {
      return NextResponse.json(
        { error: "계약서 본문 데이터 용량이 허용 범위(150KB)를 초과했습니다." },
        { status: 413 }
      );
    }

    if (!isValidRequiredSignatureDataUrl(partyASignature)) {
      return NextResponse.json(
        { error: "유효한 발송자 전자서명 이미지(PNG/JPEG/WebP)를 먼저 날인해 주세요." },
        { status: 400 }
      );
    }

    const verifiedPartyAUserId = authUser ? authUser.id : "";

    const enrichedFormData = {
      ...sanitizedFormData,
      partyAEmail: (authUser?.email || partyAEmail || sanitizedFormData?.email || "").trim().toLowerCase(),
      partyBEmail: (partyBEmail || "").trim().toLowerCase(),
    };

    const contractId = `cnt_${Date.now()}_${crypto.randomBytes(6).toString("hex")}`;
    const signToken = `sig_${crypto.randomBytes(20).toString("hex")}`;
    const safePin = accessPin ? String(accessPin).trim().slice(0, 12) : "";

    // Cloudflare R2에 발송 시점 계약서 스냅샷 백업
    const r2Key = await uploadContractSnapshotToR2(contractId, {
      id: contractId,
      templateId: String(templateId).slice(0, 64),
      title: String(title).slice(0, 200),
      status: "WAITING_PARTY_B",
      partyAName,
      partyACompany,
      partyABno,
      partyAPhone,
      partyAEmail: enrichedFormData.partyAEmail,
      partyASignature,
      partyAIp: ip,
      partyBName,
      partyBCompany,
      partyBBno,
      partyBPhone,
      partyBEmail: enrichedFormData.partyBEmail,
      formData: enrichedFormData,
      createdAt: new Date().toISOString(),
    });

    const newContract = await createContract({
      id: contractId,
      templateId: String(templateId).slice(0, 64),
      title: String(title).slice(0, 200),
      partyAName: String(partyAName || "").slice(0, 120),
      partyACompany: String(partyACompany || "").slice(0, 120),
      partyABno: String(partyABno || "").slice(0, 32),
      partyAPhone: String(partyAPhone || "").slice(0, 32),
      partyASignature,
      partyAIp: ip,
      partyAUserId: verifiedPartyAUserId,
      partyBName: String(partyBName || "").slice(0, 120),
      partyBCompany: String(partyBCompany || "").slice(0, 120),
      partyBBno: String(partyBBno || "").slice(0, 32),
      partyBPhone: String(partyBPhone || "").slice(0, 32),
      formData: enrichedFormData,
      signToken,
      accessPin: safePin,
      r2Key: r2Key || "",
    });

    const baseOrigin = getSafeBaseOrigin(request);
    const signUrl = `${baseOrigin}/sign/${signToken}`;

    return NextResponse.json({
      success: true,
      contractId,
      signToken,
      signUrl,
      accessPin: safePin,
      r2Key: r2Key || "",
      title: newContract.title,
      status: newContract.status,
      createdAt: newContract.created_at,
    });
  } catch (err) {
    console.error("Failed to create contract:", err);
    return NextResponse.json(
      { error: "계약서 생성 중 일시적인 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}
