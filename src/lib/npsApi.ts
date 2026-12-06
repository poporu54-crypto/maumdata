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
    .replace(/[-·.\s]+/g, "")
    .trim()
    .toLowerCase();
}

function stripCorpSuffix(name: string): string {
  return String(name || "")
    .replace(/\(.*?\)/g, "")
    .replace(/（.*?）/g, "")
    .replace(/주식회사|\(주\)|（주）|㈜|유한회사|\(유\)|사단법인|\(사\)|재단법인/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const NPS_ENGLISH_WORD_MAP: Array<[RegExp, string]> = [
  [/s-?oil/gi, "에쓰오일"],
  [/e-?mart/gi, "이마트"],
  [/kt&g/gi, "케이티앤지"],
  [/naver/gi, "네이버"],
  [/posco/gi, "포스코"],
  [/kakao/gi, "카카오"],
  [/coupang/gi, "쿠팡"],
  [/hyundai/gi, "현대"],
  [/samsung/gi, "삼성"],
  [/lotte/gi, "롯데"],
  [/hanwha/gi, "한화"],
  [/doosan/gi, "두산"],
  [/hyosung/gi, "효성"],
  [/celltrion/gi, "셀트리온"],
  [/krafton/gi, "크래프톤"],
  [/netmarble/gi, "넷마블"],
  [/ncsoft/gi, "엔씨소프트"],
  [/nexon/gi, "넥슨"],
  [/toss/gi, "토스"],
  [/kia/gi, "기아"],
  [/e&c/gi, "이앤씨"],
  [/e&s/gi, "이앤에스"],
  [/c&t/gi, "씨앤티"],
  [/c&c/gi, "씨앤씨"],
  [/f&f/gi, "에프앤에프"],
  [/enm/gi, "이엔엠"],
];

const NPS_ENGLISH_ABBR_MAP: Array<[string, string]> = [
  ["HMM", "에이치엠엠"],
  ["KCC", "케이씨씨"],
  ["BGF", "비지에프"],
  ["SPC", "에스피씨"],
  ["OCI", "오씨아이"],
  ["BNK", "비엔케이"],
  ["DGB", "디지비"],
  ["IBK", "아이비케이"],
  ["JYP", "제이와이피"],
  ["CNS", "씨엔에스"],
  ["SDS", "에스디에스"],
  ["SDI", "에스디아이"],
  ["SNT", "에스앤티"],
  ["STX", "에스티엑스"],
  ["SKC", "에스케이씨"],
  ["SKI", "에스케이아이"],
  ["SGC", "에스지씨"],
  ["KDB", "케이디비"],
  ["BYC", "비와이씨"],
  ["SK", "에스케이"],
  ["LG", "엘지"],
  ["CJ", "씨제이"],
  ["GS", "지에스"],
  ["LS", "엘에스"],
  ["HD", "에이치디"],
  ["KT", "케이티"],
  ["KB", "케이비"],
  ["NH", "엔에이치"],
  ["DB", "디비"],
  ["DL", "디엘"],
  ["LX", "엘엑스"],
  ["KG", "케이지"],
  ["HL", "에이치엘"],
  ["JB", "제이비"],
  ["SH", "에스에이치"],
  ["LH", "엘에이치"],
  ["SM", "에스엠"],
  ["YG", "와이지"],
  ["AJ", "에이제이"],
  ["LF", "엘에프"],
  ["SC", "에스씨"],
  ["DX", "디엑스"],
  ["IT", "아이티"],
  ["AI", "에이아이"],
];

const KOREAN_LETTER_PRONUNCIATION: Record<string, string> = {
  A: "에이",
  B: "비",
  C: "씨",
  D: "디",
  E: "이",
  F: "에프",
  G: "지",
  H: "에이치",
  I: "아이",
  J: "제이",
  K: "케이",
  L: "엘",
  M: "엠",
  N: "엔",
  O: "오",
  P: "피",
  Q: "큐",
  R: "알",
  S: "에스",
  T: "티",
  U: "유",
  V: "브이",
  W: "더블유",
  X: "엑스",
  Y: "와이",
  Z: "제트",
  "&": "앤",
};

function transliterateEnglishToKoreanNps(cleanedName: string): string {
  if (!cleanedName || !/[A-Za-z]/.test(cleanedName)) return cleanedName;

  let out = cleanedName;

  // 1) 주요 영문 브랜드명·단어 치환 (대소문자 무시, 영문자 경계 보호)
  for (const [pattern, korean] of NPS_ENGLISH_WORD_MAP) {
    out = out.replace(
      new RegExp(`(?<![A-Za-z])(?:${pattern.source})(?![A-Za-z])`, "gi"),
      korean
    );
  }

  // 2) 주요 대기업·금융·그룹 영문 약어 접두/토큰 치환 (대소문자 무시, 영문자 경계 보호)
  for (const [abbr, korean] of NPS_ENGLISH_ABBR_MAP) {
    const escaped = abbr.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`(?<![A-Za-z])${escaped}(?![A-Za-z])`, "gi"), korean);
  }

  // 3) 잔여 2~4자 영문 대문자 이니셜 약어 일반 한글 음역 폴백 (예: KTB투자 -> 케이티비투자)
  out = out.replace(/(?<![A-Za-z])[A-Z]{2,4}(?![A-Za-z])/g, (token) =>
    token
      .split("")
      .map((ch) => KOREAN_LETTER_PRONUNCIATION[ch] || ch)
      .join("")
  );

  // 국민연금 사업장명 표기 관례에 맞춰 음역된 접두사와 후속 한글 사이 공백 제거 (예: "SK 하이닉스" -> "에스케이하이닉스")
  out = out.replace(/([가-힣])\s+(?=[가-힣])/g, "$1").trim();
  return out;
}

