import { query } from "@/lib/db";

const DART_API_BASE = "https://opendart.fss.or.kr/api";
const FSC_SUBS_API_URL =
  "https://apis.data.go.kr/1160100/service/GetCorpBasicInfoService_V2/getConsSubsComp_V2";
const DEFAULT_TIMEOUT_MS = 5000;

function getDartApiKey(): string {
  return (process.env.DART_API_KEY || "").trim();
}

function getPortalServiceKey(): string {
  return (process.env.DATA_PORTAL_SERVICE_KEY || "").trim();
}

function cleanText(raw: unknown): string | null {
  const s = String(raw ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (
    !s ||
    s === "-" ||
    s === "N/A" ||
    s === "NULL" ||
    s === "null" ||
    s === "해당없음" ||
    s === "없음"
  ) {
    return null;
  }
  return s;
}

function parseNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!s || s === "-" || s === "N/A" || s.includes("#")) return null;
  const normalized = s.replace(/,/g, "").replace(/\s+/g, "");
  if (!normalized || !/^-?\d+(?:\.\d+)?$/.test(normalized)) return null;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

function toEokWon(won: number | null): number {
  if (won === null || !Number.isFinite(won)) return 0;
  return Math.round((won / 100_000_000) * 10) / 10;
}

function roundTo(val: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

function normalizeUrl(raw: unknown): string | null {
  const text = cleanText(raw);
  if (!text || text.length < 4 || !text.includes(".")) return null;
  if (/^https?:\/\//i.test(text)) return text;
  return `https://${text}`;
}

async function fetchJsonWithTimeout<T = any>(
  url: string,
  label: string,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) {
      console.warn(`[dartGoldmine] ${label} HTTP ${res.status}`);
      return null;
    }
    const text = await res.text();
    if (!text) return null;
    if (text.includes("<resultCode>") && !text.includes("NORMAL SERVICE")) {
      console.warn(`[dartGoldmine] ${label} XML error response`);
      return null;
    }
    return JSON.parse(text) as T;
  } catch (err: any) {
    const reason = err?.name === "AbortError" ? "timeout" : (err?.message || "fetch error");
    console.warn(`[dartGoldmine] ${label} failed: ${reason}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchDartEndpoint(
  endpoint: string,
  params: Record<string, string>,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<any | null> {
  const apiKey = getDartApiKey();
  if (!apiKey) return null;
  const qs = new URLSearchParams({ crtfc_key: apiKey, ...params });
  const url = `${DART_API_BASE}/${endpoint}?${qs.toString()}`;
  const json = await fetchJsonWithTimeout<any>(url, `DART:${endpoint}`, timeoutMs);
  if (!json) return null;
  if (json.status === "000") return json;
  if (json.status === "013") return null; // 조회된 데이터 없음 (정상)
  console.warn(`[dartGoldmine] DART:${endpoint} status=${json.status} msg=${json.message || ""}`);
  return null;
}

// ============================================================================
// Exported Interfaces
// ============================================================================

export interface DartCompanyInfo {
  corpCode: string;
  corpName: string | null;
  corpNameEng: string | null;
  stockName: string | null;
  stockCode: string | null;
  ceoNm: string | null;
  corpCls: string | null;
  jurirNo: string | null;
  bizrNo: string | null;
  hmUrl: string | null;
  irUrl: string | null;
  estDt: string | null;
  indutyCode: string | null;
  accMt: string | null;
}

export interface DartAccountSummary {
  year: number;
  fsDiv: "CFS" | "OFS";
  revenue: number;          // 억 원
  operatingIncome: number;  // 억 원
  netIncome: number;        // 억 원
  totalAssets: number;      // 억 원
  totalLiabilities: number; // 억 원
  totalEquity: number;      // 억 원
}

export interface DartEmpDivision {
  division: string;
  maleCount: number;
  femaleCount: number;
  totalCount: number;
  regularCount: number;
  contractCount: number;
  avgTenure: string | null;
  avgSalary: number | null; // 원
}

export interface DartEmpStatus {
  totalEmployees: number;
  maleCount: number;
  femaleCount: number;
  regularCount: number;
  contractCount: number;
  avgTenure: string | null;
  avgSalaryPerPerson: number | null; // 원
  maleAvgSalary: number | null;      // 원
  femaleAvgSalary: number | null;    // 원
  divisions: DartEmpDivision[];
}

export interface DartShareholder {
  name: string;
  relation: string | null;
  stockKind: string;
  endShares: number;
  endRatioPct: number;
}

export interface DartDividendYear {
  year: number;
  dps: number | null;                      // 보통주 주당현금배당금 (원)
  dividendYieldPct: number | null;         // 보통주 현금배당수익률 (%)
  payoutRatioPct: number | null;           // 현금배당성향 (%)
  totalCashDividendMillion: number | null; // 현금배당금총액 (백만원)
}

export interface DartDividends {
  years: DartDividendYear[];
  latestDps: number | null;
  latestYieldPct: number | null;
  latestPayoutRatioPct: number | null;
  latestTotalCashMillion: number | null;
}

export interface DartExecutive {
  name: string;
  position: string | null;
  role: string | null;
  registeredType: string | null;
  isFullTime: boolean;
  careerSummary: string | null;
  tenureEnd: string | null;
}

export interface DartExecCompIndividual {
  name: string;
  position: string | null;
  totalComp: number; // 원
}

export interface DartExecCompensation {
  directorCount: number | null;
  totalComp: number | null; // 원
  avgComp: number | null;   // 원
  topIndividuals: DartExecCompIndividual[];
}

export interface DartFinancialIndexItem {
  code: string;
  name: string;
  value: number;
  unit: string;
}

export interface DartFinancialIndices {
  profitability: DartFinancialIndexItem[]; // M210000 수익성
  stability: DartFinancialIndexItem[];     // M220000 안정성
  growth: DartFinancialIndexItem[];        // M230000 성장성
  activity: DartFinancialIndexItem[];      // M240000 활동성
}

export interface DartInvestment {
  companyName: string;
  ownershipPct: number | null;
  bookValue: number | null; // 원
  purpose: string | null;
}

export interface DartStockTotals {
  issuedShares: number;
  treasuryShares: number;
  floatingShares: number;
  treasuryPct: number;
}

export interface FscSubsidiary {
  name: string;
  established: string | null;
  location: string | null;
  business: string | null;
  totalAssetsMillion: number | null; // 백만원
  basis: string | null;
  isMajor: boolean;
}

export interface BusinessDartProfile {
  bNo: string;
  dartCode: string;
  stockCode: string | null;
  irUrl: string | null;
  bsnsYear: string | null;
  reprtCode: string | null;
  empSttus: DartEmpStatus | null;
  shareholders: DartShareholder[] | null;
  dividends: DartDividends | null;
  executives: DartExecutive[] | null;
  execCompensation: DartExecCompensation | null;
  financialIndices: DartFinancialIndices | null;
  investments: DartInvestment[] | null;
  stockTotals: DartStockTotals | null;
  subsidiaries: FscSubsidiary[] | null;
  syncedAt: string | null;
}

// ============================================================================
// 1. company.json — 기업개황
// ============================================================================

export async function fetchDartCompanyInfo(dartCode: string): Promise<DartCompanyInfo | null> {
  const cleanCode = String(dartCode || "").trim();
  if (!/^\d{8}$/.test(cleanCode)) return null;

  const json = await fetchDartEndpoint("company.json", { corp_code: cleanCode });
  if (!json) return null;

  const rawStock = cleanText(json.stock_code)?.replace(/[^0-9]/g, "") || null;
  const stockCode = rawStock && /^\d{6}$/.test(rawStock) ? rawStock : null;

  return {
    corpCode: cleanCode,
    corpName: cleanText(json.corp_name),
    corpNameEng: cleanText(json.corp_name_eng),
    stockName: cleanText(json.stock_name),
    stockCode,
    ceoNm: cleanText(json.ceo_nm),
    corpCls: cleanText(json.corp_cls),
    jurirNo: cleanText(json.jurir_no),
    bizrNo: cleanText(json.bizr_no),
    hmUrl: normalizeUrl(json.hm_url),
    irUrl: normalizeUrl(json.ir_url),
    estDt: cleanText(json.est_dt),
    indutyCode: cleanText(json.induty_code),
    accMt: cleanText(json.acc_mt),
  };
}

// ============================================================================
// 2 & 3. fnlttSinglAcnt.json & fnlttMultiAcnt.json — 재무 주요계정 (금융업 포함)
// ============================================================================

function normalizeAcctName(raw: unknown): string {
  return String(raw ?? "")
    .replace(/\s+/g, "")
    .replace(/[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ\d.()]/g, (m) => (m === "(" || m === ")" ? m : ""))
    .trim();
}

function extractAccountSummaryFromRows(
  rows: any[],
  year: number,
  amountField: "thstrm_amount" | "frmtrm_amount" | "bfefrmtrm_amount" = "thstrm_amount"
): DartAccountSummary | null {
  if (!Array.isArray(rows) || rows.length === 0) return null;

  const cfsRows = rows.filter((r) => String(r?.fs_div || "").toUpperCase() === "CFS");
  const ofsRows = rows.filter((r) => String(r?.fs_div || "").toUpperCase() === "OFS");
  const preferredRows = cfsRows.length > 0 ? cfsRows : ofsRows.length > 0 ? ofsRows : rows;
  const fsDiv: "CFS" | "OFS" = cfsRows.length > 0 ? "CFS" : "OFS";

  const pickAmount = (
    targetRows: any[],
    sjFilter: "BS" | "IS",
    patterns: Array<(raw: string, compact: string) => boolean>
  ): number | null => {
    const scoped = targetRows.filter((r) => {
      const sj = String(r?.sj_div || "").toUpperCase();
      if (sjFilter === "BS") return sj === "BS" || !sj;
      return sj === "IS" || sj === "CIS" || !sj;
    });
    for (const matcher of patterns) {
      for (const row of scoped) {
        const raw = String(row?.account_nm || "").trim();
        const compact = normalizeAcctName(raw);
        if (matcher(raw, compact)) {
          const val = parseNumber(row?.[amountField]);
          if (val !== null) return val;
        }
      }
    }
    return null;
  };

  const revenueMatchers: Array<(raw: string, compact: string) => boolean> = [
    (raw, c) => raw === "매출액" || c === "매출액" || c === "수익(매출액)" || c === "매출",
    (raw, c) => raw === "영업수익" || c === "영업수익" || c === "순영업수익" || c === "총영업수익",
    (raw, c) => c === "보험수익" || c === "보험료수익" || c === "이자수익",
    (raw) => raw.includes("매출액") && !raw.includes("원가") && !raw.includes("총이익"),
    (raw) => raw.includes("영업수익") && !raw.includes("비용"),
  ];

  const opIncomeMatchers: Array<(raw: string, compact: string) => boolean> = [
    (raw, c) => raw === "영업이익" || raw === "영업이익(손실)" || c === "영업이익" || c === "영업이익(손실)",
    (raw) => raw.startsWith("영업이익") || raw === "영업손익",
  ];

  const netIncomeMatchers: Array<(raw: string, compact: string) => boolean> = [
    (raw, c) => raw === "당기순이익" || raw === "당기순이익(손실)" || c === "당기순이익" || c === "당기순이익(손실)",
    (raw) => raw.includes("당기순이익") || raw.includes("당기순손익") || raw.includes("지배기업소유주지분순이익"),
  ];

  const assetsMatchers: Array<(raw: string, compact: string) => boolean> = [
    (raw, c) => raw === "자산총계" || c === "자산총계",
  ];

  const liabilitiesMatchers: Array<(raw: string, compact: string) => boolean> = [
    (raw, c) => raw === "부채총계" || c === "부채총계",
  ];

  const equityMatchers: Array<(raw: string, compact: string) => boolean> = [
    (raw, c) => raw === "자본총계" || c === "자본총계",
  ];

  let revWon = pickAmount(preferredRows, "IS", revenueMatchers);
  let opWon = pickAmount(preferredRows, "IS", opIncomeMatchers);
  let netWon = pickAmount(preferredRows, "IS", netIncomeMatchers);
  let assetsWon = pickAmount(preferredRows, "BS", assetsMatchers);
  let liabWon = pickAmount(preferredRows, "BS", liabilitiesMatchers);
  let eqWon = pickAmount(preferredRows, "BS", equityMatchers);

  // If CFS missed revenue/opIncome (rare financial holding formats), check OFS as secondary official source
  if (fsDiv === "CFS" && ofsRows.length > 0) {
    if (revWon === null) revWon = pickAmount(ofsRows, "IS", revenueMatchers);
    if (opWon === null) opWon = pickAmount(ofsRows, "IS", opIncomeMatchers);
    if (netWon === null) netWon = pickAmount(ofsRows, "IS", netIncomeMatchers);
    if (assetsWon === null) assetsWon = pickAmount(ofsRows, "BS", assetsMatchers);
    if (liabWon === null) liabWon = pickAmount(ofsRows, "BS", liabilitiesMatchers);
    if (eqWon === null) eqWon = pickAmount(ofsRows, "BS", equityMatchers);
  }

  const hasAny =
    revWon !== null ||
    opWon !== null ||
    netWon !== null ||
    assetsWon !== null ||
    liabWon !== null ||
    eqWon !== null;

  if (!hasAny) return null;

  return {
    year,
    fsDiv,
    revenue: toEokWon(revWon),
    operatingIncome: toEokWon(opWon),
    netIncome: toEokWon(netWon),
    totalAssets: toEokWon(assetsWon),
    totalLiabilities: toEokWon(liabWon),
    totalEquity: toEokWon(eqWon),
  };
}

export async function fetchDartSingleAccount(
  dartCode: string,
  bsnsYear: string,
  reprtCode = "11011"
): Promise<DartAccountSummary | null> {
  const cleanCode = String(dartCode || "").trim();
  const yearNum = parseInt(bsnsYear, 10);
  if (!/^\d{8}$/.test(cleanCode) || !Number.isFinite(yearNum)) return null;

  const json = await fetchDartEndpoint("fnlttSinglAcnt.json", {
    corp_code: cleanCode,
    bsns_year: String(yearNum),
    reprt_code: reprtCode,
  });
  if (!json || !Array.isArray(json.list)) return null;

  return extractAccountSummaryFromRows(json.list, yearNum, "thstrm_amount");
}

export async function fetchDartMultiAccounts(
  dartCodes: string[],
  bsnsYear: string,
  reprtCode = "11011"
): Promise<Map<string, DartAccountSummary>> {
  const result = new Map<string, DartAccountSummary>();
  const yearNum = parseInt(bsnsYear, 10);
  if (!Number.isFinite(yearNum) || !Array.isArray(dartCodes) || dartCodes.length === 0) {
    return result;
  }

  const uniqueCodes = Array.from(
    new Set(dartCodes.map((c) => String(c || "").trim()).filter((c) => /^\d{8}$/.test(c)))
  );
  if (uniqueCodes.length === 0) return result;

  // OpenDART fnlttMultiAcnt.json accepts up to 100 corp_codes per request
  for (let i = 0; i < uniqueCodes.length; i += 100) {
    const chunk = uniqueCodes.slice(i, i + 100);
    const json = await fetchDartEndpoint(
      "fnlttMultiAcnt.json",
      {
        corp_code: chunk.join(","),
        bsns_year: String(yearNum),
        reprt_code: reprtCode,
      },
      7000
    );
    if (!json || !Array.isArray(json.list)) continue;

    const grouped = new Map<string, any[]>();
    for (const row of json.list) {
      const code = String(row?.corp_code || "").trim();
      if (!code) continue;
      let list = grouped.get(code);
      if (!list) {
        list = [];
        grouped.set(code, list);
      }
      list.push(row);
    }

    for (const [code, rows] of grouped.entries()) {
      const summary = extractAccountSummaryFromRows(rows, yearNum, "thstrm_amount");
      if (summary) {
        result.set(code, summary);
      }
    }
  }

  return result;
}

// ============================================================================
// 4. empSttus.json — 직원 현황 (정규직/계약직, 성비, 사업부문, 근속연수, 평균급여)
// ============================================================================

const SUMMARY_DIV_REGEX = /^(성별합계|합계|총계|소계|계|전체|전사합계)$/;

function parseTenureYears(raw: unknown): number | null {
  const text = cleanText(raw);
  if (!text) return null;
  // Format examples: "14.0", "12년 6개월", "10.5년", "8개월"
  const ymMatch = text.match(/(\d+(?:\.\d+)?)\s*년(?:\s*(\d+(?:\.\d+)?)\s*개월)?/);
  if (ymMatch) {
    const y = Number(ymMatch[1]);
    const m = ymMatch[2] ? Number(ymMatch[2]) : 0;
    if (Number.isFinite(y)) return roundTo(y + m / 12, 1);
  }
  const mOnly = text.match(/^(\d+(?:\.\d+)?)\s*개월$/);
  if (mOnly) {
    const m = Number(mOnly[1]);
    if (Number.isFinite(m) && m > 0) return roundTo(m / 12, 1);
  }
  const plain = parseNumber(text);
  if (plain !== null && plain > 0 && plain < 80) return roundTo(plain, 1);
  return null;
}

export async function fetchDartEmpStatus(
  dartCode: string,
  bsnsYear: string,
  reprtCode = "11011"
): Promise<DartEmpStatus | null> {
  const cleanCode = String(dartCode || "").trim();
  if (!/^\d{8}$/.test(cleanCode)) return null;

  const json = await fetchDartEndpoint("empSttus.json", {
    corp_code: cleanCode,
    bsns_year: bsnsYear,
    reprt_code: reprtCode,
  });
  if (!json || !Array.isArray(json.list) || json.list.length === 0) return null;

  const summaryRows: any[] = [];
  const divisionRows: any[] = [];

  for (const row of json.list) {
    const divName = cleanText(row?.fo_bbm) || "";
    const compactDiv = divName.replace(/\s+/g, "");
    if (!compactDiv || SUMMARY_DIV_REGEX.test(compactDiv)) {
      summaryRows.push(row);
    } else {
      divisionRows.push(row);
    }
  }

  // Prefer summary rows ("성별합계"/"합계") for totals to avoid double-counting; fallback to division rows
  const totalSource = summaryRows.length > 0 ? summaryRows : divisionRows;

  let maleCount = 0;
  let femaleCount = 0;
  let otherCount = 0;
  let regularCount = 0;
  let contractCount = 0;
  let weightedTenureSum = 0;
  let weightedTenureWeight = 0;
  let totalSalaryPayroll = 0;
  let totalSalaryPayrollHeadcount = 0;
  let weightedAvgSalSum = 0;
  let weightedAvgSalWeight = 0;
  let maleAvgSalary: number | null = null;
  let femaleAvgSalary: number | null = null;

  for (const row of totalSource) {
    const sex = cleanText(row?.sexdstn) || "";
    const reg = Math.max(0, Math.round(parseNumber(row?.rgllbr_co) ?? 0));
    const cnt = Math.max(0, Math.round(parseNumber(row?.cnttk_co) ?? 0));
    const smRaw = Math.max(0, Math.round(parseNumber(row?.sm) ?? 0));
    const rowTotal = smRaw > 0 ? smRaw : reg + cnt;

    if (sex.includes("남")) maleCount += rowTotal;
    else if (sex.includes("여")) femaleCount += rowTotal;
    else otherCount += rowTotal;

    regularCount += reg;
    contractCount += cnt;

    const tenureYrs = parseTenureYears(row?.avrg_cnwk_sdytrn);
    if (tenureYrs !== null && rowTotal > 0) {
      weightedTenureSum += tenureYrs * rowTotal;
      weightedTenureWeight += rowTotal;
    }

    const totalPayroll = parseNumber(row?.fyer_salary_totamt);
    if (totalPayroll !== null && totalPayroll > 0 && rowTotal > 0) {
      totalSalaryPayroll += totalPayroll;
      totalSalaryPayrollHeadcount += rowTotal;
    }

    const avgSal = parseNumber(row?.jan_salary_am);
    if (avgSal !== null && avgSal > 0) {
      if (rowTotal > 0) {
        weightedAvgSalSum += avgSal * rowTotal;
        weightedAvgSalWeight += rowTotal;
      }
      if (sex.includes("남") && (maleAvgSalary === null || summaryRows.length > 0)) {
        maleAvgSalary = Math.round(avgSal);
      } else if (sex.includes("여") && (femaleAvgSalary === null || summaryRows.length > 0)) {
        femaleAvgSalary = Math.round(avgSal);
      }
    }
  }

  const totalEmployees = maleCount + femaleCount + otherCount;

  // Build division breakdown (merge male/female rows under the same fo_bbm)
  const divMap = new Map<
    string,
    {
      division: string;
      maleCount: number;
      femaleCount: number;
      otherCount: number;
      regularCount: number;
      contractCount: number;
      tenureSum: number;
      tenureWeight: number;
      salSum: number;
      salWeight: number;
    }
  >();

  for (const row of divisionRows) {
    const divName = cleanText(row?.fo_bbm);
    if (!divName) continue;
    const sex = cleanText(row?.sexdstn) || "";
    const reg = Math.max(0, Math.round(parseNumber(row?.rgllbr_co) ?? 0));
    const cnt = Math.max(0, Math.round(parseNumber(row?.cnttk_co) ?? 0));
    const smRaw = Math.max(0, Math.round(parseNumber(row?.sm) ?? 0));
    const rowTotal = smRaw > 0 ? smRaw : reg + cnt;
    if (rowTotal <= 0) continue;

    let entry = divMap.get(divName);
    if (!entry) {
      entry = {
        division: divName,
        maleCount: 0,
        femaleCount: 0,
        otherCount: 0,
        regularCount: 0,
        contractCount: 0,
        tenureSum: 0,
        tenureWeight: 0,
        salSum: 0,
        salWeight: 0,
      };
      divMap.set(divName, entry);
    }

    if (sex.includes("남")) entry.maleCount += rowTotal;
    else if (sex.includes("여")) entry.femaleCount += rowTotal;
    else entry.otherCount += rowTotal;

    entry.regularCount += reg;
    entry.contractCount += cnt;

    const tenureYrs = parseTenureYears(row?.avrg_cnwk_sdytrn);
    if (tenureYrs !== null) {
      entry.tenureSum += tenureYrs * rowTotal;
      entry.tenureWeight += rowTotal;
    }

    const avgSal = parseNumber(row?.jan_salary_am);
    if (avgSal !== null && avgSal > 0) {
      entry.salSum += avgSal * rowTotal;
      entry.salWeight += rowTotal;
    }
  }

  const divisions: DartEmpDivision[] = Array.from(divMap.values())
    .map((d) => ({
      division: d.division,
      maleCount: d.maleCount,
      femaleCount: d.femaleCount,
      totalCount: d.maleCount + d.femaleCount + d.otherCount,
      regularCount: d.regularCount,
      contractCount: d.contractCount,
      avgTenure: d.tenureWeight > 0 ? `${roundTo(d.tenureSum / d.tenureWeight, 1)}년` : null,
      avgSalary: d.salWeight > 0 ? Math.round(d.salSum / d.salWeight) : null,
    }))
    .sort((a, b) => b.totalCount - a.totalCount)
    .slice(0, 12);

  if (totalEmployees <= 0 && divisions.length === 0) return null;

  const avgTenure =
    weightedTenureWeight > 0 ? `${roundTo(weightedTenureSum / weightedTenureWeight, 1)}년` : null;

  // Prefer weighted official 1-person average salary; fallback to payroll/headcount
  const avgSalaryPerPerson =
    weightedAvgSalWeight > 0
      ? Math.round(weightedAvgSalSum / weightedAvgSalWeight)
      : totalSalaryPayrollHeadcount > 0
        ? Math.round(totalSalaryPayroll / totalSalaryPayrollHeadcount)
        : null;

  return {
    totalEmployees,
    maleCount,
    femaleCount,
    regularCount,
    contractCount,
    avgTenure,
    avgSalaryPerPerson,
    maleAvgSalary,
    femaleAvgSalary,
    divisions,
  };
}

// ============================================================================
// 5. hyslrSttus.json — 최대주주 현황 (Top 10, 합계 행 제외)
// ============================================================================

const EXCLUDED_SHAREHOLDER_NAMES = new Set(["계", "합계", "소계", "총계"]);

export async function fetchDartShareholders(
  dartCode: string,
  bsnsYear: string,
  reprtCode = "11011"
): Promise<DartShareholder[]> {
  const cleanCode = String(dartCode || "").trim();
  if (!/^\d{8}$/.test(cleanCode)) return [];

  const json = await fetchDartEndpoint("hyslrSttus.json", {
    corp_code: cleanCode,
    bsns_year: bsnsYear,
    reprt_code: reprtCode,
  });
  if (!json || !Array.isArray(json.list) || json.list.length === 0) return [];

  const parsed: DartShareholder[] = [];
  for (const row of json.list) {
    const name = cleanText(row?.nm);
    if (!name || EXCLUDED_SHAREHOLDER_NAMES.has(name.replace(/\s+/g, ""))) continue;

    const endShares = Math.max(0, Math.round(parseNumber(row?.trmend_posesn_stock_co) ?? 0));
    const endRatioPct = roundTo(Math.max(0, parseNumber(row?.trmend_posesn_stock_qota_rt) ?? 0), 2);
    if (endShares <= 0 && endRatioPct <= 0) continue;

    parsed.push({
      name,
      relation: cleanText(row?.relate),
      stockKind: cleanText(row?.stock_knd) || "보통주",
      endShares,
      endRatioPct,
    });
  }

  if (parsed.length === 0) return [];

  // Prefer 보통주 rows when available to avoid duplicate 우선주 lines for the same person
  const commonOnly = parsed.filter((s) => s.stockKind.includes("보통"));
  const target = commonOnly.length > 0 ? commonOnly : parsed;

  return target
    .sort((a, b) => b.endRatioPct - a.endRatioPct || b.endShares - a.endShares)
    .slice(0, 10);
}

// ============================================================================
// 6. alotMatter.json — 배당에 관한 사항 (3개년)
// ============================================================================

export async function fetchDartDividends(
  dartCode: string,
  bsnsYear: string,
  reprtCode = "11011"
): Promise<DartDividends | null> {
  const cleanCode = String(dartCode || "").trim();
  const baseYear = parseInt(bsnsYear, 10);
  if (!/^\d{8}$/.test(cleanCode) || !Number.isFinite(baseYear)) return null;

  const json = await fetchDartEndpoint("alotMatter.json", {
    corp_code: cleanCode,
    bsns_year: String(baseYear),
    reprt_code: reprtCode,
  });
  if (!json || !Array.isArray(json.list) || json.list.length === 0) return null;

  const rows: any[] = json.list;

  const findRow = (predicate: (se: string, stockKnd: string) => boolean): any | null => {
    for (const r of rows) {
      const se = String(r?.se || "").trim();
      const knd = String(r?.stock_knd || "").trim();
      if (predicate(se, knd)) return r;
    }
    return null;
  };

  const dpsRow =
    findRow((se, knd) => se.includes("주당") && se.includes("현금배당금") && knd.includes("보통")) ||
    findRow((se) => se.includes("주당") && se.includes("현금배당금"));

  const yieldRow =
    findRow((se, knd) => se.includes("현금배당수익률") && knd.includes("보통")) ||
    findRow((se) => se.includes("현금배당수익률"));

  const payoutRow =
    findRow((se) => se.includes("연결") && se.includes("현금배당성향")) ||
    findRow((se) => se.includes("현금배당성향"));

  const totalCashRow = findRow((se) => se.includes("현금배당금총액"));

  const keys: Array<{ field: "thstrm" | "frmtrm" | "lwfr"; offset: number }> = [
    { field: "thstrm", offset: 0 },
    { field: "frmtrm", offset: -1 },
    { field: "lwfr", offset: -2 },
  ];

  const years: DartDividendYear[] = [];
  for (const { field, offset } of keys) {
    const dps = dpsRow ? parseNumber(dpsRow[field]) : null;
    const dividendYieldPct = yieldRow ? parseNumber(yieldRow[field]) : null;
    const payoutRatioPct = payoutRow ? parseNumber(payoutRow[field]) : null;
    const totalCashDividendMillion = totalCashRow ? parseNumber(totalCashRow[field]) : null;

    if (
      dps !== null ||
      dividendYieldPct !== null ||
      payoutRatioPct !== null ||
      totalCashDividendMillion !== null
    ) {
      years.push({
        year: baseYear + offset,
        dps: dps !== null ? Math.round(dps) : null,
        dividendYieldPct: dividendYieldPct !== null ? roundTo(dividendYieldPct, 2) : null,
        payoutRatioPct: payoutRatioPct !== null ? roundTo(payoutRatioPct, 2) : null,
        totalCashDividendMillion:
          totalCashDividendMillion !== null ? Math.round(totalCashDividendMillion) : null,
      });
    }
  }

  if (years.length === 0) return null;

  const latest = years[0];
  return {
    years,
    latestDps: latest.dps,
    latestYieldPct: latest.dividendYieldPct,
    latestPayoutRatioPct: latest.payoutRatioPct,
    latestTotalCashMillion: latest.totalCashDividendMillion,
  };
}

// ============================================================================
// 7. exctvSttus.json — 임원 현황 (등기임원 우선 Top 12)
// ============================================================================

export async function fetchDartExecutives(
  dartCode: string,
  bsnsYear: string,
  reprtCode = "11011"
): Promise<DartExecutive[]> {
  const cleanCode = String(dartCode || "").trim();
  if (!/^\d{8}$/.test(cleanCode)) return [];

  const json = await fetchDartEndpoint("exctvSttus.json", {
    corp_code: cleanCode,
    bsns_year: bsnsYear,
    reprt_code: reprtCode,
  });
  if (!json || !Array.isArray(json.list) || json.list.length === 0) return [];

  const scoreExecutive = (row: any): number => {
    const reg = String(row?.rgist_exctv_at || "");
    const pos = String(row?.ofcps || "");
    const job = String(row?.chrg_job || "");
    let score = 0;
    if (pos.includes("대표") || job.includes("대표이사")) score += 100;
    if (reg.includes("사내이사")) score += 50;
    else if (reg.includes("사외이사") || reg.includes("기타비상무") || reg.includes("감사")) score += 30;
    else if (reg.includes("등기") && !reg.includes("미등기")) score += 40;
    if (String(row?.fte_at || "").includes("상근") && !String(row?.fte_at || "").includes("비상근")) {
      score += 10;
    }
    return score;
  };

  const seen = new Set<string>();
  const items: Array<{ exec: DartExecutive; score: number }> = [];

  for (const row of json.list) {
    const name = cleanText(row?.nm);
    if (!name) continue;
    const position = cleanText(row?.ofcps);
    const dedupeKey = `${name}|${position || ""}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const rawCareer = cleanText(row?.main_career);
    const careerSummary = rawCareer
      ? rawCareer.replace(/^[ㆍ·•\-]+\s*/, "").slice(0, 140)
      : null;

    const fteRaw = String(row?.fte_at || "").trim();
    const isFullTime = fteRaw.includes("상근") && !fteRaw.includes("비상근");

    items.push({
      score: scoreExecutive(row),
      exec: {
        name,
        position,
        role: cleanText(row?.chrg_job),
        registeredType: cleanText(row?.rgist_exctv_at),
        isFullTime,
        careerSummary,
        tenureEnd: cleanText(row?.tenure_end_on),
      },
    });
  }

  return items
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
    .map((x) => x.exec);
}

// ============================================================================
// 8. hmvAuditAllSttus.json + hmvAuditIndvdlBySttus.json — 이사·감사 보수 현황
// ============================================================================

export async function fetchDartExecCompensation(
  dartCode: string,
  bsnsYear: string,
  reprtCode = "11011"
): Promise<DartExecCompensation | null> {
  const cleanCode = String(dartCode || "").trim();
  if (!/^\d{8}$/.test(cleanCode)) return null;

  const [allRes, indRes] = await Promise.allSettled([
    fetchDartEndpoint("hmvAuditAllSttus.json", {
      corp_code: cleanCode,
      bsns_year: bsnsYear,
      reprt_code: reprtCode,
    }),
    fetchDartEndpoint("hmvAuditIndvdlBySttus.json", {
      corp_code: cleanCode,
      bsns_year: bsnsYear,
      reprt_code: reprtCode,
    }),
  ]);

  let directorCount: number | null = null;
  let totalComp: number | null = null;
  let avgComp: number | null = null;

  if (allRes.status === "fulfilled" && allRes.value && Array.isArray(allRes.value.list) && allRes.value.list.length > 0) {
    const row = allRes.value.list[0];
    const cnt = parseNumber(row?.nmpr);
    const tot = parseNumber(row?.mendng_totamt);
    const avg = parseNumber(row?.jan_avrg_mendng_am);
    directorCount = cnt !== null && cnt > 0 ? Math.round(cnt) : null;
    totalComp = tot !== null && tot > 0 ? Math.round(tot) : null;
    avgComp = avg !== null && avg > 0 ? Math.round(avg) : null;
  }

  const topIndividuals: DartExecCompIndividual[] = [];
  if (indRes.status === "fulfilled" && indRes.value && Array.isArray(indRes.value.list)) {
    const seen = new Set<string>();
    for (const row of indRes.value.list) {
      const name = cleanText(row?.nm);
      const comp = parseNumber(row?.mendng_totamt);
      if (!name || comp === null || comp <= 0) continue;
      if (seen.has(name)) continue;
      seen.add(name);
      topIndividuals.push({
        name,
        position: cleanText(row?.ofcps),
        totalComp: Math.round(comp),
      });
    }
    topIndividuals.sort((a, b) => b.totalComp - a.totalComp);
  }

  const cappedIndividuals = topIndividuals.slice(0, 8);
  if (
    directorCount === null &&
    totalComp === null &&
    avgComp === null &&
    cappedIndividuals.length === 0
  ) {
    return null;
  }

  return {
    directorCount,
    totalComp,
    avgComp,
    topIndividuals: cappedIndividuals,
  };
}

// ============================================================================
// 9. fnlttCmpnyIndx.json — 4대 공식 재무지표 (M210000/M220000/M230000/M240000)
// ============================================================================

const INDEX_PRIORITY: Record<
  "M210000" | "M220000" | "M230000" | "M240000",
  Array<{ names: string[]; label: string; unit: string }>
> = {
  M210000: [
    { names: ["영업이익률", "매출액영업이익률"], label: "영업이익률", unit: "%" },
    { names: ["순이익률", "매출액순이익률"], label: "순이익률", unit: "%" },
    { names: ["ROE", "자기자본순이익률"], label: "ROE", unit: "%" },
    { names: ["매출총이익률"], label: "매출총이익률", unit: "%" },
    { names: ["총자산영업이익률"], label: "총자산영업이익률", unit: "%" },
  ],
  M220000: [
    { names: ["부채비율"], label: "부채비율", unit: "%" },
    { names: ["자기자본비율"], label: "자기자본비율", unit: "%" },
    { names: ["유동비율"], label: "유동비율", unit: "%" },
    { names: ["이자보상배율"], label: "이자보상배율", unit: "배" },
    { names: ["당좌비율"], label: "당좌비율", unit: "%" },
  ],
  M230000: [
    { names: ["매출액증가율(YoY)", "매출액증가율"], label: "매출액증가율", unit: "%" },
    { names: ["영업이익증가율(YoY)", "영업이익증가율"], label: "영업이익증가율", unit: "%" },
    { names: ["순이익증가율(YoY)", "순이익증가율"], label: "순이익증가율", unit: "%" },
    { names: ["총자산증가율"], label: "총자산증가율", unit: "%" },
  ],
  M240000: [
    { names: ["총자산회전율"], label: "총자산회전율", unit: "%" },
    { names: ["자기자본회전율"], label: "자기자본회전율", unit: "%" },
    { names: ["재고자산회전율"], label: "재고자산회전율", unit: "%" },
    { names: ["매출채권회전율"], label: "매출채권회전율", unit: "%" },
  ],
};

function pickIndicesForGroup(
  rows: any[],
  groupCode: "M210000" | "M220000" | "M230000" | "M240000"
): DartFinancialIndexItem[] {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const priorities = INDEX_PRIORITY[groupCode];
  const picked: DartFinancialIndexItem[] = [];
  const usedLabels = new Set<string>();

  for (const spec of priorities) {
    if (picked.length >= 4) break;
    const matched = rows.find((r) => {
      const nm = String(r?.idx_nm || "").trim();
      return spec.names.some((target) => nm === target || nm.startsWith(target));
    });
    if (!matched) continue;
    const val = parseNumber(matched?.idx_val);
    if (val === null) continue;
    if (usedLabels.has(spec.label)) continue;
    usedLabels.add(spec.label);
    picked.push({
      code: String(matched?.idx_code || ""),
      name: spec.label,
      value: roundTo(val, 2),
      unit: spec.unit,
    });
  }

  return picked;
}

export async function fetchDartFinancialIndices(
  dartCode: string,
  bsnsYear: string,
  reprtCode = "11011"
): Promise<DartFinancialIndices | null> {
  const cleanCode = String(dartCode || "").trim();
  if (!/^\d{8}$/.test(cleanCode)) return null;

  const groupCodes = ["M210000", "M220000", "M230000", "M240000"] as const;
  const responses = await Promise.allSettled(
    groupCodes.map((code) =>
      fetchDartEndpoint("fnlttCmpnyIndx.json", {
        corp_code: cleanCode,
        bsns_year: bsnsYear,
        reprt_code: reprtCode,
        idx_cl_code: code,
      })
    )
  );

  const getRows = (idx: number): any[] => {
    const res = responses[idx];
    if (res.status === "fulfilled" && res.value && Array.isArray(res.value.list)) {
      return res.value.list;
    }
    return [];
  };

  const profitability = pickIndicesForGroup(getRows(0), "M210000");
  const stability = pickIndicesForGroup(getRows(1), "M220000");
  const growth = pickIndicesForGroup(getRows(2), "M230000");
  const activity = pickIndicesForGroup(getRows(3), "M240000");

  if (
    profitability.length === 0 &&
    stability.length === 0 &&
    growth.length === 0 &&
    activity.length === 0
  ) {
    return null;
  }

  return { profitability, stability, growth, activity };
}

// ============================================================================
// 10. otrCprInvstmntSttus.json — 타법인 출자 현황 (Top 12)
// ============================================================================

export async function fetchDartInvestments(
  dartCode: string,
  bsnsYear: string,
  reprtCode = "11011"
): Promise<DartInvestment[]> {
  const cleanCode = String(dartCode || "").trim();
  if (!/^\d{8}$/.test(cleanCode)) return [];

  const json = await fetchDartEndpoint("otrCprInvstmntSttus.json", {
    corp_code: cleanCode,
    bsns_year: bsnsYear,
    reprt_code: reprtCode,
  });
  if (!json || !Array.isArray(json.list) || json.list.length === 0) return [];

  const items: DartInvestment[] = [];
  const seen = new Set<string>();

  for (const row of json.list) {
    const companyName = cleanText(row?.inv_prm);
    if (!companyName || EXCLUDED_SHAREHOLDER_NAMES.has(companyName.replace(/\s+/g, ""))) continue;

    const ownershipPct = parseNumber(row?.trmend_blce_qota_rt);
    const bookValue = parseNumber(row?.trmend_blce_acntbk_amount);
    if ((ownershipPct === null || ownershipPct <= 0) && (bookValue === null || bookValue <= 0)) {
      continue;
    }
    const dedupeKey = companyName.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    items.push({
      companyName,
      ownershipPct: ownershipPct !== null ? roundTo(ownershipPct, 2) : null,
      bookValue: bookValue !== null ? Math.round(bookValue) : null,
      purpose: cleanText(row?.invstmnt_purps),
    });
  }

  return items
    .sort((a, b) => (b.bookValue ?? 0) - (a.bookValue ?? 0) || (b.ownershipPct ?? 0) - (a.ownershipPct ?? 0))
    .slice(0, 12);
}

// ============================================================================
// 11. stockTotqySttus.json — 주식의 총수 현황 (발행주식 / 자기주식 / 유통주식)
// ============================================================================

export async function fetchDartStockTotals(
  dartCode: string,
  bsnsYear: string,
  reprtCode = "11011"
): Promise<DartStockTotals | null> {
  const cleanCode = String(dartCode || "").trim();
  if (!/^\d{8}$/.test(cleanCode)) return null;

  const json = await fetchDartEndpoint("stockTotqySttus.json", {
    corp_code: cleanCode,
    bsns_year: bsnsYear,
    reprt_code: reprtCode,
  });
  if (!json || !Array.isArray(json.list) || json.list.length === 0) return null;

  const rows: any[] = json.list;
  const target =
    rows.find((r) => String(r?.se || "").trim() === "합계") ||
    rows.find((r) => String(r?.se || "").trim() === "보통주") ||
    rows.find((r) => (parseNumber(r?.istc_totqy) ?? 0) > 0);

  if (!target) return null;

  const issuedShares = Math.max(0, Math.round(parseNumber(target?.istc_totqy) ?? 0));
  if (issuedShares <= 0) return null;

  const treasuryShares = Math.max(0, Math.round(parseNumber(target?.tesstk_co) ?? 0));
  const floatingRaw = parseNumber(target?.distb_stock_co);
  const floatingShares =
    floatingRaw !== null && floatingRaw >= 0
      ? Math.round(floatingRaw)
      : Math.max(0, issuedShares - treasuryShares);
  const treasuryPct = roundTo((treasuryShares / issuedShares) * 100, 2);

  return {
    issuedShares,
    treasuryShares,
    floatingShares,
    treasuryPct,
  };
}

// ============================================================================
// 12. FSC getConsSubsComp_V2 — 연결 종속기업 현황 (Top 15)
// ============================================================================

export async function fetchFscSubsidiaries(crno: string): Promise<FscSubsidiary[]> {
  const cleanCrno = String(crno || "").replace(/[^0-9]/g, "");
  if (cleanCrno.length !== 13 || /^0+$/.test(cleanCrno)) return [];

  const serviceKey = getPortalServiceKey();
  if (!serviceKey) return [];

  const url = `${FSC_SUBS_API_URL}?serviceKey=${serviceKey}&pageNo=1&numOfRows=15&resultType=json&crno=${cleanCrno}`;
  const json = await fetchJsonWithTimeout<any>(url, "FSC:getConsSubsComp_V2", DEFAULT_TIMEOUT_MS);
  if (!json) return [];

  const rawItems = json?.response?.body?.items?.item;
  const itemList: any[] = Array.isArray(rawItems)
    ? rawItems
    : rawItems && typeof rawItems === "object"
      ? [rawItems]
      : [];
  if (itemList.length === 0) return [];

  // Keep latest basDt snapshot if multiple snapshots appear, and deduplicate by subsidiary name
  const seen = new Set<string>();
  const subs: FscSubsidiary[] = [];

  for (const item of itemList) {
    const name = cleanText(item?.sbrdEnpNm);
    if (!name) continue;
    const dedupeKey = name.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const assetsRaw = parseNumber(item?.sbrdEnpLtstEbzyrTastAmt);
    const isMajorRaw = String(item?.mainSbrdEnpYnCtt || "").trim().toUpperCase();

    subs.push({
      name,
      established: cleanText(item?.sbrdEnpEstbDt),
      location: cleanText(item?.sbrdEnpadr),
      business: cleanText(item?.sbrdEnpMainBizCtt),
      totalAssetsMillion: assetsRaw !== null && assetsRaw > 0 ? Math.round(assetsRaw) : null,
      basis: cleanText(item?.dntRltBsisCtt),
      isMajor: isMajorRaw === "O" || isMajorRaw === "Y",
    });
  }

  return subs
    .sort((a, b) => Number(b.isMajor) - Number(a.isMajor) || (b.totalAssetsMillion ?? 0) - (a.totalAssetsMillion ?? 0))
    .slice(0, 15);
}

// ============================================================================
// DB PK Cache Reader & Orchestrator
// ============================================================================

function parseJsonColumn<T>(val: unknown): T | null {
  if (val === null || val === undefined) return null;
  if (typeof val === "string") {
    try {
      return JSON.parse(val) as T;
    } catch {
      return null;
    }
  }
  return val as T;
}

/**
 * 1:1 PK 조회 (Zero Seq Scan — business_dart_profiles_pkey Index Scan ~0.1ms)
 */
export async function getBusinessDartProfile(bNo: string): Promise<BusinessDartProfile | null> {
  const cleanBNo = String(bNo || "").replace(/[^0-9]/g, "");
  if (cleanBNo.length !== 10) return null;

  try {
    const res = await query(
      `SELECT b_no, dart_code, stock_code, ir_url, bsns_year, reprt_code,
              emp_sttus, shareholders, dividends, executives, exec_compensation,
              financial_indices, investments, stock_totals, subsidiaries, synced_at
       FROM public.business_dart_profiles
       WHERE b_no = $1
       LIMIT 1`,
      [cleanBNo]
    );
    if (res.rows.length === 0) return null;

    const r = res.rows[0];
    return {
      bNo: r.b_no,
      dartCode: r.dart_code || "",
      stockCode: cleanText(r.stock_code),
      irUrl: cleanText(r.ir_url),
      bsnsYear: cleanText(r.bsns_year),
      reprtCode: cleanText(r.reprt_code),
      empSttus: parseJsonColumn<DartEmpStatus>(r.emp_sttus),
      shareholders: parseJsonColumn<DartShareholder[]>(r.shareholders),
      dividends: parseJsonColumn<DartDividends>(r.dividends),
      executives: parseJsonColumn<DartExecutive[]>(r.executives),
      execCompensation: parseJsonColumn<DartExecCompensation>(r.exec_compensation),
      financialIndices: parseJsonColumn<DartFinancialIndices>(r.financial_indices),
      investments: parseJsonColumn<DartInvestment[]>(r.investments),
      stockTotals: parseJsonColumn<DartStockTotals>(r.stock_totals),
      subsidiaries: parseJsonColumn<FscSubsidiary[]>(r.subsidiaries),
      syncedAt: r.synced_at ? new Date(r.synced_at).toISOString() : null,
    };
  } catch (err) {
    console.error("[dartGoldmine] getBusinessDartProfile failed:", err);
    return null;
  }
}

async function fetchAnnualBundle(dartCode: string, bsnsYear: string, reprtCode = "11011") {
  const [
    empRes,
    shRes,
    divRes,
    execRes,
    compRes,
    idxRes,
    invRes,
    stockRes,
  ] = await Promise.allSettled([
    fetchDartEmpStatus(dartCode, bsnsYear, reprtCode),
    fetchDartShareholders(dartCode, bsnsYear, reprtCode),
    fetchDartDividends(dartCode, bsnsYear, reprtCode),
    fetchDartExecutives(dartCode, bsnsYear, reprtCode),
    fetchDartExecCompensation(dartCode, bsnsYear, reprtCode),
    fetchDartFinancialIndices(dartCode, bsnsYear, reprtCode),
    fetchDartInvestments(dartCode, bsnsYear, reprtCode),
    fetchDartStockTotals(dartCode, bsnsYear, reprtCode),
  ]);

  const empSttus = empRes.status === "fulfilled" ? empRes.value : null;
  const shareholders = shRes.status === "fulfilled" && shRes.value.length > 0 ? shRes.value : null;
  const dividends = divRes.status === "fulfilled" ? divRes.value : null;
  const executives = execRes.status === "fulfilled" && execRes.value.length > 0 ? execRes.value : null;
  const execCompensation = compRes.status === "fulfilled" ? compRes.value : null;
  const financialIndices = idxRes.status === "fulfilled" ? idxRes.value : null;
  const investments = invRes.status === "fulfilled" && invRes.value.length > 0 ? invRes.value : null;
  const stockTotals = stockRes.status === "fulfilled" ? stockRes.value : null;

  return {
    empSttus,
    shareholders,
    dividends,
    executives,
    execCompensation,
    financialIndices,
    investments,
    stockTotals,
  };
}

/**
 * OpenDART 사업보고서 정밀 프로필 + FSC 종속기업 통합 수집 및 PK Upsert
 * - 2025년 사업보고서(11011)를 우선 조회하고, 임직원·주주·배당이 모두 비어 있으면 2024년(11011)으로 자동 폴백합니다.
 * - company.json에서 유효한 6자리 종목코드(stock_code)가 확인되면 businesses.stock_code도 즉시 동기화합니다.
 */
export async function syncBusinessDartProfile(params: {
  bNo: string;
  dartCode?: string | null;
  crno?: string | null;
}): Promise<BusinessDartProfile | null> {
  const cleanBNo = String(params.bNo || "").replace(/[^0-9]/g, "");
  if (cleanBNo.length !== 10) return null;

  const cleanDartCode = String(params.dartCode || "").trim();
  const hasValidDart = /^\d{8}$/.test(cleanDartCode);
  const cleanCrno = String(params.crno || "").replace(/[^0-9]/g, "");
  const hasValidCrno = cleanCrno.length === 13 && !/^0+$/.test(cleanCrno);

  if (!hasValidDart && !hasValidCrno) return null;

  const reprtCode = "11011";
  let effectiveYear = "2025";

  const [companyInfoRes, subsRes, bundle2025] = await Promise.all([
    hasValidDart ? fetchDartCompanyInfo(cleanDartCode) : Promise.resolve(null),
    hasValidCrno ? fetchFscSubsidiaries(cleanCrno) : Promise.resolve([]),
    hasValidDart ? fetchAnnualBundle(cleanDartCode, "2025", reprtCode) : Promise.resolve(null),
  ]);

  let chosenBundle = bundle2025;
  if (
    hasValidDart &&
    (!bundle2025 ||
      (!bundle2025.empSttus && !bundle2025.shareholders && !bundle2025.dividends))
  ) {
    const bundle2024 = await fetchAnnualBundle(cleanDartCode, "2024", reprtCode);
    const has2024Core = Boolean(
      bundle2024.empSttus ||
        bundle2024.shareholders ||
        bundle2024.dividends ||
        bundle2024.executives ||
        bundle2024.financialIndices ||
        bundle2024.investments ||
        bundle2024.stockTotals
    );
    if (has2024Core) {
      chosenBundle = bundle2024;
      effectiveYear = "2024";
    }
  }

  const subsidiaries = subsRes.length > 0 ? subsRes : null;
  const stockCode = companyInfoRes?.stockCode || null;
  const irUrl = companyInfoRes?.irUrl || null;

  const profile: BusinessDartProfile = {
    bNo: cleanBNo,
    dartCode: hasValidDart ? cleanDartCode : "",
    stockCode,
    irUrl,
    bsnsYear: chosenBundle && (
      chosenBundle.empSttus ||
      chosenBundle.shareholders ||
      chosenBundle.dividends ||
      chosenBundle.executives ||
      chosenBundle.execCompensation ||
      chosenBundle.financialIndices ||
      chosenBundle.investments ||
      chosenBundle.stockTotals
    )
      ? effectiveYear
      : null,
    reprtCode: hasValidDart ? reprtCode : null,
    empSttus: chosenBundle?.empSttus ?? null,
    shareholders: chosenBundle?.shareholders ?? null,
    dividends: chosenBundle?.dividends ?? null,
    executives: chosenBundle?.executives ?? null,
    execCompensation: chosenBundle?.execCompensation ?? null,
    financialIndices: chosenBundle?.financialIndices ?? null,
    investments: chosenBundle?.investments ?? null,
    stockTotals: chosenBundle?.stockTotals ?? null,
    subsidiaries,
    syncedAt: new Date().toISOString(),
  };

  try {
    await query(
      `INSERT INTO public.business_dart_profiles (
         b_no, dart_code, stock_code, ir_url, bsns_year, reprt_code,
         emp_sttus, shareholders, dividends, executives, exec_compensation,
         financial_indices, investments, stock_totals, subsidiaries, synced_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6,
         $7::jsonb, $8::jsonb, $9::jsonb, $10::jsonb, $11::jsonb,
         $12::jsonb, $13::jsonb, $14::jsonb, $15::jsonb, NOW()
       )
       ON CONFLICT (b_no) DO UPDATE SET
         dart_code = COALESCE(NULLIF(EXCLUDED.dart_code, ''), public.business_dart_profiles.dart_code),
         stock_code = COALESCE(EXCLUDED.stock_code, public.business_dart_profiles.stock_code),
         ir_url = COALESCE(EXCLUDED.ir_url, public.business_dart_profiles.ir_url),
         bsns_year = COALESCE(EXCLUDED.bsns_year, public.business_dart_profiles.bsns_year),
         reprt_code = COALESCE(EXCLUDED.reprt_code, public.business_dart_profiles.reprt_code),
         emp_sttus = COALESCE(EXCLUDED.emp_sttus, public.business_dart_profiles.emp_sttus),
         shareholders = COALESCE(EXCLUDED.shareholders, public.business_dart_profiles.shareholders),
         dividends = COALESCE(EXCLUDED.dividends, public.business_dart_profiles.dividends),
         executives = COALESCE(EXCLUDED.executives, public.business_dart_profiles.executives),
         exec_compensation = COALESCE(EXCLUDED.exec_compensation, public.business_dart_profiles.exec_compensation),
         financial_indices = COALESCE(EXCLUDED.financial_indices, public.business_dart_profiles.financial_indices),
         investments = COALESCE(EXCLUDED.investments, public.business_dart_profiles.investments),
         stock_totals = COALESCE(EXCLUDED.stock_totals, public.business_dart_profiles.stock_totals),
         subsidiaries = COALESCE(EXCLUDED.subsidiaries, public.business_dart_profiles.subsidiaries),
         synced_at = NOW()`,
      [
        profile.bNo,
        profile.dartCode,
        profile.stockCode,
        profile.irUrl,
        profile.bsnsYear,
        profile.reprtCode,
        profile.empSttus ? JSON.stringify(profile.empSttus) : null,
        profile.shareholders ? JSON.stringify(profile.shareholders) : null,
        profile.dividends ? JSON.stringify(profile.dividends) : null,
        profile.executives ? JSON.stringify(profile.executives) : null,
        profile.execCompensation ? JSON.stringify(profile.execCompensation) : null,
        profile.financialIndices ? JSON.stringify(profile.financialIndices) : null,
        profile.investments ? JSON.stringify(profile.investments) : null,
        profile.stockTotals ? JSON.stringify(profile.stockTotals) : null,
        profile.subsidiaries ? JSON.stringify(profile.subsidiaries) : null,
      ]
    );

    if (stockCode) {
      await query(
        `UPDATE public.businesses
         SET stock_code = $1
         WHERE b_no = $2
           AND (stock_code IS NULL OR stock_code = '')`,
        [stockCode, cleanBNo]
      );
    }

    return profile;
  } catch (err) {
    console.error("[dartGoldmine] syncBusinessDartProfile DB upsert failed:", err);
    return null;
  }
}

/**
 * 금융위 요약재무제표(getSummFinaStat_V2)가 0건인 금융기관·지주사 등에 대해
 * OpenDART fnlttSinglAcnt.json(2025·2024·2023)으로 3개년 결산 재무를 적재합니다.
 */
export async function syncDartFinancialsForBiz(
  bNo: string,
  dartCode: string
): Promise<number> {
  const cleanBNo = String(bNo || "").replace(/[^0-9]/g, "");
  const cleanCode = String(dartCode || "").trim();
  if (cleanBNo.length !== 10 || !/^\d{8}$/.test(cleanCode)) return 0;

  const targetYears = ["2025", "2024", "2023"];
  const settled = await Promise.allSettled(
    targetYears.map((yr) => fetchDartSingleAccount(cleanCode, yr, "11011"))
  );

  const validRows: DartAccountSummary[] = [];
  for (const res of settled) {
    if (res.status !== "fulfilled" || !res.value) continue;
    const row = res.value;
    if (
      row.revenue !== 0 ||
      row.operatingIncome !== 0 ||
      row.netIncome !== 0 ||
      row.totalAssets !== 0 ||
      row.totalEquity !== 0
    ) {
      validRows.push(row);
    }
  }

  if (validRows.length === 0) return 0;

  validRows.sort((a, b) => a.year - b.year);

  try {
    for (const row of validRows) {
      await query(
        `INSERT INTO public.business_history (
           b_no, year, revenue, operating_income, net_income,
           total_assets, total_liabilities, total_equity, employees
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0)
         ON CONFLICT (b_no, year) DO UPDATE SET
           revenue = EXCLUDED.revenue,
           operating_income = EXCLUDED.operating_income,
           net_income = EXCLUDED.net_income,
           total_assets = EXCLUDED.total_assets,
           total_liabilities = EXCLUDED.total_liabilities,
           total_equity = EXCLUDED.total_equity`,
        [
          cleanBNo,
          row.year,
          row.revenue,
          row.operatingIncome,
          row.netIncome,
          row.totalAssets,
          row.totalLiabilities,
          row.totalEquity,
        ]
      );
    }

    const latest = validRows[validRows.length - 1];
    await query(
      `UPDATE public.businesses
       SET latest_fin_year = $1,
           latest_revenue = $2,
           latest_operating_income = $3,
           fin_last_sync_at = NOW()
       WHERE b_no = $4`,
      [latest.year, latest.revenue, latest.operatingIncome, cleanBNo]
    );

    return validRows.length;
  } catch (err) {
    console.error("[dartGoldmine] syncDartFinancialsForBiz failed:", err);
    return 0;
  }
}
