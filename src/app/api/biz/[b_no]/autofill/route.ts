import { NextRequest, NextResponse } from "next/server";
import { guardApiRequest } from "@/lib/apiBotGuard";
import { validateBizrNo } from "@/lib/bizValidation";
import { query } from "@/lib/db";
import { getNtsCompanyStatus } from "@/lib/ntsApi";
import { getCorpBasicOutline } from "@/lib/corpApi";
import { consumeExternalApiBudget } from "@/lib/externalApiBudget";
import { isAdminRequest } from "@/lib/sessionAuth";

export const dynamic = "force-dynamic";

export interface BizAutofillResponse {
  found: boolean;
  bNo?: string;
  formattedBNo?: string;
  companyName?: string;
  representative?: string;
  address?: string;
  sector?: string;
  bizType?: string;
  tel?: string;
  email?: string;
  crno?: string;
  bStt?: string;
  bSttCd?: string;
  taxType?: string;
  error?: string;
}

const PLACEHOLDER_STRINGS = new Set([
  "",
  "-",
  "--",
  "N/A",
  "n/a",
  "NULL",
  "null",
  "undefined",
  "해당없음",
  "없음",
  "미상",
  "미등록",
  "상호 정보 없음",
  "상호 미등록 사업자",
  "대표자 정보 없음",
  "대표자 미상",
  "주소 정보 없음",
  "업종 정보 없음",
  "업종 미분류",
  "기타 업종",
  "알 수 없음",
]);

function cleanValue(raw: unknown): string {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed || PLACEHOLDER_STRINGS.has(trimmed)) return "";
  return trimmed;
}

