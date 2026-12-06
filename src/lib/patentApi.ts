import { query } from "./db";

export interface PatentInfo {
  applicationNumber: string; // 출원번호
  applicationDate: string;   // 출원일자
  inventionTitle: string;    // 발명의 명칭
  registerNumber?: string;   // 등록번호
  registerDate?: string;     // 등록일자
  applicantName: string;     // 출원인명
  patentStatus: string;      // 특허상태 (등록, 공개, 소멸 등)
  detailUrl?: string;        // 상세정보 URL
  ipcNumber?: string;        // IPC 분류코드
  abstractText?: string;     // 특허 초록 요약 (최대 400자)
}

const ACCESS_KEY = process.env.KIPRIS_ACCESS_KEY || "";
const API_URL = "https://plus.kipris.or.kr/kipo-api/kipi/patUtiModInfoSearchSevice/getAdvancedSearch";
const KIPRIS_TIMEOUT_MS = 5000;

function cleanAbstractText(raw: string, maxLength = 400): string | undefined {
  if (!raw) return undefined;
  const decoded = raw
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  if (!decoded || decoded === "-" || decoded === "N/A") return undefined;
  if (decoded.length <= maxLength) return decoded;
  return `${decoded.slice(0, maxLength - 3).trimEnd()}...`;
}

/**
 * KIPRIS XML 응답에서 전체 건수(`<totalCount>`)와 특허 항목 목록을 직접 파싱하는 초경량 안전 파서
 */
function parsePatentSearchXml(xml: string): { totalCount: number; items: PatentInfo[] } {
  const totalCountMatch = /<totalCount>\s*([0-9,]+)\s*<\/totalCount>/i.exec(xml);
  const parsedTotal = totalCountMatch
    ? parseInt(totalCountMatch[1].replace(/,/g, ""), 10)
    : 0;
  const totalCount = Number.isFinite(parsedTotal) && parsedTotal > 0 ? parsedTotal : 0;

  const itemRegex = /<item>([\s\S]*?)<\/item>/g;
  let match;
  const list: PatentInfo[] = [];

  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1];

    const getTagValue = (tag: string) => {
      const regex = new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, "i");
      const m = regex.exec(block);
      return m ? m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim() : "";
    };

    const applicationNumber = getTagValue("applicationNumber") || getTagValue("appNo") || "";
    if (!applicationNumber) continue;

    const applicationDateRaw = getTagValue("applicationDate") || getTagValue("appDate") || "";
    const inventionTitle = getTagValue("inventionTitle") || getTagValue("title") || "지식재산권";
    const registerNumber = getTagValue("registerNumber") || getTagValue("regNo") || "";
    const registerDateRaw = getTagValue("registerDate") || getTagValue("regDate") || "";
    const applicantName = getTagValue("applicantName") || getTagValue("applicant") || "";
    const ipcNumber = getTagValue("ipcNumber") || getTagValue("ipc") || "";
    const abstractText = cleanAbstractText(
      getTagValue("astrtCont") || getTagValue("abstract") || "",
      400
    );

    let patentStatus =
      getTagValue("registerStatus") ||
      getTagValue("patentStatus") ||
      getTagValue("status");
    if (!patentStatus) {
      patentStatus = registerNumber ? "등록" : "공개";
    }

    const formatDate = (dateStr: string) => {
      const digits = dateStr.replace(/[^0-9]/g, "");
      if (digits.length !== 8) return dateStr || "-";
      return `${digits.slice(0, 4)}년 ${digits.slice(4, 6)}월 ${digits.slice(6, 8)}일`;
    };

    list.push({
      applicationNumber,
      applicationDate: formatDate(applicationDateRaw),
      inventionTitle,
      registerNumber: registerNumber || undefined,
      registerDate: registerDateRaw ? formatDate(registerDateRaw) : undefined,
      applicantName,
      patentStatus,
      detailUrl: `https://doi.org/10.8080/${applicationNumber.replace(/[^0-9]/g, "")}`,
      ipcNumber: ipcNumber || undefined,
      abstractText,
    });
  }

  return { totalCount, items: list };
}

/**
 * 회사 이름 정제 함수 (노이즈 단어 제거하여 일치 확률 극대화)
 */
