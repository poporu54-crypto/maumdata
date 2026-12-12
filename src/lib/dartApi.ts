import { query } from "./db";

export interface DartDisclosure {
  corpCode: string;   // 고유번호
  corpName: string;   // 회사명
  reportNm: string;   // 보고서 명칭
  rceptNo: string;    // 접수번호 (상세 링크용)
  flrNm: string;      // 공시 제출인
  rceptDt: string;    // 접수일자 (YYYYMMDD)
  rm?: string;        // 비고
  detailUrl: string;  // DART 직접 뷰어 연결 링크
}

const DART_API_KEY = process.env.DART_API_KEY || "";
const DART_TIMEOUT_MS = 5000;

/**
 * 1. 로컬 DB에서 해당 기업의 최근 공시 목록을 가져옵니다. (실시간 외부 API 호출 차단)
 */
export async function getRecentDisclosures(corpCode: string, limit = 8): Promise<DartDisclosure[]> {
  if (!corpCode || corpCode.trim().length !== 8) return [];
  try {
    const res = await query(
      `SELECT d.rcept_no as "rceptNo",
              d.report_nm as "reportNm",
              d.flr_nm as "flrNm",
              d.rcept_dt as "rceptDt",
              d.rm as "rm",
              d.detail_url as "detailUrl",
              b.dart_code as "corpCode",
              b.b_nm as "corpName"
       FROM businesses b
       CROSS JOIN LATERAL (
         SELECT rcept_no, report_nm, flr_nm, rcept_dt, rm, detail_url
         FROM business_disclosures
         WHERE b_no = b.b_no
         ORDER BY rcept_dt DESC
         LIMIT $2
       ) d
       WHERE b.dart_code = $1
       ORDER BY d.rcept_dt DESC
       LIMIT $2`,
      [corpCode, limit]
    );

    return res.rows.map(r => ({
      corpCode: r.corpCode || "",
      corpName: r.corpName || "",
      reportNm: r.reportNm || "",
      rceptNo: r.rceptNo || "",
      flrNm: r.flrNm || "",
      rceptDt: r.rceptDt || "",
      rm: r.rm || "",
      detailUrl: r.detailUrl || ""
    }));
  } catch (err) {
    console.error("Failed to query business disclosures from DB:", err);
    return [];
  }
}

/**
 * 2. 로컬 DB에서 해당 기업의 주요 정기 공시(사업보고서, 반기보고서, 분기보고서) 목록을 가져옵니다.
 */
export async function getRecentKeyDisclosures(corpCode: string, limit = 8): Promise<DartDisclosure[]> {
  if (!corpCode || corpCode.trim().length !== 8) return [];
  try {
    const res = await query(
      `SELECT d.rcept_no as "rceptNo",
              d.report_nm as "reportNm",
              d.flr_nm as "flrNm",
              d.rcept_dt as "rceptDt",
              d.rm as "rm",
              d.detail_url as "detailUrl",
              b.dart_code as "corpCode",
              b.b_nm as "corpName"
       FROM businesses b
       CROSS JOIN LATERAL (
         SELECT rcept_no, report_nm, flr_nm, rcept_dt, rm, detail_url
         FROM business_disclosures
         WHERE b_no = b.b_no AND is_key_disclosure = true
         ORDER BY rcept_dt DESC
         LIMIT $2
       ) d
       WHERE b.dart_code = $1
       ORDER BY d.rcept_dt DESC
       LIMIT $2`,
      [corpCode, limit]
    );

    return res.rows.map(r => ({
      corpCode: r.corpCode || "",
      corpName: r.corpName || "",
      reportNm: r.reportNm || "",
      rceptNo: r.rceptNo || "",
      flrNm: r.flrNm || "",
      rceptDt: r.rceptDt || "",
      rm: r.rm || "",
      detailUrl: r.detailUrl || ""
    }));
  } catch (err) {
    console.error("Failed to query business key disclosures from DB:", err);
    return [];
  }
}

/**
 * 3. 백그라운드에서 OpenDART API를 호출하여 일반 공시와 정기 공시(`pblntf_ty=A`)를 병합해 DB에 캐싱합니다.
 * @returns DART API가 정상 응답(`000` 또는 `013`)하면 true, HTTP/네트워크/인증 오류 시 false
 */
