export interface FtcMailOrderBusiness {
  brno: string;          // 사업자등록번호
  cmpNm: string;         // 상호명
  rprsNm: string;        // 대표자명
  repAddr: string;       // 주소
  rcptDt: string;        // 신고일자
  opStateNm: string;     // 운영상태 (정상영업 등)
  telNo?: string;        // 전화번호
  zipCd?: string;        // 우편번호
  wbsitAddr?: string;    // 홈페이지주소
  
  // 상세 정보 강화용 추가 필드
  mailOrderNo?: string;  // 통신판매신고번호
  declareOrg?: string;   // 신고기관
  goodsType?: string;    // 취급품목 (한글명)
  sellType?: string;     // 판매방식 (한글명)
  closeDate?: string;    // 폐업일자
  repEmail?: string;     // 대표 이메일
  changeHistory?: string;// 상호·대표자·소재지 변경이력 (chgCn)
  modifiedDate?: string; // 최종수정일자 (opnMdfcnDt)
  domains?: string[];    // 도메인 목록 (domnCn)
}

// 공정거래위원회 통신판매사업자 공식 취급품목 코드표 (trtmntPrdlstNm -> ntslPrdlstCn)
export const FTC_GOODS_CODE_MAP: Record<string, string> = {
  "01": "종합몰",
  "02": "교육/도서/완구/오락",
  "03": "가전",
  "04": "컴퓨터/사무용품",
  "05": "가구/수납용품",
  "06": "의류/패션/잡화/뷰티",
  "07": "레저/여행/공연",
  "08": "건강/식품",
  "09": "성인/성인용품",
  "10": "자동차/자동차용품",
  "11": "상품권",
  "12": "기타",
};

// 공정거래위원회 통신판매사업자 공식 판매방식 코드표 (ntslMthdNm -> ntslMthdCn)
export const FTC_SELL_CODE_MAP: Record<string, string> = {
  "01": "TV홈쇼핑",
  "02": "인터넷",
  "03": "카탈로그",
  "04": "신문잡지",
  "05": "기타",
};

function cleanFtcText(raw: unknown): string {
  const s = String(raw ?? "").trim();
  if (!s || s === "N/A" || s === "NULL" || s === "null" || s === "-") {
    return "";
  }
  return s;
}

function decodeFtcCodeTokens(raw: unknown, codeMap: Record<string, string>): string {
  const cleaned = cleanFtcText(raw);
  if (!cleaned) return "";

  // 숫자 코드 단독 또는 공백/구분자 나열(예: "01", "06 08", "01,12")인 경우 공식 한글명으로 디코딩
  if (/^\d{1,2}(?:[\s,/|]+\d{1,2})*$/.test(cleaned)) {
    const decoded = Array.from(
      new Set(
        cleaned
          .split(/[\s,/|]+/)
          .map((tok) => tok.trim().padStart(2, "0"))
          .map((code) => codeMap[code] || "")
          .filter(Boolean)
      )
    );
    return decoded.join(", ");
  }

  return cleaned.replace(/\s+/g, " ");
}

/**
 * 공정위 취급품목 문자열(`ntslPrdlstCn` 우선, 숫자 코드 `trtmntPrdlstNm` 폴백)을 한글 텍스트로 정규화합니다.
 */
export function decodeFtcGoodsType(raw: unknown): string {
  return decodeFtcCodeTokens(raw, FTC_GOODS_CODE_MAP);
}

/**
 * 공정위 판매방식 문자열(`ntslMthdCn` 우선, 숫자 코드 `ntslMthdNm` 폴백)을 한글 텍스트로 정규화합니다.
 */
export function decodeFtcSellType(raw: unknown): string {
  return decodeFtcCodeTokens(raw, FTC_SELL_CODE_MAP);
}

/**
 * 공정위 `domnCn` 필드(공백·쉼표·세미콜론으로 구분된 복수 도메인 및 오타 `http:/` 포함)를 정제된 배열로 파싱합니다.
 */
export function parseFtcDomains(raw: unknown): string[] {
  const cleaned = cleanFtcText(raw);
  if (!cleaned) return [];

  const tokens = cleaned
    .split(/[\s,;\n]+/)
    .map((tok) => tok.trim())
    .filter((tok) => Boolean(tok) && tok !== "N/A" && tok !== "-" && tok !== "없음" && tok !== "해당없음")
    .map((tok) =>
      tok
        .replace(/^https?:\/(?!\/)/i, (m) => `${m}/`)
        .replace(/\/+$/, "")
    );

  return Array.from(new Set(tokens));
}

