export interface NpsMonthlyRecord {
  recordMonth: string;      // YYYY-MM
  employees: number;
  newAcquisitions: number;
  losses: number;
  npsChargeAmount: number;
}

export interface NpsBplcInfo {
  wkplNm: string;           // 사업장명
  bzowrRgstNo: string;      // 사업자등록번호
  npsSbscrbNmps: number;    // 국민연금 가입자수 (종업원수)
  newAcqsNmps?: number;     // 신규취득자수
  lossSbscrbNmps?: number;  // 상실가입자수
  npsChrgAmt?: number;      // 국민연금 고지금액 (평균연봉 추정용)
  npsSector?: string;       // 국민연금 업종명 (vldtVlKrnNm)
  dataCrtYm?: string;       // 기준연월 (YYYYMM)
  monthlyHistory?: NpsMonthlyRecord[]; // 최근 월별 고용 추이
}

export interface NpsBplcLookupResult {
  ok: boolean;
  data: NpsBplcInfo | null;
}

const SERVICE_KEY = process.env.DATA_PORTAL_SERVICE_KEY || "";
const API_URL = "https://apis.data.go.kr/B552015/NpsBplcInfoInqireServiceV2/getBassInfoSearchV2";
const NPS_FETCH_TIMEOUT_MS = 4500;

