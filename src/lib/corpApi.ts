import { consumeExternalApiBudget } from "./externalApiBudget";

export interface CorpBasicOutline {
  crno: string;            // 법인등록번호
  corpNm: string;          // 법인명
  corpEnm?: string;        // 영문법인명
  bizrNo: string;          // 사업자등록번호
  enpRprFnm: string;       // 대표자명
  enpBsadr: string;        // 주소
  enpEstbDt: string;       // 설립일자
  enpIndyNm: string;       // 업종명
  enpEntprScaleNm?: string;// 기업규모명 (대기업, 중소기업 등)

  // 방대함 대응을 위한 추가 칼럼들
  fssCorpUnqNo?: string;   // 금융감독원 고유번호 (DART 8자리 corp_code)
  sicCd?: string;          // 표준산업분류코드 (KSIC)
  basDt?: string;          // 기준일자
  enpPbncYn?: string;      // 기업공개여부 (Y/N)
  enpDivNm?: string;       // 기업구분명 (주식회사 등)
  enpHpaddr?: string;      // 홈페이지주소
  enpTlno?: string;        // 전화번호
  enpFxno?: string;        // 팩스번호
  enpPncd?: string;        // 우편번호
  enpStacNm?: string;      // 결산월
  enpMainBizNm?: string;   // 주요사업내용
  enpKosdaqYn?: string;    // 코스닥여부 (Y/N)
  enpKoseYn?: string;      // 거래소여부 (Y/N)
  enpKonexYn?: string;     // 코넥스여부 (Y/N)

  // 금융위 공시 거버넌스·신용·급여 지표 (Phase 4-A)
  auditorName?: string | null;  // 외부감사인 (actnAudpnNm)
  auditOpinion?: string | null; // 감사의견 (audtRptOpnnCtt)
  mainBank?: string | null;     // 주거래은행 (enpMntrBnkNm)
  fscAvgSalary?: number | null; // 금융위 공시 1인 평균급여액 (원, enpPn1AvgSlryAmt)
  fscAvgTenure?: string | null; // 평균 근속연수 (empeAvgCnwkTermCtt)
  fscEmployees?: number | null; // 금융위 공시 종업원수 (enpEmpeCnt)
  listingDate?: string | null;  // 상장일자 (enpXchgLstgDt || enpKosdaqLstgDt || enpKrxLstgDt, YYYYMMDD)
}

export interface CorpFinanceDetail {
  year: number;
  revenue: number;         // 매출액 (억 원)
  operatingIncome: number; // 영업이익 (억 원, 손실인 경우 음수)
  netIncome: number;       // 당기순이익 (억 원, 손실인 경우 음수)
  totalAssets: number;     // 자산총계 (억 원)
  totalLiabilities: number;// 부채총계 (억 원)
  totalEquity: number;     // 자본총계 (억 원)
}

const SERVICE_KEY = process.env.DATA_PORTAL_SERVICE_KEY || "";
const CORP_OUTLINE_TIMEOUT_MS = 5000;
const CORP_FINANCE_TIMEOUT_MS = 5500;
const CORP_SEARCH_TIMEOUT_MS = 4500;

export function cleanFscText(raw: unknown): string | null {
  const s = String(raw ?? "").trim();
  if (
    !s ||
    s === "-" ||
    s === "N/A" ||
    s === "NULL" ||
    s === "null" ||
    s === "해당없음" ||
    s === "없음" ||
    s === "미상"
  ) {
    return null;
  }
  return s;
}

export function parseFscPositiveInt(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw).replace(/[^0-9.-]/g, "").trim();
  if (!cleaned) return null;
  const num = Math.round(Number(cleaned));
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
}

export function cleanFscTenure(raw: unknown): string | null {
  const cleaned = cleanFscText(raw);
  if (!cleaned) return null;
  if (/^0+(?:\.0+)?(?:\s*년)?$/.test(cleaned)) return null;
  return cleaned;
}

export function cleanFscListingDate(raw: unknown): string | null {
  const cleaned = cleanFscText(raw);
  if (!cleaned) return null;
  const digits = cleaned.replace(/[^0-9]/g, "");
  if (digits.length >= 8) {
    return digits.slice(0, 8);
  }
  return cleaned.slice(0, 20);
}