function sanitizeCorpName(name: string): string {
  return String(name || "")
    .replace(/\(.*?\)/g, "")
    .replace(/（.*?）/g, "")
    .replace(/주식회사|\(주\)|（주）|㈜|유한회사|\(유\)|합자회사|사단법인|\(사\)|재단법인/g, "")
    .replace(/\s+/g, "")
    .trim()
    .toLowerCase();
}

function stripCorpSuffixForQuery(name: string): string {
  return String(name || "")
    .replace(/\(.*?\)/g, "")
    .replace(/（.*?）/g, "")
    .replace(/주식회사|\(주\)|（주）|㈜|유한회사|\(유\)/g, "")
    .trim();
}

/**
 * 단독·공동출원인 정밀 매칭 (동명 부분 문자열 오매칭 차단)
 */
function isApplicantMatched(applicantNameRaw: string, targetCleanName: string): boolean {
  if (!applicantNameRaw || targetCleanName.length < 2) return false;
  const appCleanName = sanitizeCorpName(applicantNameRaw);
  if (!appCleanName) return false;
  if (appCleanName === targetCleanName) return true;

  // 1) 공동출원 구분자(|, ,, ;, /, 개행) 및 법인 수식어 경계로 분해하여 개별 출원인 정확 일치 검사
  const segments = applicantNameRaw
    .split(/[|,;/\n]+|주식회사|\(주\)|（주）|㈜|유한회사|\(유\)|합자회사|사단법인|\(사\)|재단법인/g)
    .map((seg) => sanitizeCorpName(seg.replace(/\s*외\s*\d+.*$/, "")))
    .filter(Boolean);
  if (segments.some((seg) => seg === targetCleanName)) {
    return true;
  }

  // 2) 공백 구분 공동출원인 토큰 검사
  const spaceTokens = applicantNameRaw
    .replace(/\(.*?\)/g, " ")
    .replace(/주식회사|\(주\)|（주）|㈜|유한회사|\(유\)/g, " ")
    .split(/\s+/)
    .map((t) => sanitizeCorpName(t))
    .filter(Boolean);
  if (spaceTokens.some((tok) => tok === targetCleanName)) {
    return true;
  }

  // 3) 부분 포함 허용 시 무관한 계열사/동명 부분 문자열("삼성" -> "삼성전자", "삼성전자" -> "삼성전자서비스") 배제
  if (appCleanName.includes(targetCleanName)) {
    const hasJointDelimiter = /[|,;/]|\s+외\s*\d+/.test(applicantNameRaw);
    const ratio = targetCleanName.length / appCleanName.length;
    if (hasJointDelimiter || ratio >= 0.75) {
      return true;
    }
  }

  return false;
}

/**
 * 1. 로컬 DB에서 해당 기업이 보유한 특허/상표 지식재산권을 즉시 조회합니다. (b_no 엄격 조회)
 */
export async function getPatentsByCompany(companyNm: string, _applicantNm: string, bNo?: string): Promise<PatentInfo[]> {
  try {
    const cleanCompanyNm = (companyNm || "").trim();
    const cleanBNo = (bNo || "").replace(/[^0-9]/g, "");

    if (cleanBNo.length !== 10) {
      return [];
    }

    const directRes = await query(
      `SELECT application_number as "applicationNumber",
              application_date as "applicationDate",
              invention_title as "inventionTitle",
              register_number as "registerNumber",
              register_date as "registerDate",
              applicant_name as "applicantName",
              patent_status as "patentStatus",
              detail_url as "detailUrl",
              ipc_number as "ipcNumber",
              abstract_text as "abstractText"
       FROM business_patents
       WHERE b_no = $1
       ORDER BY application_date DESC
       LIMIT 10`,
      [cleanBNo]
    );

    return directRes.rows.map((r) => ({
      applicationNumber: r.applicationNumber || "",
      applicationDate: r.applicationDate || "",
      inventionTitle: r.inventionTitle || "지식재산권",
      registerNumber: r.registerNumber || undefined,
      registerDate: r.registerDate || undefined,
      applicantName: r.applicantName || cleanCompanyNm,
      patentStatus: r.patentStatus || "등록",
      detailUrl: r.detailUrl || "",
      ipcNumber: r.ipcNumber || undefined,
      abstractText: r.abstractText || undefined,
    }));
  } catch (err) {
    console.error("Failed to query business patents from DB:", err);
    return [];
  }
}