async function fetchNpsWithTimeout(url: string, timeoutMs = NPS_FETCH_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
      cache: "no-store",
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function normalizeCompanyName(name: string): string {
  return String(name || "")
    .replace(/\(.*?\)/g, "")
    .replace(/（.*?）/g, "")
    .replace(/주식회사|\(주\)|（주）|㈜|유한회사|\(유\)|사단법인|\(사\)|재단법인/g, "")
    .replace(/\s+/g, "")
    .trim()
    .toLowerCase();
}

function stripCorpSuffix(name: string): string {
  return String(name || "")
    .replace(/\(.*?\)/g, "")
    .replace(/（.*?）/g, "")
    .replace(/주식회사|\(주\)|（주）|㈜|유한회사|\(유\)/g, "")
    .trim();
}

function computeNameSimilarity(wkplNm: string, targetCleanName: string): number {
  const itemClean = normalizeCompanyName(wkplNm);
  if (!itemClean || !targetCleanName) return 0;
  if (itemClean === targetCleanName) return 3;
  if (
    Math.min(itemClean.length, targetCleanName.length) >= 2 &&
    (itemClean.includes(targetCleanName) || targetCleanName.includes(itemClean))
  ) {
    return 2;
  }
  if (targetCleanName.length >= 3 && itemClean.length >= 3) {
    const targetBigrams = new Set<string>();
    for (let i = 0; i < targetCleanName.length - 1; i++) {
      targetBigrams.add(targetCleanName.slice(i, i + 2));
    }
    let overlap = 0;
    for (const bg of targetBigrams) {
      if (itemClean.includes(bg)) overlap++;
    }
    if (targetBigrams.size > 0 && overlap / targetBigrams.size >= 0.6) {
      return 1;
    }
  }
  return 0;
}

function isActiveWorkplace(item: any): boolean {
  const stcd = String(item?.wkplJnngStcd ?? "").trim();
  return stcd === "" || stcd === "1";
}

/**
 * 국민연금공단 V2 API를 통해 사업자등록번호 앞 6자리(bzowrRgstNo) + 사업장명 조건으로
 * 본사 정밀 매칭 및 최신순 월별 레코드 리스트를 조회합니다.
 */
async function searchNpsBplcList(
  queryName: string | null,
  targetBNo6: string,
  targetCleanName: string,
  limit = 100
): Promise<{ ok: boolean; items: any[] | null }> {
  let searchUrl = `${API_URL}?serviceKey=${SERVICE_KEY}&pageNo=1&numOfRows=${limit}&dataType=json&bzowrRgstNo=${targetBNo6}`;
  if (queryName) {
    searchUrl += `&wkplNm=${encodeURIComponent(queryName)}`;
  }

  try {
    const response = await fetchNpsWithTimeout(searchUrl, NPS_FETCH_TIMEOUT_MS);

    if (!response.ok) return { ok: false, items: null };
    const text = await response.text();
    if (text.includes("Forbidden") || (text.includes("<resultCode>") && !text.includes("NORMAL SERVICE"))) {
      return { ok: false, items: null };
    }

    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      return { ok: false, items: null };
    }

    const resultCode = String(json?.response?.header?.resultCode ?? "").trim();
    if (resultCode && resultCode !== "00") {
      return { ok: false, items: null };
    }

    const items = json?.response?.body?.items?.item;
    if (!items) return { ok: true, items: null };

    const list = Array.isArray(items) ? items : [items];

    // 사업자등록번호 앞 6자리가 매칭되는 리스트 필터링
    let matchedList = list.filter((item: any) => {
      const apiBNo = String(item.bzowrRgstNo || "").replace(/[^0-9]/g, "");
      return apiBNo.startsWith(targetBNo6);
    });

    if (matchedList.length === 0) return { ok: true, items: null };

    // bzowrRgstNo 단독 조회(step c) 시 동일 앞 6자리 타 사업장 오매칭 방지를 위해 상호명 유사도 필터 적용
    if (!queryName) {
      const scored = matchedList
        .map((item: any) => ({
          item,
          score: computeNameSimilarity(String(item.wkplNm || ""), targetCleanName),
        }))
        .filter((x) => x.score > 0);

      if (scored.length === 0) return { ok: true, items: null };
      const maxScore = Math.max(...scored.map((x) => x.score));
      const minAcceptable = maxScore >= 2 ? 2 : 1;
      matchedList = scored.filter((x) => x.score >= minAcceptable).map((x) => x.item);
    }

    // 가입 상태 우선순위: 활성(wkplJnngStcd === "1" 또는 미기재) > 탈퇴("2")
    const activeMatches = matchedList.filter(isActiveWorkplace);
    const statusPool = activeMatches.length > 0 ? activeMatches : matchedList;

    // 진짜 본사 매칭 우선순위 선정 규칙:
    // 1순위: 이름에 일용직/공사용 꼬리말(일용, 현장, 공사, 납품, 용역, /, -)이 포함되지 않은 순수한 레코드
    const noiseKeywords = ["일용", "현장", "공사", "납품", "용역", "/", "-"];
    const pureMatches = statusPool.filter((item: any) => {
      const name = String(item.wkplNm || "");
      return !noiseKeywords.some((kw) => name.includes(kw));
    });

    const candidatePool = pureMatches.length > 0 ? pureMatches : statusPool;
    // 상호명 유사도 최우선 -> 가장 짧은(본사에 가까운) 사업장명 -> 최신 연월(dataCrtYm) 우선
    candidatePool.sort((a: any, b: any) => {
      const simDiff =
        computeNameSimilarity(String(b.wkplNm || ""), targetCleanName) -
        computeNameSimilarity(String(a.wkplNm || ""), targetCleanName);
      if (simDiff !== 0) return simDiff;
      const activeDiff = Number(isActiveWorkplace(b)) - Number(isActiveWorkplace(a));
      if (activeDiff !== 0) return activeDiff;
      const lenDiff = String(a.wkplNm || "").length - String(b.wkplNm || "").length;
      if (lenDiff !== 0) return lenDiff;
      return String(b.dataCrtYm || "").localeCompare(String(a.dataCrtYm || ""));
    });

    const bestWkplNm = candidatePool[0].wkplNm;
    const sameWorkplaceMonthlyList = candidatePool
      .filter((item: any) => item.wkplNm === bestWkplNm)
      .sort((a: any, b: any) => {
        const dtDiff = String(b.dataCrtYm || "").localeCompare(String(a.dataCrtYm || ""));
        if (dtDiff !== 0) return dtDiff;
        return Number(isActiveWorkplace(b)) - Number(isActiveWorkplace(a));
      });

    // 월별 중복 제거
    const uniqueByMonth = new Map<string, any>();
    for (const item of sameWorkplaceMonthlyList) {
      const ym = String(item.dataCrtYm || item.seq);
      if (!uniqueByMonth.has(ym)) {
        uniqueByMonth.set(ym, item);
      }
    }

    return { ok: true, items: Array.from(uniqueByMonth.values()) };
  } catch (err) {
    console.error(`NPS Search Error for ${queryName || targetBNo6}:`, err);
    return { ok: false, items: null };
  }
}

