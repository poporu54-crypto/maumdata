/**
 * 마음데이타 FORM 공용 문서 레이아웃 합성 엔진 · 10대 카테고리 메타 · 금액/날짜/능력 판별 유틸리티
 * - 서버(SSR/API/전자계약 뷰)와 클라이언트(DocumentEditor) 양쪽에서 안전하게 import 가능 (DB 의존성 없음)
 */

import type { FormField, LayoutCell, LayoutElement, LayoutRow } from "@/app/form/templatesData";

export type FormCategory =
  | "노무"
  | "계약"
  | "부동산"
  | "법률"
  | "재무"
  | "행정"
  | "법인"
  | "정부"
  | "개인"
  | "전문";

export interface CategoryMeta {
  key: FormCategory;
  title: string;
  shortLabel: string;
  desc: string;
  accent: string;
  bgTint: string;
  borderTint: string;
  iconName:
    | "users"
    | "handshake"
    | "building"
    | "scale"
    | "wallet"
    | "folder"
    | "briefcase"
    | "landmark"
    | "user"
    | "cpu";
  subcategories: { name: string; tag: string }[];
}

export const FORM_CATEGORIES_META: CategoryMeta[] = [
  {
    key: "노무",
    title: "인사 · 노무",
    shortLabel: "노무",
    desc: "근로계약서, 사직서, 해촉·재직증명, 급여·휴가 양식",
    accent: "#2563eb",
    bgTint: "linear-gradient(135deg, rgba(37, 99, 235, 0.04) 0%, rgba(37, 99, 235, 0.1) 100%)",
    borderTint: "rgba(37, 99, 235, 0.2)",
    iconName: "users",
    subcategories: [
      { name: "근로계약서", tag: "근로계약서" },
      { name: "사직·퇴직", tag: "사직서" },
      { name: "휴가·근태", tag: "휴가신청서" },
      { name: "재직·해촉증명", tag: "인사" },
    ],
  },
  {
    key: "계약",
    title: "계약 · 영업 · 외주",
    shortLabel: "계약",
    desc: "용역·개발·프리랜서·NDA·물품공급·가맹·MOU 표준 계약서",
    accent: "#ea580c",
    bgTint: "linear-gradient(135deg, rgba(234, 88, 12, 0.04) 0%, rgba(234, 88, 12, 0.1) 100%)",
    borderTint: "rgba(234, 88, 12, 0.2)",
    iconName: "handshake",
    subcategories: [
      { name: "외주·용역·NDA", tag: "계약" },
      { name: "영업·가맹·유통", tag: "영업" },
      { name: "구매·납품·발주", tag: "구매" },
      { name: "거래일반·제휴", tag: "거래일반" },
    ],
  },
  {
    key: "부동산",
    title: "부동산 · 임대차",
    shortLabel: "부동산",
    desc: "전·월세, 상가 권리금, 무상거주확인, 보증금 반환 내용증명",
    accent: "#0d9488",
    bgTint: "linear-gradient(135deg, rgba(13, 148, 136, 0.04) 0%, rgba(13, 148, 136, 0.1) 100%)",
    borderTint: "rgba(13, 148, 136, 0.2)",
    iconName: "building",
    subcategories: [
      { name: "전월세 임대차", tag: "전월세임대차" },
      { name: "상가·사무실·전대", tag: "부동산계약" },
      { name: "거주확인·명도", tag: "부동산계약" },
    ],
  },
  {
    key: "법률",
    title: "법률 · 내용증명 · 민사",
    shortLabel: "법률",
    desc: "차용증, 지불각서, 합의서, 반성문, 탄원서, 고소장, 위임장",
    accent: "#7c3aed",
    bgTint: "linear-gradient(135deg, rgba(124, 58, 237, 0.04) 0%, rgba(124, 58, 237, 0.1) 100%)",
    borderTint: "rgba(124, 58, 237, 0.2)",
    iconName: "scale",
    subcategories: [
      { name: "차용증·각서", tag: "차용증" },
      { name: "내용증명·독촉", tag: "내용증명" },
      { name: "합의·민사·고소", tag: "민사" },
      { name: "위임장·반성문", tag: "반성문·탄원서" },
    ],
  },
  {
    key: "재무",
    title: "견적 · 재무 · 세무",
    shortLabel: "재무",
    desc: "자동합산 견적서, 발주서, 거래명세서, 지출결의서, 급여대장",
    accent: "#059669",
    bgTint: "linear-gradient(135deg, rgba(5, 150, 105, 0.04) 0%, rgba(5, 150, 105, 0.1) 100%)",
    borderTint: "rgba(5, 150, 105, 0.2)",
    iconName: "wallet",
    subcategories: [
      { name: "견적서", tag: "견적서" },
      { name: "발주서", tag: "발주서" },
      { name: "지출결의·정산", tag: "지출결의서" },
      { name: "경리·세무·영수증", tag: "경리" },
    ],
  },
  {
    key: "행정",
    title: "기안 · 총무 · 행정",
    shortLabel: "행정",
    desc: "공문서, 기안서, 품의서, 회의록, 경위서, 인수인계서, 출장보고",
    accent: "#0284c7",
    bgTint: "linear-gradient(135deg, rgba(2, 132, 199, 0.04) 0%, rgba(2, 132, 199, 0.1) 100%)",
    borderTint: "rgba(2, 132, 199, 0.2)",
    iconName: "folder",
    subcategories: [
      { name: "기안·공문", tag: "기안서" },
      { name: "품의·협조전", tag: "품의서" },
      { name: "회의록", tag: "회의록" },
      { name: "경위서·사유서", tag: "경위서" },
    ],
  },
  {
    key: "법인",
    title: "법인 · 주총 · 스타트업",
    shortLabel: "법인",
    desc: "정관, 주총·이사회 의사록, 주주명부, 임원 취임·사임, SAFE 투자",
    accent: "#4f46e5",
    bgTint: "linear-gradient(135deg, rgba(79, 70, 229, 0.04) 0%, rgba(79, 70, 229, 0.1) 100%)",
    borderTint: "rgba(79, 70, 229, 0.2)",
    iconName: "briefcase",
    subcategories: [
      { name: "법인설립·정관·주총", tag: "법인설립·주총" },
      { name: "주주간·스톡옵션", tag: "법인설립·주총" },
      { name: "사용인감·등기", tag: "법인설립·주총" },
    ],
  },
  {
    key: "정부",
    title: "정부 · 공공 민원",
    shortLabel: "정부",
    desc: "주민등록, 가족관계, 사업자등록 정정·폐업, 납세증명, 정보공개",
    accent: "#0369a1",
    bgTint: "linear-gradient(135deg, rgba(3, 105, 161, 0.04) 0%, rgba(3, 105, 161, 0.1) 100%)",
    borderTint: "rgba(3, 105, 161, 0.2)",
    iconName: "landmark",
    subcategories: [
      { name: "주민등록", tag: "주민등록" },
      { name: "가족관계", tag: "가족관계" },
      { name: "사업자등록·폐업", tag: "사업자등록" },
      { name: "납세증명·민원", tag: "납세증명서" },
    ],
  },
  {
    key: "개인",
    title: "이력서 · 학업 · 생활",
    shortLabel: "개인",
    desc: "표준·경력·알바·영문 이력서, 자기소개서, 교외체험학습, 결석계, 추천서",
    accent: "#db2777",
    bgTint: "linear-gradient(135deg, rgba(219, 39, 119, 0.04) 0%, rgba(219, 39, 119, 0.1) 100%)",
    borderTint: "rgba(219, 39, 119, 0.2)",
    iconName: "user",
    subcategories: [
      { name: "이력서·자소서", tag: "이력서" },
      { name: "체험학습·학업", tag: "체험학습·학업" },
      { name: "생활·모임·동의서", tag: "이력서" },
    ],
  },
  {
    key: "전문",
    title: "IT · IP · 무역 · 커머스",
    shortLabel: "전문",
    desc: "SW·AI PoC, 저작권·특허 라이선스, 영문 CI/PL/PO, 크리에이터·MCN",
    accent: "#475569",
    bgTint: "linear-gradient(135deg, rgba(71, 85, 105, 0.04) 0%, rgba(71, 85, 105, 0.1) 100%)",
    borderTint: "rgba(71, 85, 105, 0.2)",
    iconName: "cpu",
    subcategories: [
      { name: "IT·SaaS·AI", tag: "IT·크리에이터" },
      { name: "지식재산·라이선스", tag: "IT·크리에이터" },
      { name: "무역·영문서식", tag: "IT·크리에이터" },
    ],
  },
];