export async function syncDisclosuresByCompany(bNo: string, corpCode: string): Promise<boolean> {
  const cleanBNo = (bNo || "").replace(/[^0-9]/g, "");
  const cleanCorpCode = (corpCode || "").trim();
  if (cleanBNo.length !== 10 || cleanCorpCode.length !== 8 || !DART_API_KEY) return false;

  const today = new Date();
  const threeYearsAgo = new Date();
  threeYearsAgo.setFullYear(today.getFullYear() - 3);

  const formatDate = (date: Date) => {
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, "0");
    const dd = String(date.getDate()).padStart(2, "0");
    return `${yyyy}${mm}${dd}`;
  };

  const bgnDe = formatDate(threeYearsAgo);
  const endDe = formatDate(today);

  // 일반 공시 및 정기 공시 목록을 각각 수집
  const fetchDarts = async (isKey: boolean): Promise<{ ok: boolean; list: any[] }> => {
    const keyParam = isKey ? "&pblntf_ty=A" : "";
    const limit = 30;
    const url = `https://opendart.fss.or.kr/api/list.json?crtfc_key=${DART_API_KEY}&corp_code=${cleanCorpCode}&bgn_de=${bgnDe}&end_de=${endDe}${keyParam}&page_no=1&page_count=${limit}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DART_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        method: "GET",
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) return { ok: false, list: [] };
      const json = await response.json();
      if (json?.status === "000") {
        return { ok: true, list: Array.isArray(json.list) ? json.list : [] };
      }
      // 013: 조회된 데이터가 없습니다 (정상 응답)
      if (json?.status === "013") {
        return { ok: true, list: [] };
      }
      console.warn(`[DART API] Error status ${json?.status}: ${json?.message || ""}`);
      return { ok: false, list: [] };
    } catch (e) {
      console.error("[DART API] Fetch failed:", e);
      return { ok: false, list: [] };
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    const [normalRes, keyRes] = await Promise.all([
      fetchDarts(false),
      fetchDarts(true),
    ]);

    if (!normalRes.ok && !keyRes.ok) {
      return false;
    }

    // 일반 공시 + 정기 공시(사업·반기·분기보고서)를 rcept_no 기준으로 병합하여 정기 공시 누락 방지
    const mergedMap = new Map<string, { item: any; isKey: boolean }>();
    for (const item of normalRes.list) {
      const rceptNo = String(item?.rcept_no || "").trim();
      if (!rceptNo) continue;
      mergedMap.set(rceptNo, { item, isKey: false });
    }
    for (const item of keyRes.list) {
      const rceptNo = String(item?.rcept_no || "").trim();
      if (!rceptNo) continue;
      const existing = mergedMap.get(rceptNo);
      if (existing) {
        existing.isKey = true;
      } else {
        mergedMap.set(rceptNo, { item, isKey: true });
      }
    }

    for (const { item, isKey } of mergedMap.values()) {
      const rceptNo = String(item.rcept_no || "").trim();
      if (!rceptNo) continue;

      const rceptDtStr = String(item.rcept_dt || "").trim();
      const formattedDt = rceptDtStr.length === 8
        ? `${rceptDtStr.slice(0, 4)}-${rceptDtStr.slice(4, 6)}-${rceptDtStr.slice(6, 8)}`
        : rceptDtStr;

      const reportNm = String(item.report_nm || "");
      const flrNm = String(item.flr_nm || "");
      const rm = String(item.rm || "");
      const detailUrl = `https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${rceptNo}`;

      await query(
        `INSERT INTO business_disclosures (
          b_no, rcept_no, corp_code, report_nm, flr_nm, rcept_dt, rm, detail_url, is_key_disclosure
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        ON CONFLICT (rcept_no) DO UPDATE SET
          corp_code = COALESCE(NULLIF(EXCLUDED.corp_code, ''), business_disclosures.corp_code),
          report_nm = EXCLUDED.report_nm,
          flr_nm = EXCLUDED.flr_nm,
          rcept_dt = EXCLUDED.rcept_dt,
          rm = EXCLUDED.rm,
          detail_url = EXCLUDED.detail_url,
          is_key_disclosure = (business_disclosures.is_key_disclosure OR EXCLUDED.is_key_disclosure)`,
        [cleanBNo, rceptNo, cleanCorpCode, reportNm, flrNm, formattedDt, rm, detailUrl, isKey]
      );
    }

    if (mergedMap.size > 0) {
      await query(
        `UPDATE public.businesses
         SET has_disclosures = true
         WHERE b_no = $1 AND has_disclosures IS NOT TRUE`,
        [cleanBNo]
      );
    }

    return true;
  } catch (err) {
    console.error("Failed to sync DART disclosures:", err);
    return false;
  }
}