async function fetchNpsMonthDetail(seq: string | number, dataCrtYm?: string) {
  const detailUrl = `https://apis.data.go.kr/B552015/NpsBplcInfoInqireServiceV2/getDetailInfoSearchV2?serviceKey=${SERVICE_KEY}&dataType=json&seq=${seq}`;
  const periodUrl = `https://apis.data.go.kr/B552015/NpsBplcInfoInqireServiceV2/getPdAcctoSttusInfoSearchV2?serviceKey=${SERVICE_KEY}&dataType=json&seq=${seq}`;

  try {
    const [detailResponse, periodResponse] = await Promise.all([
      fetchNpsWithTimeout(detailUrl, NPS_FETCH_TIMEOUT_MS),
      fetchNpsWithTimeout(periodUrl, NPS_FETCH_TIMEOUT_MS).catch(() => null),
    ]);

    if (!detailResponse.ok) return { ok: false as const, detail: null };
    const detailText = await detailResponse.text();
    const detailJson = JSON.parse(detailText);
    const detailItem = detailJson?.response?.body?.items?.item;
    const targetDetail = Array.isArray(detailItem) ? detailItem[0] : detailItem;
    if (!targetDetail) return { ok: true as const, detail: null };

    const pepCnt = parseInt(targetDetail.jnngpCnt || targetDetail.npsSbscrbNmps || "0", 10);
    const npsChrgAmt = parseInt(targetDetail.crrmmNtcAmt || "0", 10);
    const npsSector = targetDetail.vldtVlKrnNm || "";

    let newAcqsNmps = 0;
    let lossSbscrbNmps = 0;

    if (periodResponse && periodResponse.ok) {
      try {
        const periodText = await periodResponse.text();
        const periodJson = JSON.parse(periodText);
        const periodItem = periodJson?.response?.body?.items?.item;
        const targetPeriod = Array.isArray(periodItem) ? periodItem[0] : periodItem;
        if (targetPeriod) {
          newAcqsNmps = parseInt(targetPeriod.nwAcqzrCnt || "0", 10);
          lossSbscrbNmps = parseInt(targetPeriod.lssJnngpCnt || "0", 10);
        }
      } catch {
        // ignore period parse error
      }
    }

    const ym = String(dataCrtYm || "").replace(/[^0-9]/g, "");
    const recordMonth = ym.length >= 6 ? `${ym.substring(0, 4)}-${ym.substring(4, 6)}` : "";

    return {
      ok: true as const,
      detail: {
        wkplNm: targetDetail.wkplNm || "",
        pepCnt,
        npsChrgAmt,
        npsSector,
        newAcqsNmps,
        lossSbscrbNmps,
        dataCrtYm: ym,
        recordMonth,
      },
    };
  } catch {
    return { ok: false as const, detail: null };
  }
}

const PLACEHOLDER_COMPANY_NAMES = new Set([
  "상호 정보 없음",
  "상호 미등록 사업자",
  "불러오는 중...",
  "정보 조회 중...",
]);

/**
 * 국민연금공단 V2 API 조회 결과와 정상 응답 여부(`ok`)를 함께 반환합니다.
 * (`ok: false`인 일시적 네트워크/타임아웃 오류 시 호출 측에서 `nps_last_sync_at` 갱신을 생략할 수 있습니다.)
 */
