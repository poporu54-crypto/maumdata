import { consumeExternalApiBudget } from "./externalApiBudget";

export interface NtsCompanyStatus {
  b_no: string;
  b_stt: string; // 납세자상태 (01: 계속사업자, 02: 휴업자, 03: 폐업자, 혹은 국세청에 등록되지 않은 사업자등록번호)
  b_stt_cd: string; // 납세자상태 코드
  tax_type: string; // 과세유형메세지
  tax_type_cd: string; // 과세유형코드
  end_dt: string; // 폐업일
  utcc_yn: string; // 단위과세전환폐업여부
  tax_type_change_dt: string; // 최근과세유형전환일자
  invoice_apply_dt: string; // 세금계산서적용일자
  rbf_tax_type: string; // 직전과세유형메세지
  rbf_tax_type_cd: string; // 직전과세유형코드
}

interface NtsApiResponse {
  status_code: string;
  match_cnt?: number;
  request_cnt?: number;
  data?: NtsCompanyStatus[];
}

const SERVICE_KEY = process.env.DATA_PORTAL_SERVICE_KEY || "";
const API_URL = `https://api.odcloud.kr/api/nts-businessman/v1/status?serviceKey=${SERVICE_KEY}`;
const NTS_SINGLE_TIMEOUT_MS = 5000;
const NTS_BATCH_TIMEOUT_MS = 6000;

/**
 * 사업자등록번호(10자리 숫자만)를 받아 국세청 실시간 상태 조회를 수행합니다.
 * @param bNo 사업자등록번호
 */
export async function getNtsCompanyStatus(bNo: string): Promise<NtsCompanyStatus | null> {
  // 하이픈 제거
  const cleanBNo = bNo.replace(/[^0-9]/g, "");
  
  if (cleanBNo.length !== 10) {
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NTS_SINGLE_TIMEOUT_MS);

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
      },
      body: JSON.stringify({
        b_no: [cleanBNo],
      }),
      // 실시간 데이터 조회이므로 next 캐싱을 방지합니다.
      cache: "no-store",
      signal: controller.signal,
    });

    if (!response.ok) {
      console.error(`NTS API HTTP Error: ${response.status} ${response.statusText}`);
      return null;
    }

    const json = (await response.json()) as NtsApiResponse;

    if (json.status_code === "OK" && json.data && json.data.length > 0) {
      return json.data[0];
    }

    return null;
  } catch (error) {
    console.error("Failed to fetch NTS company status:", error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 최대 100개의 사업자등록번호 배열을 받아 국세청 API 단 1회 배치 호출로 실시간 납세상태·과세유형을 일괄 조회합니다.
 */
export async function getNtsBatchCompanyStatus(
  rawBNos: string[]
): Promise<NtsCompanyStatus[] | null> {
  const uniqueClean = Array.from(
    new Set(
      rawBNos
        .map((v) => String(v || "").replace(/[^0-9]/g, ""))
        .filter((v) => v.length === 10)
    )
  ).slice(0, 100);

  if (uniqueClean.length === 0) {
    return [];
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NTS_BATCH_TIMEOUT_MS);

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        b_no: uniqueClean,
      }),
      cache: "no-store",
      signal: controller.signal,
    });

    if (!response.ok) {
      console.error(`NTS Batch API HTTP Error: ${response.status} ${response.statusText}`);
      return null;
    }

    const json = (await response.json()) as NtsApiResponse;
    if (json.status_code === "OK" && Array.isArray(json.data)) {
      return json.data;
    }

    return null;
  } catch (error) {
    console.error("Failed to fetch NTS batch company status:", error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export interface NtsAuthenticityResult {
  valid: boolean;
  code: string;
  status?: NtsCompanyStatus;
}

/**
 * 국세청 사업자등록정보 진위확인 API (3-Factor: 사업자등록번호 + 개업일자 + 대표자성명)
 * 공식 기업 관리자 본인인증 신청 시 1차 실명·사업자 진위 검증에 사용됩니다.
 */
export async function validateNtsBusinessAuthenticity(params: {
  bNo: string;
  startDt: string;
  pNm: string;
  bNm?: string;
}): Promise<NtsAuthenticityResult | null> {
  if (!SERVICE_KEY) {
    console.warn("[NTS Validate] DATA_PORTAL_SERVICE_KEY missing.");
    return null;
  }

  const cleanBNo = String(params.bNo || "").replace(/[^0-9]/g, "");
  const cleanStartDt = String(params.startDt || "").replace(/[^0-9]/g, "");
  const cleanPNm = String(params.pNm || "").trim();
  const cleanBNm = String(params.bNm || "").trim();

  if (cleanBNo.length !== 10 || cleanStartDt.length !== 8 || !cleanPNm) {
    return null;
  }

  const budget = consumeExternalApiBudget("nts_validate", {
    maxPerMinute: 40,
    maxPerHour: 400,
  });
  if (!budget.allowed) {
    console.warn(`[NTS Validate] Global API budget exceeded (retryAfter=${budget.retryAfterSec}s).`);
    return null;
  }

  const validateUrl = `https://api.odcloud.kr/api/nts-businessman/v1/validate?serviceKey=${SERVICE_KEY}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NTS_SINGLE_TIMEOUT_MS);

  try {
    const payload: Record<string, string> = {
      b_no: cleanBNo,
      start_dt: cleanStartDt,
      p_nm: cleanPNm,
    };
    if (cleanBNm) {
      payload.b_nm = cleanBNm;
    }

    const response = await fetch(validateUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        businesses: [payload],
      }),
      cache: "no-store",
      signal: controller.signal,
    });

    if (!response.ok) {
      console.error(`[NTS Validate] HTTP ${response.status} ${response.statusText}`);
      return null;
    }

    const json = (await response.json()) as {
      status_code?: string;
      data?: Array<{
        b_no?: string;
        valid?: string;
        valid_msg?: string;
        status?: NtsCompanyStatus;
      }>;
    };

    const first = json?.data?.[0];
    if (!first) return null;

    const code = String(first.valid || "").trim();
    return {
      valid: code === "01",
      code,
      status: first.status,
    };
  } catch (error) {
    console.error("[NTS Validate] Request failed:", error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