export const FORM_CATEGORY_MAP = new Map<string, CategoryMeta>(
  FORM_CATEGORIES_META.map((c) => [c.key, c])
);

export function getTodayKoreanDate(): string {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, "0");
  const d = String(kst.getUTCDate()).padStart(2, "0");
  return `${y}년 ${m}월 ${d}일`;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, "0");
  const d = String(kst.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseNumericAmount(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw !== "string") return null;
  const cleaned = raw.replace(/[,원₩\s]/g, "");
  if (!cleaned) return null;
  const m = cleaned.match(/-?\d+(?:\.\d+)?/);
  if (!m) return null;
  const num = Number(m[0]);
  return Number.isFinite(num) ? num : null;
}

/**
 * 순수 숫자(및 콤마/공백 혼합) 문자열의 천단위 콤마(,) 위치를 정규화합니다.
 * 예: "4,0,000" -> "40,000", "4000000" -> "4,000,000", "협의" -> "협의"
 */
export function formatNumericWithCommas(raw: string): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  if (!/^-?[\d,\s]+(?:\.\d*)?$/.test(trimmed)) return raw;

  const normalized = trimmed.replace(/[,\s]/g, "");
  const isNeg = normalized.startsWith("-");
  const unsigned = isNeg ? normalized.slice(1) : normalized;
  const dotIdx = unsigned.indexOf(".");
  const rawInt = dotIdx >= 0 ? unsigned.slice(0, dotIdx) : unsigned;
  const decPart = dotIdx >= 0 ? unsigned.slice(dotIdx) : "";
  if (!rawInt && !decPart) return "";

  const cleanInt = rawInt.replace(/^0+(?=\d)/, "") || (rawInt ? "0" : "");
  const withCommas = cleanInt.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${isNeg ? "-" : ""}${withCommas}${decPart}`;
}

/**
 * 금액/수량 셀 입력값("4,0,000", "₩4,0,000", "4,0,000원")의 천단위 콤마를 자동 보정합니다.
 */
export function normalizeEditableCurrencyText(raw: string): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";

  if (/^-?[\d,\s]+(?:\.\d*)?$/.test(trimmed)) {
    return formatNumericWithCommas(trimmed);
  }

  const wonPrefixMatch = trimmed.match(/^₩\s*(-?[\d,\s]+(?:\.\d*)?)$/);
  if (wonPrefixMatch) {
    return `₩${formatNumericWithCommas(wonPrefixMatch[1])}`;
  }

  const wonSuffixMatch = trimmed.match(/^(-?[\d,\s]+(?:\.\d*)?)\s*원$/);
  if (wonSuffixMatch) {
    return `${formatNumericWithCommas(wonSuffixMatch[1])}원`;
  }

  return raw;
}

const KO_DIGITS = ["", "일", "이", "삼", "사", "오", "육", "칠", "팔", "구"];
const KO_SMALL_UNITS = ["", "십", "백", "천"];
const KO_LARGE_UNITS = ["", "만", "억", "조", "경"];

export function numberToKoreanHangul(value: number): string {
  if (!Number.isFinite(value) || value < 0) return "";
  const intVal = Math.floor(value);
  if (intVal === 0) return "영";

  const str = String(intVal);
  const chunks: string[] = [];
  for (let i = str.length; i > 0; i -= 4) {
    chunks.unshift(str.slice(Math.max(0, i - 4), i));
  }

  const parts: string[] = [];
  const totalChunks = chunks.length;
  for (let cIdx = 0; cIdx < totalChunks; cIdx++) {
    const chunk = chunks[cIdx];
    const unitIdx = totalChunks - 1 - cIdx;
    const chunkNum = Number(chunk);
    if (chunkNum === 0) continue;

    let chunkStr = "";
    const len = chunk.length;
    for (let dIdx = 0; dIdx < len; dIdx++) {
      const digit = Number(chunk[dIdx]);
      if (digit === 0) continue;
      const smallUnit = KO_SMALL_UNITS[len - 1 - dIdx];
      chunkStr += `${KO_DIGITS[digit]}${smallUnit}`;
    }
    parts.push(`${chunkStr}${KO_LARGE_UNITS[unitIdx] || ""}`);
  }

  return parts.join("");
}

export function numberToKoreanCurrency(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "";
  const intVal = Math.round(value);
  return `일금 ${numberToKoreanHangul(intVal)}원정 (₩${intVal.toLocaleString("ko-KR")})`;
}

export function computeLineItemsSummary(
  items: unknown,
  taxMode: "separate" | "included" | "exempt" = "separate"
): {
  supplyTotal: number;
  vatTotal: number;
  grandTotal: number;
  grandTotalFormatted: string;
  grandTotalKorean: string;
  supplyFormatted: string;
  vatFormatted: string;
} {
  const list = Array.isArray(items) ? items : [];
  let rawSum = 0;
  for (const row of list) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    const qty = parseNumericAmount(r.qty);
    const unit = parseNumericAmount(r.unitPrice);
    const rowAmt = parseNumericAmount(r.amount);
    if (qty !== null && unit !== null && qty >= 0 && unit >= 0) {
      rawSum += Math.round(qty * unit);
    } else if (rowAmt !== null && rowAmt >= 0) {
      rawSum += Math.round(rowAmt);
    }
  }

  let supplyTotal = rawSum;
  let vatTotal = 0;
  let grandTotal = rawSum;

  if (taxMode === "separate") {
    supplyTotal = rawSum;
    vatTotal = Math.round(rawSum * 0.1);
    grandTotal = supplyTotal + vatTotal;
  } else if (taxMode === "included") {
    grandTotal = rawSum;
    supplyTotal = Math.round(rawSum / 1.1);
    vatTotal = grandTotal - supplyTotal;
  } else {
    supplyTotal = rawSum;
    vatTotal = 0;
    grandTotal = rawSum;
  }

  return {
    supplyTotal,
    vatTotal,
    grandTotal,
    supplyFormatted: `₩${supplyTotal.toLocaleString("ko-KR")}`,
    vatFormatted: `₩${vatTotal.toLocaleString("ko-KR")}`,
    grandTotalFormatted: `₩${grandTotal.toLocaleString("ko-KR")}`,
    grandTotalKorean: grandTotal > 0 ? numberToKoreanCurrency(grandTotal) : "",
  };
}

/**
 * [라벨명] 스타일 플레이스홀더를 {fieldKey}로 치환하거나 데이터 맵으로 보간합니다.
 */
export function buildLabelToKeyMap(fields: FormField[] | undefined | null): Record<string, string> {
  const map: Record<string, string> = {};
  if (!Array.isArray(fields)) return map;
  for (const f of fields) {
    if (!f?.key || !f?.label) continue;
    const rawLabel = f.label.trim();
    map[rawLabel] = f.key;
    const shortLabel = rawLabel.replace(/\s*\([^)]*\)\s*/g, "").trim();
    if (shortLabel && !map[shortLabel]) {
      map[shortLabel] = f.key;
    }
  }
  return map;
}

export function replaceBracketPlaceholders(
  rawText: string,
  fields: FormField[] | undefined | null
): string {
  if (!rawText) return "";
  const labelMap = buildLabelToKeyMap(fields);
  return rawText.replace(/\[([^\[\]\n]{1,40})\]/g, (full, inner) => {
    const trimmed = String(inner).trim();
    const matchedKey = labelMap[trimmed];
    return matchedKey ? `{${matchedKey}}` : full;
  });
}

function detectDocumentNature(tpl: any): {
  isContractLike: boolean;
  isStatementOrQuote: boolean;
  isPersonalOrEducation: boolean;
  partyALabel: string;
  partyBLabel: string;
  applicantLabel: string;
} {
  const id = String(tpl?.id || "").toLowerCase();
  const title = String(tpl?.title || "");
  const cat = String(tpl?.category || "");
  const docType = String(tpl?.docType || "");
  const fieldKeys = new Set<string>(
    Array.isArray(tpl?.fields) ? tpl.fields.map((f: any) => String(f?.key || "")) : []
  );

  const isStatementOrQuote =
    docType === "quote" ||
    /estimate|order|transaction_statement|invoice|billing/.test(id) ||
    /견적서|발주서|거래명세서|청구서|인보이스|영수증/.test(title);

  const isContractLike =
    docType === "contract" ||
    /계약서|합의서|협약서|약정서|차용증|동업|양해각서|MOU|NDA|임대차|양도양수|전대차|가맹/.test(title) ||
    fieldKeys.has("partyA") ||
    fieldKeys.has("partyB") ||
    fieldKeys.has("lessor") ||
    fieldKeys.has("lessee") ||
    fieldKeys.has("creditor") ||
    fieldKeys.has("debtor") ||
    fieldKeys.has("franchisor") ||
    fieldKeys.has("employerName");

  const isPersonalOrEducation =
    cat === "개인" ||
    /이력서|자기소개서|반성문|체험학습|결석계|휴학|복학|추천서|봉사활동|과외|입양/.test(title);

  let partyALabel = "당사자(갑)";
  let partyBLabel = "당사자(을)";
  if (/임대차|전세|월세|상가|권리금|전대/.test(title) || fieldKeys.has("lessor") || fieldKeys.has("lessorName")) {
    partyALabel = "임대인(갑)";
    partyBLabel = "임차인(을)";
  } else if (/차용|소비대차|채권|채무/.test(title) || fieldKeys.has("creditor") || fieldKeys.has("creditorName")) {
    partyALabel = "채권자(갑)";
    partyBLabel = "채무자(을)";
  } else if (/근로|연봉|위촉|인턴|일용/.test(title)) {
    partyALabel = "사업주(갑)";
    partyBLabel = "근로자(을)";
  } else if (/위탁|용역|개발|디자인|외주|프리랜서/.test(title)) {
    partyALabel = "위탁인(갑)";
    partyBLabel = "수탁인(을)";
  } else if (/물품|납품|매매|공급/.test(title)) {
    partyALabel = "매도인·공급자(갑)";
    partyBLabel = "매수인·발주자(을)";
  }

  let applicantLabel = "작 성 인";
  if (/진정서/.test(title)) applicantLabel = "진 정 인";
  else if (/고소장/.test(title)) applicantLabel = "고 소 인";
  else if (/탄원서/.test(title)) applicantLabel = "탄 원 인";
  else if (/반성문/.test(title)) applicantLabel = "제 출 인";
  else if (/위임장/.test(title)) applicantLabel = "위 임 인";
  else if (/내용증명|독촉|통지|통보/.test(title)) applicantLabel = "발 신 인";
  else if (/신고서|신청서|청구서|이의신청/.test(title)) applicantLabel = "신 청 인";
  else if (/서약서|동의서|각서/.test(title)) applicantLabel = "서 약 자";
  else if (/확인서|증명서/.test(title)) applicantLabel = "발 급 자";

  return {
    isContractLike,
    isStatementOrQuote,
    isPersonalOrEducation,
    partyALabel,
    partyBLabel,
    applicantLabel,
  };
}

function findBestFieldKey(fields: FormField[], patterns: RegExp[]): string | null {
  for (const p of patterns) {
    const found = fields.find((f) => p.test(f.key) || p.test(f.label));
    if (found) return found.key;
  }
  return null;
}

/**
 * DB/로컬 구분 없이 모든 템플릿에 대해 편집 가능한 fields + initialValues를 일관되게 보강합니다.
 */
export function normalizeDynamicTemplate<T extends Record<string, any>>(tpl: T): T {
  if (!tpl) return tpl;

  const rawFields: FormField[] = Array.isArray(tpl.fields) ? [...tpl.fields] : [];
  const rawInit: Record<string, any> = {
    ...(tpl.initialValues && typeof tpl.initialValues === "object" ? tpl.initialValues : {}),
  };

  const existingKeys = new Set(rawFields.map((f) => f?.key).filter(Boolean));
  const hasBodyInInit =
    typeof rawInit.body === "string" && rawInit.body.trim().length > 0;
  const hasContentInInit =
    typeof rawInit.content === "string" && rawInit.content.trim().length > 0;

  // 1) body/content가 initialValues에만 있고 fields에 없는 140+종 DB 서식에 편집 textarea 자동 추가
  if (hasBodyInInit && !existingKeys.has("body")) {
    rawInit.body = replaceBracketPlaceholders(rawInit.body, rawFields);
    rawFields.push({
      key: "body",
      label: "문서 본문 및 조항",
      type: "textarea",
      placeholder: "본문 조항과 특약 사항을 자유롭게 편집하세요.",
    });
    existingKeys.add("body");
  } else if (hasBodyInInit) {
    rawInit.body = replaceBracketPlaceholders(rawInit.body, rawFields);
  }

  if (hasContentInInit && !existingKeys.has("content") && !hasBodyInInit) {
    rawInit.content = replaceBracketPlaceholders(rawInit.content, rawFields);
    rawFields.push({
      key: "content",
      label: "문서 상세 내용",
      type: "textarea",
      placeholder: "세부 내용과 조항을 자유롭게 수정하세요.",
    });
    existingKeys.add("content");
  } else if (hasContentInInit) {
    rawInit.content = replaceBracketPlaceholders(rawInit.content, rawFields);
  }

  // 2) 문서 내 기본 날짜 키가 전혀 없다면 작성 일자 자동 부여
  const hasAnyDateField = rawFields.some(
    (f) => f?.key && /(^date$|Date$|date$|일자|작성일|계약일|신청일|체결일)/.test(f.key + f.label)
  );
  if (!hasAnyDateField) {
    rawFields.push({
      key: "date",
      label: "작성 일자",
      type: "text",
      placeholder: "예: 2026년 12월 17일",
    });
    if (!rawInit.date) rawInit.date = "";
  }

  // 3) title이 initialValues에 없으면 기본 제목 주입
  if (!rawInit.title && tpl.title) {
    rawInit.title = tpl.title;
  }

  return {
    ...tpl,
    fields: rawFields,
    initialValues: rawInit,
  };
}

/**
 * 템플릿에 명시적 layout이 없을 때 fields + initialValues로부터
 * 정통 한국 실무 A4 문서 구조(제목 + 2열 메타표 + 본문 조항 + 서명/직인란)를 자동 합성합니다.
 */
export function resolveTemplateLayout(rawTpl: any): LayoutElement[] {
  if (!rawTpl) return [];
  const tpl = normalizeDynamicTemplate(rawTpl);

  if (Array.isArray(tpl.layout) && tpl.layout.length > 0) {
    return tpl.layout;
  }

  const fields: FormField[] = Array.isArray(tpl.fields) ? tpl.fields : [];
  const init: Record<string, any> = tpl.initialValues || {};
  const nature = detectDocumentNature(tpl);
  const elements: LayoutElement[] = [];

  // 1. 문서 대제목
  const docTitleRaw = String(init.title || tpl.title || "문 서 양 식").trim();
  const displayTitle =
    docTitleRaw.length <= 6 && !docTitleRaw.includes(" ")
      ? docTitleRaw.split("").join("  ")
      : docTitleRaw;

  elements.push({
    type: "title",
    value: fields.some((f) => f.key === "title") ? "{title}" : displayTitle,
  });
  elements.push({ type: "spacer" });

  // 2. 핵심 스칼라 필드 메타 테이블 (body/content/title 및 별도 장문 textarea 제외)
  const longTextFields: FormField[] = [];
  const listFields: FormField[] = [];
  const tableScalarFields: FormField[] = [];

  for (const f of fields) {
    if (!f?.key) continue;
    if (f.key === "title") continue;
    if (f.type === "list") {
      listFields.push(f);
      continue;
    }
    if (f.type === "textarea") {
      longTextFields.push(f);
      continue;
    }
    tableScalarFields.push(f);
  }

  // 2열/4열 격자로 깔끔하게 배치 (긴 값 또는 홀수 마지막 칸은 full-row)
  if (tableScalarFields.length > 0) {
    const rows: LayoutRow[] = [];
    for (let i = 0; i < tableScalarFields.length; ) {
      const f1 = tableScalarFields[i];
      const v1 = String(init[f1.key] || "");
      const isLong1 = v1.length > 26 || /주소|소재지|목적|사유|내용|조건|청구|항목/.test(f1.label);

      if (isLong1 || i + 1 >= tableScalarFields.length) {
        rows.push({
          cells: [
            { label: f1.label, colSpan: 3, bold: true, align: "center", bg: "#f9fafb" },
            { label: `{${f1.key}}`, colSpan: 9, key: f1.key },
          ],
        });
        i += 1;
      } else {
        const f2 = tableScalarFields[i + 1];
        const v2 = String(init[f2.key] || "");
        const isLong2 = v2.length > 26 || /주소|소재지|목적|사유|내용|조건/.test(f2.label);
        if (isLong2) {
          rows.push({
            cells: [
              { label: f1.label, colSpan: 3, bold: true, align: "center", bg: "#f9fafb" },
              { label: `{${f1.key}}`, colSpan: 9, key: f1.key },
            ],
          });
          i += 1;
        } else {
          rows.push({
            cells: [
              { label: f1.label, colSpan: 2, bold: true, align: "center", bg: "#f9fafb" },
              { label: `{${f1.key}}`, colSpan: 4, key: f1.key },
              { label: f2.label, colSpan: 2, bold: true, align: "center", bg: "#f9fafb" },
              { label: `{${f2.key}}`, colSpan: 4, key: f2.key },
            ],
          });
          i += 2;
        }
      }
    }
    elements.push({ type: "table", rows });
  }

  // 3. 리스트형(표 행 반복) 필드 렌더
  for (const lf of listFields) {
    if (!Array.isArray(lf.listFields) || lf.listFields.length === 0) continue;
    elements.push({ type: "subtitle", value: lf.label });
    const headerCells: LayoutCell[] = lf.listFields.map((sf) => ({
      label: sf.label,
      width: sf.width,
      bold: true,
      align: "center",
      bg: "#f9fafb",
    }));
    const bodyCells: LayoutCell[] = lf.listFields.map((sf) => ({
      label: `{${sf.key}}`,
      width: sf.width,
      key: sf.key,
      align: /amt|price|qty|amount|fee|pay|date/i.test(sf.key) ? "center" : "left",
    }));
    elements.push({
      type: "table",
      rows: [
        { cells: headerCells },
        { repeatKey: lf.key, cells: bodyCells },
      ],
    });
  }

  // 4. 장문 본문 / 조항 블록
  if (longTextFields.length > 0) {
    for (const tf of longTextFields) {
      const isPrimaryBody = tf.key === "body" || tf.key === "content";
      elements.push({
        type: "subtitle",
        value: isPrimaryBody ? "상세 조항 및 본문 내용" : tf.label,
      });
      elements.push({
        type: "table",
        rows: [
          {
            cells: [
              {
                label: `{${tf.key}}`,
                colSpan: 12,
                key: tf.key,
                style: {
                  minHeight: longTextFields.length === 1 ? "260px" : "130px",
                  verticalAlign: "top",
                  whiteSpace: "pre-wrap",
                  lineHeight: 1.75,
                  wordBreak: "keep-all",
                },
              },
            ],
          },
        ],
      });
    }
  } else {
    // 본문 textarea가 전혀 없는 소수 서식도 깔끔한 공식 확인 문구 삽입
    elements.push({ type: "spacer" });
    elements.push({
      type: "paragraph",
      value: "위 기재 사항이 사실과 다름없음을 확인하며 본 문서를 작성·제출합니다.",
      style: { textAlign: "center", margin: "12px 0", lineHeight: 1.7 },
    });
  }

  // 5. 날짜 + 당사자 서명/날인 블록 (문서 본문 자체에 이미 날짜/인 표기가 중복되지 않도록 일관된 하단 블록 구성)
  const dateFieldKey =
    findBestFieldKey(fields, [/^date$/, /Date$/, /계약일|작성일|발급일|신청일|제출일/]) || "date";
  const partyAKey = findBestFieldKey(fields, [
    /^(partyA|orgA|companyName|company|employerName|lessor|lessorName|creditor|creditorName|clientName|client|franchisor|licensorName|seller|sellerName|issuerName|providerName|sender)$/,
    /갑|임대인|사업주|채권자|회사명|상호|공급자|가맹본부|매도인/,
  ]);
  const partyBKey = findBestFieldKey(fields, [
    /^(partyB|orgB|employeeName|workerName|worker|lessee|lesseeName|debtor|debtorName|contractorName|contractor|franchisee|licenseeName|buyer|buyerName|investorName|receiver|recipient)$/,
    /을|임차인|근로자|채무자|수급인|수탁인|가맹점|매수인|투자자/,
  ]);
  const singleApplicantKey =
    findBestFieldKey(fields, [
      /^(name|applicant|writer|reporter|petitioner|complainant|claimant|delegator|pledger|personName|employeeName|optioneeName|researcherName|resolver)$/,
      /신청인|작성자|위임인|성명|진정인|고소인|탄원인|제출인|서약자|보고자/,
    ]) || partyAKey;
  const recipientOrgKey = findBestFieldKey(fields, [
    /^(company|authority|courtName|dispositionAgency|agency)$/,
    /수신처|제출처|수신기관|관할/,
  ]);

  elements.push({ type: "spacer" });
  elements.push({
    type: "paragraph",
    value: `{${dateFieldKey}}`,
    style: { fontSize: "10.5pt", fontWeight: "bold", textAlign: "center", margin: "10px 0 8px 0" },
  });

  if (nature.isContractLike && partyAKey && partyBKey && partyAKey !== partyBKey) {
    elements.push({
      type: "paragraph",
      value: "위 계약(합의) 내용의 성립을 증명하기 위하여 본 문서를 작성하고 당사자가 기명·날인하여 각 1부씩 보관한다.",
      style: { fontSize: "9.2pt", textAlign: "center", margin: "0 0 10px 0" },
    });
    elements.push({
      type: "table",
      style: { border: "none" },
      rows: [
        {
          cells: [
            {
              label: `${nature.partyALabel} : {${partyAKey}}  (서명 또는 인)`,
              colSpan: 6,
              align: "center",
              bold: true,
              style: { border: "none", paddingTop: "10px" },
            },
            {
              label: `${nature.partyBLabel} : {${partyBKey}}  (서명 또는 인)`,
              colSpan: 6,
              align: "center",
              bold: true,
              style: { border: "none", paddingTop: "10px" },
            },
          ],
        },
      ],
    });
  } else {
    const signerExpr = singleApplicantKey ? `{${singleApplicantKey}}` : "";
    elements.push({
      type: "sign-block",
      value: signerExpr
        ? `${nature.applicantLabel} : ${signerExpr} (서명 또는 인)`
        : `${nature.applicantLabel} : _______________ (서명 또는 인)`,
    });
    if (recipientOrgKey && recipientOrgKey !== partyAKey) {
      elements.push({
        type: "paragraph",
        value: `{${recipientOrgKey}}`,
        style: { fontSize: "12pt", fontWeight: "bold", textAlign: "center", marginTop: "8px" },
      });
    }
  }

  return elements;
}

export interface TemplateCapabilities {
  supportsApproval: boolean;
  supportsESign: boolean;
  supportsPhoto: boolean;
  supportsLineItemsCalc: boolean;
  supportsBizAutofill: boolean;
  defaultShowBizAutofill: boolean;
  defaultShowLetterhead: boolean;
}

export function getTemplateCapabilities(tpl: any): TemplateCapabilities {
  const id = String(tpl?.id || "").toLowerCase();
  const title = String(tpl?.title || "");
  const cat = String(tpl?.category || "");
  const docType = String(tpl?.docType || "");
  const fields: FormField[] = Array.isArray(tpl?.fields) ? tpl.fields : [];

  const isResume =
    id === "resume" ||
    id.startsWith("life_resume") ||
    /이력서|resume/i.test(title);

  const supportsPhoto = isResume;

  const isInternalCorpAdmin =
    ["resignation", "leave", "report", "proposal", "approval", "payment"].includes(id) ||
    cat === "행정" ||
    cat === "재무" ||
    (cat === "노무" && /신청서|경위서|시말서|사직서|보고서|평가표|결의서|출장|근태|인수인계/.test(title));

  const supportsApproval =
    Boolean(tpl?.initialValues && Object.prototype.hasOwnProperty.call(tpl.initialValues, "useApproval")) ||
    (isInternalCorpAdmin && !/이력서|근로계약서|연봉계약서|명세서|영수증|해촉증명/.test(title));

  const supportsESign =
    docType === "contract" ||
    /계약서|합의서|협약서|약정서|차용증|각서|위임장|동의서|서약서|견적서|발주서|인수인계/.test(title) ||
    cat === "계약" ||
    cat === "부동산" ||
    (cat === "법률" && !/반성문|고소장|진정서|탄원서/.test(title));

  const hasLineItems = fields.some(
    (f) =>
      f?.type === "list" &&
      Array.isArray(f.listFields) &&
      f.listFields.some((sf) => sf.key === "unitPrice" || sf.key === "qty" || sf.key === "amount")
  );
  const supportsLineItemsCalc =
    hasLineItems || ["estimate", "order", "generic_gov_transaction_statement"].includes(id);

  const isPurePersonal =
    cat === "개인" ||
    /resignation|leave|power_of_attorney|generic_gov_rent_report/.test(id) ||
    /반성문|탄원서|체험학습|결석계|이력서|자기소개서|가족관계|주민등록|유언장/.test(title);

  const isB2BForm =
    cat === "계약" ||
    cat === "법인" ||
    cat === "전문" ||
    ["estimate", "order", "payment", "contract", "generic_gov_transaction_statement"].includes(id) ||
    /회사|상호|사업자|공급자|거래처|법인|임대인|위탁/.test(fields.map((f) => f.label).join(" "));

  return {
    supportsApproval,
    supportsESign,
    supportsPhoto,
    supportsLineItemsCalc,
    supportsBizAutofill: !isPurePersonal || isB2BForm,
    defaultShowBizAutofill: !isPurePersonal && isB2BForm,
    defaultShowLetterhead: cat === "행정" || cat === "재무" || cat === "계약" || cat === "법인",
  };
}

export interface FieldSectionGroup {
  id: string;
  title: string;
  fields: FormField[];
}

export function groupFormFields(fields: FormField[]): FieldSectionGroup[] {
  if (!Array.isArray(fields) || fields.length <= 7) {
    return [{ id: "all", title: "서식 항목 입력", fields: fields || [] }];
  }

  const partyFields: FormField[] = [];
  const conditionFields: FormField[] = [];
  const bodyFields: FormField[] = [];
  const etcFields: FormField[] = [];

  for (const f of fields) {
    if (!f?.key) continue;
    const combo = `${f.key} ${f.label}`;
    if (f.type === "list" || f.type === "textarea") {
      bodyFields.push(f);
    } else if (/^date$|작성일|발급일|제출일|체결일|기타/.test(combo)) {
      etcFields.push(f);
    } else if (
      /(employer|employee|party|creditor|debtor|lessor|lessee|supplier|buyer|company|name|ceo|owner|addr|phone|email|dept|rank|birth|regNo|성명|상호|주소|연락처|부서|직위|주민|사업자|대표)/.test(
        combo
      )
    ) {
      partyFields.push(f);
    } else {
      conditionFields.push(f);
    }
  }

  const groups: FieldSectionGroup[] = [];
  if (partyFields.length > 0) {
    groups.push({ id: "parties", title: "1. 당사자 · 기본 인적/사업자 정보", fields: partyFields });
  }
  if (conditionFields.length > 0) {
    groups.push({ id: "terms", title: `${groups.length + 1}. 기간 · 금액 · 핵심 조건`, fields: conditionFields });
  }
  if (bodyFields.length > 0) {
    groups.push({ id: "details", title: `${groups.length + 1}. 상세 내역 · 본문 조항`, fields: bodyFields });
  }
  if (etcFields.length > 0) {
    groups.push({ id: "date", title: `${groups.length + 1}. 작성 일자 · 확인`, fields: etcFields });
  }

  return groups.length > 0 ? groups : [{ id: "all", title: "서식 항목 입력", fields }];
}