export async function getNpsBplcInfoDetailed(
  bzowrRgstNo: string,
  companyNm: string
): Promise<NpsBplcLookupResult> {
  const cleanBNo = String(bzowrRgstNo || "").replace(/[^0-9]/g, "");
  const origName = String(companyNm || "").trim();
  if (cleanBNo.length !== 10 || !origName || PLACEHOLDER_COMPANY_NAMES.has(origName)) {
    return { ok: true, data: null };
  }
  if (!SERVICE_KEY) {
    return { ok: false, data: null };
  }

  const targetBNo6 = cleanBNo.substring(0, 6);
  const cleanCompanyNm = stripCorpSuffix(origName);
  const targetCleanName = normalizeCompanyName(origName);

  let anyOk = false;
  let matchedMonthlyList: any[] | null = null;

  // (a) bzowrRgstNo + origName 정밀 검색
  const stepA = await searchNpsBplcList(origName, targetBNo6, targetCleanName, 100);
  if (stepA.ok) anyOk = true;
  matchedMonthlyList = stepA.items;

  // (b) bzowrRgstNo + cleanCompanyNm 검색 (원본과 다를 때만)
  if (!matchedMonthlyList && cleanCompanyNm && cleanCompanyNm !== origName) {
    const stepB = await searchNpsBplcList(cleanCompanyNm, targetBNo6, targetCleanName, 100);
    if (stepB.ok) anyOk = true;
    matchedMonthlyList = stepB.items;
  }

  // (c) bzowrRgstNo 단독 조회 + 상호명 유사도 필터링
  if (!matchedMonthlyList) {
    const stepC = await searchNpsBplcList(null, targetBNo6, targetCleanName, 100);
    if (stepC.ok) anyOk = true;
    matchedMonthlyList = stepC.items;
  }

  if (!matchedMonthlyList || matchedMonthlyList.length === 0 || !matchedMonthlyList[0].seq) {
    console.warn(`[NPS API] No matched company found for ${companyNm} (RegNo prefix: ${targetBNo6})`);
    return { ok: anyOk, data: null };
  }

  // 최근 최대 6개월치 seq를 병렬 조회하여 최신 상태 및 월별 고용 추이 동시 확보
  const recentMonths = matchedMonthlyList.slice(0, 6);
  const detailResults = await Promise.all(
    recentMonths.map((m) => fetchNpsMonthDetail(m.seq, m.dataCrtYm))
  );

  const anyDetailOk = detailResults.some((r) => r.ok);
  const validDetails = detailResults
    .map((r) => r.detail)
    .filter((d): d is NonNullable<typeof d> => d !== null && d.pepCnt > 0);
  if (validDetails.length === 0) {
    return { ok: anyDetailOk, data: null };
  }

  const latest = validDetails[0];
  const monthlyHistory: NpsMonthlyRecord[] = validDetails
    .filter((d) => Boolean(d.recordMonth))
    .map((d) => ({
      recordMonth: d.recordMonth,
      employees: d.pepCnt,
      newAcquisitions: d.newAcqsNmps,
      losses: d.lossSbscrbNmps,
      npsChargeAmount: d.npsChrgAmt,
    }))
    .sort((a, b) => a.recordMonth.localeCompare(b.recordMonth));

  return {
    ok: true,
    data: {
      wkplNm: latest.wkplNm || matchedMonthlyList[0].wkplNm || "",
      bzowrRgstNo: cleanBNo,
      npsSbscrbNmps: latest.pepCnt,
      newAcqsNmps: latest.newAcqsNmps,
      lossSbscrbNmps: latest.lossSbscrbNmps,
      npsChrgAmt: latest.npsChrgAmt,
      npsSector: latest.npsSector,
      dataCrtYm: latest.dataCrtYm,
      monthlyHistory,
    },
  };
}

/**
 * 국민연금공단 V2 API를 통해 사업자등록번호(10자리) 기준의 국민연금 가입 기본 정보(가입자수 및 최근 월별 추이)를 실시간 조회합니다.
 */
export async function getNpsBplcInfo(bzowrRgstNo: string, companyNm: string): Promise<NpsBplcInfo | null> {
  const res = await getNpsBplcInfoDetailed(bzowrRgstNo, companyNm);
  return res.data;
}