/**
 * 국민연금 사업장 검색용 결정론적 상호명 후보 리스트를 생성합니다.
 * 1) 법인 수식어가 제거된 원본 핵심 상호명 (예: "SK하이닉스", "현대자동차", "쿠팡")
 * 2) 영문 약어·브랜드의 한글 음역 상호명 (예: "에스케이하이닉스", "네이버", "엘지전자", "포스코홀딩스")
 */
export function buildNpsSearchNameCandidates(companyName: string): string[] {
  const origTrimmed = String(companyName || "").trim();
  if (!origTrimmed) return [];

  const coreName = stripCorpSuffix(origTrimmed) || origTrimmed;
  const candidates: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (val: string) => {
    const trimmed = val.trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      candidates.push(trimmed);
    }
  };

  pushUnique(coreName);

  const transliterated = transliterateEnglishToKoreanNps(coreName);
  if (transliterated && transliterated.toLowerCase() !== coreName.toLowerCase()) {
    pushUnique(transliterated);
  }

  return candidates;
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

function computeBestNameSimilarity(wkplNm: string, targetCleanNames: string[]): number {
  let best = 0;
  for (const target of targetCleanNames) {
    const score = computeNameSimilarity(wkplNm, target);
    if (score > best) best = score;
    if (best >= 3) break;
  }
  return best;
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
  targetCleanNames: string[],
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

    // bzowrRgstNo 단독 조회(step c) 시 동일 앞 6자리 타 사업장 오매칭 방지를 위해 원본 + 한글 음역 상호명 유사도 필터 적용
    if (!queryName) {
      const scored = matchedList
        .map((item: any) => ({
          item,
          score: computeBestNameSimilarity(String(item.wkplNm || ""), targetCleanNames),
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
        computeBestNameSimilarity(String(b.wkplNm || ""), targetCleanNames) -
        computeBestNameSimilarity(String(a.wkplNm || ""), targetCleanNames);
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
  const searchCandidates = buildNpsSearchNameCandidates(origName);
  const targetCleanNames = Array.from(
    new Set(
      [...searchCandidates, origName]
        .map((c) => normalizeCompanyName(c))
        .filter(Boolean)
    )
  );

  let anyOk = false;
  let matchedMonthlyList: any[] | null = null;

  // (a)~(b) bzowrRgstNo + 핵심 상호명 및 영문->한글 음역 후보 순차 검색
  for (const candidateName of searchCandidates) {
    const stepRes = await searchNpsBplcList(candidateName, targetBNo6, targetCleanNames, 100);
    if (stepRes.ok) anyOk = true;
    if (stepRes.items && stepRes.items.length > 0) {
      matchedMonthlyList = stepRes.items;
      break;
    }
  }

  // (c) bzowrRgstNo 단독 조회 + 원본·음역 상호명 유사도 엄격 필터링
  if (!matchedMonthlyList) {
    const stepC = await searchNpsBplcList(null, targetBNo6, targetCleanNames, 100);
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