export function extractFscRichFields(item: any): {
  auditorName: string | null;
  auditOpinion: string | null;
  mainBank: string | null;
  fscAvgSalary: number | null;
  fscAvgTenure: string | null;
  fscEmployees: number | null;
  listingDate: string | null;
} {
  return {
    auditorName: cleanFscText(item?.actnAudpnNm),
    auditOpinion: cleanFscText(item?.audtRptOpnnCtt),
    mainBank: cleanFscText(item?.enpMntrBnkNm),
    fscAvgSalary: parseFscPositiveInt(item?.enpPn1AvgSlryAmt),
    fscAvgTenure: cleanFscTenure(item?.empeAvgCnwkTermCtt),
    fscEmployees: parseFscPositiveInt(item?.enpEmpeCnt),
    listingDate:
      cleanFscListingDate(item?.enpXchgLstgDt) ||
      cleanFscListingDate(item?.enpKosdaqLstgDt) ||
      cleanFscListingDate(item?.enpKrxLstgDt),
  };
}

function extractListingFlags(item: any): {
  enpPbncYn: string;
  enpKoseYn: string;
  enpKosdaqYn: string;
  enpKonexYn: string;
} {
  const mrktDcd = String(item?.corpRegMrktDcd || "").trim().toUpperCase();
  const mrktDcdNm = String(item?.corpRegMrktDcdNm || "").trim();
  const hasKose =
    (Boolean(String(item?.enpXchgLstgDt || "").trim()) && !String(item?.enpXchgLstgAbolDt || "").trim()) ||
    mrktDcd === "Y" ||
    mrktDcd === "P" ||
    mrktDcdNm.includes("유가");
  const hasKosdaq =
    (Boolean(String(item?.enpKosdaqLstgDt || "").trim()) && !String(item?.enpKosdaqLstgAbolDt || "").trim()) ||
    mrktDcd === "K" ||
    mrktDcd === "A" ||
    mrktDcdNm.includes("코스닥");
  const hasKonex =
    (Boolean(String(item?.enpKrxLstgDt || "").trim()) && !String(item?.enpKrxLstgAbolDt || "").trim()) ||
    mrktDcd === "N" ||
    mrktDcdNm.includes("코넥스");
  const rawPbnc = String(item?.enpPbncYn || "").trim().toUpperCase();
  const enpPbncYn = rawPbnc === "Y" || rawPbnc === "N"
    ? rawPbnc
    : (hasKose || hasKosdaq || hasKonex ? "Y" : "N");

  return {
    enpPbncYn,
    enpKoseYn: hasKose ? "Y" : "N",
    enpKosdaqYn: hasKosdaq ? "Y" : "N",
    enpKonexYn: hasKonex ? "Y" : "N",
  };
}

/**
 * 1. 금융위원회 기업기본정보 API를 조회하여 법인 기본 개요를 반환합니다.
 */