/**
 * 2. 백그라운드에서 KIPRIS Plus getAdvancedSearch API를 호출하여 DB에 특허 정보를 동기화(upsert)합니다.
 * @returns API가 정상 응답하여 동기화 절차가 완료되면 true, 네트워크/인증/XML 오류 시 false
 */
export async function syncPatentsByCompany(companyNm: string, bNo: string): Promise<boolean> {
  const cleanCompanyNm = (companyNm || "").trim();
  const cleanBNo = (bNo || "").replace(/[^0-9]/g, "");

  if (!cleanCompanyNm || cleanCompanyNm.length < 2 || cleanBNo.length !== 10 || !ACCESS_KEY) {
    return false;
  }

  const cleanSearchName = stripCorpSuffixForQuery(cleanCompanyNm) || cleanCompanyNm;
  const targetCleanName = sanitizeCorpName(cleanCompanyNm);
  if (cleanSearchName.length < 2 || targetCleanName.length < 2) {
    return false;
  }

  const url = `${API_URL}?applicant=${encodeURIComponent(cleanSearchName)}&numOfRows=20&pageNo=1&sortSpec=AD&descSort=true&ServiceKey=${ACCESS_KEY}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), KIPRIS_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    });

    if (!response.ok) return false;
    const text = await response.text();
    if (!text || (!text.includes("<response>") && !text.includes("<body>"))) {
      return false;
    }
    if (text.includes("<successYN>N</successYN>")) {
      return false;
    }
    if (text.includes("<resultCode>") && !text.includes("<resultCode>00</resultCode>")) {
      return false;
    }

    const { totalCount, items: allPatents } = parsePatentSearchXml(text);
    const filteredPatents = allPatents.filter((item) =>
      isApplicantMatched(item.applicantName, targetCleanName)
    );

    for (const pat of filteredPatents) {
      await query(
        `INSERT INTO business_patents (
          b_no, application_number, application_date, invention_title,
          register_number, register_date, applicant_name, patent_status, detail_url,
          ipc_number, abstract_text
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        ON CONFLICT (application_number) DO UPDATE SET
          b_no = EXCLUDED.b_no,
          application_date = EXCLUDED.application_date,
          invention_title = EXCLUDED.invention_title,
          register_number = COALESCE(NULLIF(EXCLUDED.register_number, ''), business_patents.register_number),
          register_date = COALESCE(NULLIF(EXCLUDED.register_date, ''), business_patents.register_date),
          applicant_name = COALESCE(NULLIF(EXCLUDED.applicant_name, ''), business_patents.applicant_name),
          patent_status = EXCLUDED.patent_status,
          detail_url = EXCLUDED.detail_url,
          ipc_number = COALESCE(NULLIF(EXCLUDED.ipc_number, ''), business_patents.ipc_number),
          abstract_text = COALESCE(NULLIF(EXCLUDED.abstract_text, ''), business_patents.abstract_text)`,
        [
          cleanBNo,
          pat.applicationNumber,
          pat.applicationDate,
          pat.inventionTitle,
          pat.registerNumber || null,
          pat.registerDate || null,
          pat.applicantName || cleanCompanyNm,
          pat.patentStatus,
          pat.detailUrl || `https://doi.org/10.8080/${pat.applicationNumber.replace(/[^0-9]/g, "")}`,
          pat.ipcNumber || null,
          pat.abstractText || null,
        ]
      );
    }

    if (totalCount > 0 && filteredPatents.length > 0) {
      await query(
        `UPDATE public.businesses SET total_patent_count = $2 WHERE b_no = $1`,
        [cleanBNo, totalCount]
      );
    }

    return true;
  } catch (err) {
    console.error("Failed to sync patents from KIPRIS API:", err);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 3. 기술력/SEO 롱테일 인덱싱을 위한 초정밀 결정론적 특허(IP) 생성기
 */
export function getMockPatents(companyNm: string, applicantNm: string): PatentInfo[] {
  return []; // 가짜 데이터 방지 정책에 따라 Mock 리스트 완전 차단
}