function maskEmailPii(raw: unknown): string {
  const cleaned = cleanValue(raw);
  if (!cleaned) return "";
  const atIdx = cleaned.indexOf("@");
  if (atIdx <= 0 || atIdx === cleaned.length - 1) return "";
  const local = cleaned.slice(0, atIdx);
  const domain = cleaned.slice(atIdx + 1);
  if (!domain.includes(".")) return "";
  const visiblePrefix = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visiblePrefix}***@${domain}`;
}

function cleanCrno(raw: unknown): string {
  const digits = String(raw ?? "").replace(/[^0-9]/g, "");
  if (digits.length !== 13 || /^0+$/.test(digits)) return "";
  return `${digits.slice(0, 6)}-${digits.slice(6)}`;
}

function formatBNo(cleanBNo: string): string {
  return `${cleanBNo.slice(0, 3)}-${cleanBNo.slice(3, 5)}-${cleanBNo.slice(5)}`;
}

function resolveStatusLabel(rawStt: string, sttCd: string): string {
  if (rawStt) return rawStt;
  if (sttCd === "01") return "계속사업자";
  if (sttCd === "02") return "휴업자";
  if (sttCd === "03") return "폐업자";
  return "";
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallback);
      }
    }, ms);
    promise
      .then((value) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(value);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(fallback);
        }
      });
  });
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ b_no: string }> }
) {
  const blocked = guardApiRequest(request, {
    bucket: "biz_autofill",
    maxRequests: 30,
    windowMs: 60_000,
    mode: "same-origin",
    rateLimitMessage: "사업자 자동입력 조회 요청이 너무 빠릅니다. 잠시 후 다시 시도해 주세요.",
  });
  if (blocked) return blocked;

  const resolvedParams = await params;
  const cleanBNo = String(resolvedParams?.b_no || "").replace(/[^0-9]/g, "");

  if (cleanBNo.length !== 10 || !validateBizrNo(cleanBNo)) {
    return NextResponse.json(
      {
        found: false,
        error: "유효하지 않은 사업자등록번호입니다. 10자리 숫자를 정확히 입력해 주세요.",
      } satisfies BizAutofillResponse,
      {
        status: 400,
        headers: { "Cache-Control": "private, no-store" },
      }
    );
  }

  try {
    // 1. Primary Key 단건 조회 (~1ms, Seq Scan 0건)
    const dbRes = await query(
      `SELECT b_no, b_nm, p_nm, b_adr, b_sector, b_type, main_biz,
              tax_type, b_stt, b_stt_cd, tel_no, enp_tlno, phone_override, rep_email, crno
       FROM public.businesses
       WHERE b_no = $1
       LIMIT 1`,
      [cleanBNo]
    );

    const row = dbRes.rows[0];
    if (row) {
      const bSttCd = cleanValue(row.b_stt_cd);
      const bStt = resolveStatusLabel(cleanValue(row.b_stt), bSttCd);
      const sector = cleanValue(row.b_sector) || cleanValue(row.main_biz);
      const bizType = cleanValue(row.b_type) || cleanValue(row.main_biz);
      const tel = cleanValue(row.phone_override) || cleanValue(row.tel_no) || cleanValue(row.enp_tlno);

      return NextResponse.json(
        {
          found: true,
          bNo: cleanBNo,
          formattedBNo: formatBNo(cleanBNo),
          companyName: cleanValue(row.b_nm),
          representative: cleanValue(row.p_nm),
          address: cleanValue(row.b_adr),
          sector,
          bizType,
          tel,
          email: maskEmailPii(row.rep_email),
          crno: cleanCrno(row.crno),
          bStt,
          bSttCd,
          taxType: cleanValue(row.tax_type),
        } satisfies BizAutofillResponse,
        {
          headers: { "Cache-Control": "private, max-age=300" },
        }
      );
    }

    // 2. DB 미등재 사업자는 국세청 실시간 상태 + 금융위 법인개요 읽기 전용 병렬 조회 (5초 타임아웃)
    if (!isAdminRequest(request)) {
      const externalBudget = consumeExternalApiBudget("api_biz_autofill_external", {
        maxPerMinute: 60,
        maxPerHour: 800,
      });
      if (!externalBudget.allowed) {
        console.warn(
          `[/api/biz/[b_no]/autofill] Global external API budget exhausted (retryAfter=${externalBudget.retryAfterSec}s)`
        );
        return NextResponse.json(
          {
            found: false,
            error: `실시간 외부 공공기관 조회 한도가 일시적으로 초과되었습니다. ${externalBudget.retryAfterSec}초 후 다시 시도해 주세요.`,
          } satisfies BizAutofillResponse,
          {
            status: 429,
            headers: {
              "Cache-Control": "private, no-store",
              "Retry-After": String(externalBudget.retryAfterSec),
            },
          }
        );
      }
    }

    const [nts, corp] = await Promise.all([
      withTimeout(getNtsCompanyStatus(cleanBNo), 5000, null),
      withTimeout(getCorpBasicOutline(cleanBNo), 5000, null),
    ]);

    const ntsSttCd = cleanValue(nts?.b_stt_cd);
    const ntsStt = resolveStatusLabel(cleanValue(nts?.b_stt), ntsSttCd);
    const ntsTaxType = cleanValue(nts?.tax_type);
    const corpName = cleanValue(corp?.corpNm);

    // 국세청 등록 상태 코드(01/02/03)도 없고 금융위 법인정보도 없으면 미등록 404 반환
    const hasValidNtsRegistration = Boolean(ntsSttCd);
    const hasValidCorpInfo = Boolean(corpName);

    if (!hasValidNtsRegistration && !hasValidCorpInfo) {
      return NextResponse.json(
        {
          found: false,
          error: "국세청에 등록된 사업자 정보를 찾을 수 없습니다.",
        } satisfies BizAutofillResponse,
        {
          status: 404,
          headers: { "Cache-Control": "private, no-store" },
        }
      );
    }

    return NextResponse.json(
      {
        found: true,
        bNo: cleanBNo,
        formattedBNo: formatBNo(cleanBNo),
        companyName: corpName,
        representative: cleanValue(corp?.enpRprFnm),
        address: cleanValue(corp?.enpBsadr),
        sector: cleanValue(corp?.enpIndyNm),
        bizType: cleanValue(corp?.enpMainBizNm),
        tel: cleanValue(corp?.enpTlno),
        email: "",
        crno: cleanCrno(corp?.crno),
        bStt: ntsStt,
        bSttCd: ntsSttCd,
        taxType: hasValidNtsRegistration ? ntsTaxType : "",
      } satisfies BizAutofillResponse,
      {
        headers: { "Cache-Control": "private, max-age=300" },
      }
    );
  } catch (err) {
    console.error("[/api/biz/[b_no]/autofill] Error:", err);
    return NextResponse.json(
      {
        found: false,
        error: "사업자 정보를 불러오는 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.",
      } satisfies BizAutofillResponse,
      {
        status: 500,
        headers: { "Cache-Control": "private, no-store" },
      }
    );
  }
}