export async function getCorpBasicOutline(bizrNo: string, crno?: string): Promise<CorpBasicOutline | null> {
  const cleanBNo = bizrNo.replace(/[^0-9]/g, "");
  const rawCrno = crno ? crno.replace(/[^0-9]/g, "") : "";
  const cleanCrno = /^0+$/.test(rawCrno) ? "" : rawCrno;
  
  if (cleanBNo.length !== 10 && cleanCrno.length !== 13) return null;

  // getCorpOutline_V2는 crno 외에 bzno(사업자등록번호) 필터도 지원합니다.
  // 최신 분기/반기 행에 감사인·주거래은행 등이 비어 있는 경우를 보완하기 위해 1회 호출로 최대 5행 조회 후 비어 있는 항목만 보충합니다.
  let url = `https://apis.data.go.kr/1160100/service/GetCorpBasicInfoService_V2/getCorpOutline_V2?serviceKey=${SERVICE_KEY}&pageNo=1&numOfRows=5&resultType=json`;
  if (cleanCrno.length === 13) {
    url += `&crno=${cleanCrno}`;
  } else if (cleanBNo.length === 10) {
    url += `&bzno=${cleanBNo}`;
  } else {
    return null;
  }

  const budget = consumeExternalApiBudget("fsc_data_portal", {
    maxPerMinute: 90,
    maxPerHour: 1500,
  });
  if (!budget.allowed) {
    console.warn(
      `[corpApi] Global FSC budget exhausted in getCorpBasicOutline (retryAfter=${budget.retryAfterSec}s)`
    );
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CORP_OUTLINE_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        "Accept": "application/json",
      },
      cache: "no-store",
      signal: controller.signal,
    });

    if (!response.ok) {
      console.error(`CorpBasic API HTTP error: ${response.status}`);
      return null;
    }

    const text = await response.text();
    if (text.includes("<resultCode>") && !text.includes("NORMAL SERVICE")) {
      console.error("CorpBasic API XML Error Response:", text);
      return null;
    }

    let json;
    try {
      json = JSON.parse(text);
    } catch (e) {
      return null;
    }

    const items = json?.response?.body?.items?.item;
    const itemList = Array.isArray(items)
      ? items
      : items && typeof items === "object"
        ? [items]
        : [];
    if (itemList.length > 0) {
      const item = itemList[0];
      const baseAddr = (item.enpBsadr || "").trim();
      const dtlAddr = (item.enpDtadr || "").trim();
      const fullAddr = dtlAddr && !baseAddr.includes(dtlAddr) ? `${baseAddr} ${dtlAddr}`.trim() : baseAddr;
      const validCrno = item.crno && !/^0+$/.test(String(item.crno).replace(/[^0-9]/g, "")) ? item.crno : "";
      const fssCorpUnqNo = String(item.fssCorpUnqNo || "").trim();
      const sicCd = String(item.sicCd || "").trim();
      const listingFlags = extractListingFlags(item);
      const richFields = extractFscRichFields(item);
      for (const fallbackItem of itemList.slice(1)) {
        const extra = extractFscRichFields(fallbackItem);
        if (!richFields.auditorName && extra.auditorName) richFields.auditorName = extra.auditorName;
        if (!richFields.auditOpinion && extra.auditOpinion) richFields.auditOpinion = extra.auditOpinion;
        if (!richFields.mainBank && extra.mainBank) richFields.mainBank = extra.mainBank;
        if (!richFields.fscAvgSalary && extra.fscAvgSalary) richFields.fscAvgSalary = extra.fscAvgSalary;
        if (!richFields.fscAvgTenure && extra.fscAvgTenure) richFields.fscAvgTenure = extra.fscAvgTenure;
        if (!richFields.fscEmployees && extra.fscEmployees) richFields.fscEmployees = extra.fscEmployees;
        if (!richFields.listingDate && extra.listingDate) richFields.listingDate = extra.listingDate;
      }
      return {
        crno: validCrno,
        corpNm: item.enpPbanCmpyNm || item.corpNm || "",
        corpEnm: item.corpEnsnNm || item.corpEnm || "",
        bizrNo: item.bzno || item.bizrNo || cleanBNo,
        enpRprFnm: item.enpRprFnm || "",
        enpBsadr: fullAddr,
        enpEstbDt: item.enpEstbDt || "",
        enpIndyNm: item.sicNm || item.enpIndyNm || sicCd || "",
        enpEntprScaleNm: item.smenpYn === "Y" ? "중소기업" : "일반기업",
        fssCorpUnqNo,
        sicCd,
        basDt: item.basDt || item.lastOpegDt || item.fssCorpChgDtm || "",
        enpDivNm: item.corpDcdNm || item.enpDivNm || "",
        enpHpaddr: item.enpHmpgUrl || "",
        enpTlno: item.enpTlno || "",
        enpFxno: item.enpFxno || "",
        enpPncd: item.enpOzpno || "",
        enpStacNm: item.enpStacMm ? `${item.enpStacMm}월 결산` : "",
        enpMainBizNm: item.enpMainBizNm || "",
        ...listingFlags,
        ...richFields,
      };
    }

    return null;
  } catch (error) {
    console.error("Failed to fetch corp basic outline:", error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 2. 금융위원회 기업 재무정보 API를 조회하여 최근 최대 10개년의 상세 재무 내역(자산, 부채, 자본, 매출, 영업이익, 당기순이익)을 반환합니다.
 */
export async function getCorpFinanceInfo(crno: string): Promise<CorpFinanceDetail[]> {
  const cleanCrno = crno.replace(/[^0-9]/g, "");
  if (cleanCrno.length !== 13 || /^0+$/.test(cleanCrno)) return [];

  // 요약재무제표조회 API 활용 (V2)
  const budget = consumeExternalApiBudget("fsc_data_portal", {
    maxPerMinute: 90,
    maxPerHour: 1500,
  });
  if (!budget.allowed) {
    console.warn(
      `[corpApi] Global FSC budget exhausted in getCorpFinanceInfo (retryAfter=${budget.retryAfterSec}s)`
    );
    return [];
  }

  const url = `https://apis.data.go.kr/1160100/service/GetFinaStatInfoService_V2/getSummFinaStat_V2?serviceKey=${SERVICE_KEY}&pageNo=1&numOfRows=50&resultType=json&crno=${cleanCrno}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CORP_FINANCE_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        "Accept": "application/json",
      },
      cache: "no-store",
      signal: controller.signal,
    });

    if (!response.ok) {
      console.error(`CorpFinance API HTTP error: ${response.status}`);
      return [];
    }

    const text = await response.text();
    if (text.includes("<resultCode>") && !text.includes("NORMAL SERVICE")) {
      console.error("CorpFinance API XML Error Response:", text);
      return [];
    }

    let json;
    try {
      json = JSON.parse(text);
    } catch (e) {
      return [];
    }

    const items = json?.response?.body?.items?.item;
    const itemList = Array.isArray(items)
      ? items
      : items && typeof items === "object"
        ? [items]
        : [];
    if (itemList.length === 0) return [];

    const history: CorpFinanceDetail[] = [];
    const yearMap = new Map<number, any>();

    itemList.forEach((item: any) => {
      const year = parseInt(item.bizYear || item.bsnsYear, 10);
      if (!year) return;

      const code = String(item.fnclDcd || "").trim(); // 110: 연결요약재무제표, 120: 요약재무제표
      const existing = yearMap.get(year);
      const existingCode = existing ? String(existing.fnclDcd || "").trim() : "";

      // 연결요약재무제표(110)를 최우선적으로 가져오고, 없으면 일반요약재무제표(120) 사용
      if (existing && existingCode === "110" && code !== "110") {
        return;
      }
      // 동일 구분 코드에서 유효 매출 행을 0원 행으로 덮어쓰는 경우 방어
      if (
        existing &&
        existingCode === code &&
        parseFloat(existing.enpSaleAmt || "0") > 0 &&
        parseFloat(item.enpSaleAmt || "0") <= 0
      ) {
        return;
      }

      yearMap.set(year, item);
    });

    yearMap.forEach((item, year) => {
      const to100M = (valStr: string) => {
        const val = parseFloat(valStr || "0");
        return Math.round((val / 100000000) * 10) / 10;
      };

      const revenue = to100M(item.enpSaleAmt); // 매출액
      const operatingIncome = to100M(item.enpBzopPft); // 영업이익
      const netIncome = to100M(item.enpCrtmNpf); // 당기순이익
      const totalAssets = to100M(item.enpTastAmt); // 자산총계
      const totalLiabilities = to100M(item.enpTdbtAmt); // 부채총계
      const totalEquity = to100M(item.enpTcptAmt); // 자본총계

      history.push({
        year,
        revenue,
        operatingIncome,
        netIncome,
        totalAssets,
        totalLiabilities,
        totalEquity
      });
    });

    // 과거 연도 순 정렬 후 최근 최대 10개년 데이터 반환
    history.sort((a, b) => a.year - b.year);

    return history.slice(-10);
  } catch (error) {
    console.error("Failed to fetch corp finance info:", error);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

const corpSearchCache = new Map<string, { expiresAt: number; items: CorpBasicOutline[] }>();
const CORP_SEARCH_CACHE_TTL_MS = 10 * 60 * 1000; // 10분 서버 메모리 캐시

/**
 * 3. 금융위원회 기업기본정보 API를 조회하여 법인명(상호명)으로 기업 목록을 검색합니다.
 */
export async function searchCorpOutline(corpNm: string): Promise<CorpBasicOutline[]> {
  if (!corpNm || corpNm.trim().length < 2) return [];

  const cleanQuery = corpNm
    .replace(/주식회사|\(주\)|（주）|유한회사|\(유\)/g, "")
    .trim();
  const effectiveQuery = cleanQuery.length >= 2 ? cleanQuery : corpNm.trim();
  const cacheKey = effectiveQuery.toLowerCase();
  const now = Date.now();
  const cached = corpSearchCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.items;
  }

  const searchBudget = consumeExternalApiBudget("fsc_corp_search", {
    maxPerMinute: 45,
    maxPerHour: 600,
  });
  if (!searchBudget.allowed) {
    console.warn(
      `[corpApi] Global FSC search budget exhausted in searchCorpOutline (retryAfter=${searchBudget.retryAfterSec}s)`
    );
    return [];
  }

  const portalBudget = consumeExternalApiBudget("fsc_data_portal", {
    maxPerMinute: 90,
    maxPerHour: 1500,
  });
  if (!portalBudget.allowed) {
    console.warn(
      `[corpApi] Global FSC portal budget exhausted in searchCorpOutline (retryAfter=${portalBudget.retryAfterSec}s)`
    );
    return [];
  }

  const encodedCorpNm = encodeURIComponent(effectiveQuery);
  const url = `https://apis.data.go.kr/1160100/service/GetCorpBasicInfoService_V2/getCorpOutline_V2?serviceKey=${SERVICE_KEY}&pageNo=1&numOfRows=30&resultType=json&corpNm=${encodedCorpNm}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), CORP_SEARCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        "Accept": "application/json",
      },
      next: { revalidate: 3600 },
      signal: controller.signal,
    });

    if (!response.ok) {
      console.error(`searchCorpOutline HTTP error: ${response.status}`);
      return [];
    }

    const text = await response.text();
    if (text.includes("<resultCode>") && !text.includes("NORMAL SERVICE")) {
      console.error("searchCorpOutline XML Error Response:", text);
      return [];
    }

    let json;
    try {
      json = JSON.parse(text);
    } catch (e) {
      return [];
    }

    const items = json?.response?.body?.items?.item;
    if (items) {
      const list = Array.isArray(items) ? items : [items];
      const byBzno = new Map<string, CorpBasicOutline>();
      for (const item of list) {
        const bzno = String(item.bzno || item.bizrNo || "").replace(/[^0-9]/g, "");
        if (bzno.length !== 10 || byBzno.has(bzno)) continue;
        const baseAddr = (item.enpBsadr || "").trim();
        const dtlAddr = (item.enpDtadr || "").trim();
        const fullAddr = dtlAddr && !baseAddr.includes(dtlAddr) ? `${baseAddr} ${dtlAddr}`.trim() : baseAddr;
        const rawName = item.enpPbanCmpyNm || item.corpNm || "";
        const corpNmFormatted =
          item.corpDcdNm === "주식회사" && !rawName.includes("주식회사") && !rawName.includes("(주)")
            ? `${rawName} 주식회사`
            : rawName;
        const fssCorpUnqNo = String(item.fssCorpUnqNo || "").trim();
        const sicCd = String(item.sicCd || "").trim();
        const listingFlags = extractListingFlags(item);
        const richFields = extractFscRichFields(item);
        byBzno.set(bzno, {
          crno: item.crno && !/^0+$/.test(String(item.crno).replace(/[^0-9]/g, "")) ? item.crno : "",
          corpNm: corpNmFormatted,
          corpEnm: item.corpEnsnNm || item.corpEnm || "",
          bizrNo: bzno,
          enpRprFnm: item.enpRprFnm || "-",
          enpBsadr: fullAddr || "-",
          enpEstbDt: item.enpEstbDt || "",
          enpIndyNm: item.sicNm || item.enpIndyNm || sicCd || "",
          enpEntprScaleNm: item.smenpYn === "Y" ? "중소기업" : "일반기업",
          fssCorpUnqNo,
          sicCd,
          basDt: item.basDt || item.lastOpegDt || item.fssCorpChgDtm || "",
          enpDivNm: item.corpDcdNm || item.enpDivNm || "",
          enpHpaddr: item.enpHmpgUrl || "",
          enpTlno: item.enpTlno || "",
          enpFxno: item.enpFxno || "",
          enpPncd: item.enpOzpno || "",
          enpStacNm: item.enpStacMm ? `${item.enpStacMm}월 결산` : "",
          enpMainBizNm: item.enpMainBizNm || "",
          ...listingFlags,
          ...richFields,
        });
      }
      const results = Array.from(byBzno.values());
      if (corpSearchCache.size > 300) {
        const oldestKey = corpSearchCache.keys().next().value;
        if (oldestKey) corpSearchCache.delete(oldestKey);
      }
      corpSearchCache.set(cacheKey, { expiresAt: Date.now() + CORP_SEARCH_CACHE_TTL_MS, items: results });
      return results;
    }

    corpSearchCache.set(cacheKey, { expiresAt: Date.now() + CORP_SEARCH_CACHE_TTL_MS, items: [] });
    return [];
  } catch (error) {
    console.error("Failed to search corp outline by name:", error);
    return [];
  } finally {
    clearTimeout(timeoutId);
  }
}