/**
 * 공정위 `opnMdfcnDt` (예: `20260724000000`)를 `YYYYMMDD` 또는 최대 20자 문자열로 정규화합니다.
 */
export function normalizeFtcModifiedDate(raw: unknown): string {
  const cleaned = cleanFtcText(raw);
  if (!cleaned) return "";
  const digits = cleaned.replace(/[^0-9]/g, "");
  if (digits.length === 14 && digits.endsWith("000000")) {
    return digits.slice(0, 8);
  }
  if (digits.length >= 8) {
    return digits.slice(0, 8);
  }
  return cleaned.slice(0, 20);
}

// 사용자가 공공데이터포털에서 발급받은 공정위 API 전용 키 또는 기본 공통 키 활용
const SERVICE_KEY = process.env.FTC_SERVICE_KEY || process.env.DATA_PORTAL_SERVICE_KEY || "";
const FTC_TIMEOUT_MS = 5000;

/**
 * 공정거래위원회 통신판매사업자 등록상세 API를 조회하여 상세 정보를 반환합니다.
 * @param bNo 사업자등록번호 (10자리 숫자)
 */
export async function getFtcMailOrderInfo(bNo: string): Promise<FtcMailOrderBusiness | null> {
  const cleanBNo = bNo.replace(/[^0-9]/g, "");
  if (cleanBNo.length !== 10) return null;

  // 공정거래위원회_통신판매사업자 등록상세 제공 서비스 (v4)
  const url = `https://apis.data.go.kr/1130000/MllBsDtl_4Service/getMllBsInfoDetail_4?serviceKey=${SERVICE_KEY}&pageNo=1&numOfRows=1&resultType=json&brno=${cleanBNo}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FTC_TIMEOUT_MS);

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
      console.error(`FTC MailOrder API HTTP Error: ${response.status}`);
      return null;
    }

    const text = await response.text();
    
    // API 키 제한이나 Forbidden 에러 검증
    if (text.includes("Forbidden") || text.includes("<resultCode>") && !text.includes("NORMAL SERVICE")) {
      console.warn(`FTC API Auth Warning: Key might not be authorized for FTC service yet.`);
      return null;
    }

    let json;
    try {
      json = JSON.parse(text);
    } catch (e) {
      return null;
    }

    const items = json?.items ?? json?.response?.body?.items?.item ?? json?.response?.body?.items;
    const itemList = Array.isArray(items)
      ? items
      : items && typeof items === "object" && Object.keys(items).length > 0
        ? [items]
        : [];
    if (itemList.length > 0) {
      const item = itemList[0];
      if (!item || (!item.bzmnNm && !item.brno && !item.prmmiMnno)) {
        return null;
      }
      const domains = parseFtcDomains(item.domnCn);
      const goodsType = decodeFtcGoodsType(item.ntslPrdlstCn) || decodeFtcGoodsType(item.trtmntPrdlstNm);
      const sellType = decodeFtcSellType(item.ntslMthdCn) || decodeFtcSellType(item.ntslMthdNm);
      const changeHistory = cleanFtcText(item.chgCn);
      const modifiedDate = normalizeFtcModifiedDate(item.opnMdfcnDt);

      return {
        brno: item.brno || cleanBNo,
        cmpNm: item.bzmnNm || "",
        rprsNm: item.rprsvNm || "",
        repAddr: item.lctnAddr || item.lctnRnAddr || "",
        rcptDt: item.dclrDate || "",
        opStateNm: item.operSttusCdNm || item.bzmnRgsSttusSeNm || "정상영업",
        telNo: cleanFtcText(item.telno),
        zipCd: cleanFtcText(item.lctnRnOzip),
        wbsitAddr: domains[0] || cleanFtcText(item.domnCn),
        
        // 상세 지표 매핑 (한글 텍스트 필드 우선 + 변경이력·수정일·도메인 목록)
        mailOrderNo: cleanFtcText(item.prmmiMnno),
        declareOrg: cleanFtcText(item.dclrInstNm),
        goodsType,
        sellType,
        closeDate: cleanFtcText(item.clsbizDate),
        repEmail: cleanFtcText(item.rprsvEmladr),
        changeHistory,
        modifiedDate,
        domains,
      };
    }

    return null;
  } catch (error) {
    console.error("Failed to fetch FTC mail order info:", error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
