import { NextResponse, NextRequest } from "next/server";
import { createContract, getTemplateByIdFromDB } from "@/lib/db";
import { getTemplateById } from "@/app/form/templatesData";
import { uploadContractSnapshotToR2 } from "@/lib/r2";
import { consumeExternalApiBudget } from "@/lib/externalApiBudget";
import { hasMaliciousValueDeep, validateSignatureDataUrl } from "@/lib/inputGuard";
import crypto from "crypto";
import {
  checkRateLimit,
  getAuthenticatedContractUser,
  getClientIp,
  getSafeBaseOrigin,
  isAdminRequest,
} from "@/lib/sessionAuth";
import { guardApiRequest } from "@/lib/apiBotGuard";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" };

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
    const admin = isAdminRequest(request);

    // 분산 프록시 IP의 R2·DB 쓰레기 폭탄 차단용 전역 슬라이딩 윈도우 상한
    if (!admin) {
      const globalBudget = authUser
        ? consumeExternalApiBudget("api_contract_create_auth_global", {
            maxPerMinute: 40,
            maxPerHour: 300,
          })
        : consumeExternalApiBudget("api_contract_create_guest_global", {
            maxPerMinute: 12,
            maxPerHour: 60,
          });
      if (!globalBudget.allowed) {
        return NextResponse.json(
          {
            error: `계약서 생성 요청이 일시적으로 집중되었습니다. ${globalBudget.retryAfterSec}초 후 다시 시도해 주세요.`,
          },
          {
            status: 429,
            headers: {
              ...NO_STORE_HEADERS,
              "Retry-After": String(globalBudget.retryAfterSec),
            },
          }
        );
      }
    }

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
              ...NO_STORE_HEADERS,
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
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const cleanTemplateId = String(templateId).trim().slice(0, 64);
    const validTemplate =
      getTemplateById(cleanTemplateId) || (await getTemplateByIdFromDB(cleanTemplateId));
    if (!validTemplate) {
      return NextResponse.json(
        { error: "존재하지 않는 계약 서식입니다." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    // formData 내 위조 가능한 서명·도장·로고 이미지 키 제거 (H-3 차단)
    const sanitizedFormData = sanitizeIncomingFormData(formData);

    if (
      hasMaliciousValueDeep([
        title,
        partyAName,
        partyACompany,
        partyABno,
        partyAPhone,
        partyAEmail,
        partyBName,
        partyBCompany,
        partyBBno,
        partyBPhone,
        partyBEmail,
        sanitizedFormData,
      ])
    ) {
      return NextResponse.json(
        { error: "허용되지 않는 스크립트 또는 HTML 태그가 포함되어 있습니다." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    // JSONB / R2 스토리지 폭탄(DoS) 차단: 본문 데이터 최대 150KB 제한
    const serializedFormSize = Buffer.byteLength(JSON.stringify(sanitizedFormData), "utf8");
    if (serializedFormSize > 150_000) {
      return NextResponse.json(
        { error: "계약서 본문 데이터 용량이 허용 범위(150KB)를 초과했습니다." },
        { status: 413, headers: NO_STORE_HEADERS }
      );
    }

    const sigValidation = validateSignatureDataUrl(partyASignature);
    if (!sigValidation.ok) {
      return NextResponse.json(
        { error: sigValidation.reason },
        { status: 400, headers: NO_STORE_HEADERS }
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
      templateId: cleanTemplateId,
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
      templateId: cleanTemplateId,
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

    return NextResponse.json(
      {
        success: true,
        contractId,
        signToken,
        signUrl,
        accessPin: safePin,
        r2Key: r2Key || "",
        title: newContract.title,
        status: newContract.status,
        createdAt: newContract.created_at,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("Failed to create contract:", err);
    return NextResponse.json(
      { error: "계약서 생성 중 일시적인 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}
