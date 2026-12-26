/**
 * 마음데이타 ↔ 자사 패밀리 서비스(쿠스피·마음픽·마음계산기·스테이차트) 문맥형 시너지 유틸리티
 * - DB 의존성 없는 순수 결정론적 매칭 로직 (서버/클라이언트 공용)
 */

export interface BusinessBrandSynergy {
  brandQuery: string;
  couspiSearchUrl: string;
  couspiBrandsUrl: string;
  couspiLowestUrl: string;
  isFoodOrFnbSupply: boolean;
  maumpickDealsUrl: string;
  maumpickQuickOrderUrl: string;
}

export interface EditorCalcLink {
  label: string;
  href: string;
}

export interface FormEditorCalcHint {
  mode: "inline-calc" | "panel-bar";
  caption: string;
  primary: EditorCalcLink;
  secondary?: EditorCalcLink;
}

export interface CompactStayChartChip {
  url: string;
  shortLabel: string;
  title: string;
}

const EXCLUDED_NON_CONSUMER_SECTOR_RE =
  /(건설|토목|부동산|금융|보험|증권|은행|자산운용|투자자문|법무|세무|회계|노무|병원|의원|치과|한의원|약국|지주|홀딩스|인력|파견|청소|경비|운수|물류창고|폐기물)/;

const CONSUMER_BRAND_SECTOR_RE =
  /(화장품|뷰티|식료품|식품|음료|제과|제빵|커피|차류|가전|전자제품|통신\s*및\s*방송\s*장비|통신기기|컴퓨터|주변기기|생활용품|가정용|가구|침구|의류|패션|신발|가방|유아|완구|반려동물|사료|건강기능|영양제|소매|전자\s*상거래|통신\s*판매|종합소매|백화점|마트|편의점|스포츠용품|캠핑|문구|사무용품)/;

const MAJOR_CONSUMER_BRAND_NAME_RE =
  /(삼성전자|LG전자|애플코리아|다이슨|샤오미|소니코리아|필립스|쿠쿠|코웨이|위닉스|오뚜기|농심|CJ제일제당|동서식품|아모레퍼시픽|올리브영|무신사|컬리|쿠팡)/i;

const FOOD_OR_FNB_RE =
  /(식품|식료품|음료|소스|장류|조미료|면류|식자재|축산|수산|농산|유가공|제과|제빵|커피|차류|주방|외식|프랜차이즈)/;

function cleanBrandKeyword(rawName: string): string {
  const normalized = String(rawName || "")
    .replace(/\([^)]*(?:Co\.|Ltd|Inc|Corp|LLC|GmbH|주식회사|유한회사)[^)]*\)/gi, " ")
    .replace(/\([^)]*[A-Za-z]{4,}[^)]*\)/g, " ")
    .replace(/(?:주식회사|유한회사|합자회사|합명회사|영농조합법인|농업회사법인|사단법인|재단법인)/g, " ")
    .replace(/(?:\(주\)|㈜|\(유\)|\(합\)|\(재\)|\(사\))/g, " ")
    .replace(/\b(?:Co\.?,?\s*Ltd\.?|Inc\.?|Corp\.?|LLC)\b/gi, " ")
    .replace(/[^\p{L}\p{N}\s.&-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!normalized) return "";
  const tokens = normalized.split(" ");
  const deduped = tokens.filter(
    (t, i) => i === 0 || t.toLowerCase() !== tokens[i - 1].toLowerCase()
  );
  return deduped.join(" ").trim();
}

function extractPrimaryBrandKeyword(
  brandName?: string | null,
  companyName?: string | null
): string {
  const rawBrand = String(brandName || "").trim();
  if (rawBrand) {
    for (const seg of rawBrand.split(/[,/|;]/)) {
      const cleaned = cleanBrandKeyword(seg);
      if (cleaned.length >= 2) {
        return cleaned;
      }
    }
  }
  return cleanBrandKeyword(companyName || "");
}

/**
 * 계속사업자이면서 일반 소비재·유통·뷰티·가전·식품 브랜드인 기업에 한해
 * 쿠스피 최저가/가격추이(및 식음료 업종 시 마음픽) 문맥 시너지를 반환합니다.
 */
export function resolveBusinessBrandSynergy(params: {
  companyName?: string | null;
  brandName?: string | null;
  sector?: string | null;
  isActive?: boolean;
}): BusinessBrandSynergy | null {
  if (!params.isActive) return null;

  const sectorText = String(params.sector || "").trim();
  const companyText = String(params.companyName || "").trim();
  const combined = `${sectorText} ${companyText}`.trim();
  if (!combined) return null;

  if (EXCLUDED_NON_CONSUMER_SECTOR_RE.test(sectorText)) {
    return null;
  }

  if (
    !CONSUMER_BRAND_SECTOR_RE.test(combined) &&
    !MAJOR_CONSUMER_BRAND_NAME_RE.test(combined)
  ) {
    return null;
  }

  const brandQuery = extractPrimaryBrandKeyword(params.brandName, companyText);
  if (brandQuery.length < 2) return null;

  const isFoodOrFnbSupply = FOOD_OR_FNB_RE.test(combined);

  return {
    brandQuery,
    couspiSearchUrl: `https://www.couspi.com/search?q=${encodeURIComponent(brandQuery)}`,
    couspiBrandsUrl: "https://www.couspi.com/brands",
    couspiLowestUrl: "https://www.couspi.com/curation/today-lowest",
    isFoodOrFnbSupply,
    maumpickDealsUrl: "https://www.maumpick.com/deals",
    maumpickQuickOrderUrl: "https://www.maumpick.com/quick-order",
  };
}

/**
 * 서식 에디터 좌측 입력 패널·합계 요약바에 노출할 마음계산기 문맥 딥링크를 반환합니다.
 */
export function resolveFormEditorCalcHint(tpl: {
  id?: string | null;
  title?: string | null;
  category?: string | null;
}): FormEditorCalcHint | null {
  const id = String(tpl?.id || "").toLowerCase().trim();
  const title = String(tpl?.title || "").trim();
  const category = String(tpl?.category || "").trim();

  if (
    id === "estimate" ||
    id === "order" ||
    id === "generic_gov_transaction_statement" ||
    id === "fin_invoice_billing" ||
    /견적서|발주서|거래명세서|청구서/.test(title)
  ) {
    return {
      mode: "inline-calc",
      caption: "세금·마진 검증",
      primary: { label: "부가세 역산 ↗", href: "https://www.maumcalc.com/calculators/vat" },
      secondary: { label: "마진율 ↗", href: "https://www.maumcalc.com/calculators/margin" },
    };
  }

  if (
    id.startsWith("contract") ||
    id === "generic_gov_salary_contract" ||
    id === "resignation" ||
    id.startsWith("hr_intern") ||
    id.startsWith("hr_executive") ||
    id.startsWith("hr_daily_worker") ||
    id === "hr_retirement_cert" ||
    id === "hr_severance_pay_installment" ||
    /근로계약서|연봉계약서|사직서|퇴직/.test(title)
  ) {
    return {
      mode: "panel-bar",
      caption: "노무·급여 검증",
      primary: {
        label: "4대보험 월 실수령액 계산 (마음계산기)",
        href: "https://www.maumcalc.com/calculators/net-salary",
      },
      secondary: {
        label: "퇴직금 계산",
        href: "https://www.maumcalc.com/calculators/severance-pay",
      },
    };
  }

  if (
    id === "iou" ||
    id.startsWith("generic_gov_loan") ||
    id === "law_interest_free_iou" ||
    id === "law_payment_memorandum" ||
    id === "law_debt_repayment_schedule" ||
    id === "law_notice_loan_return" ||
    /차용증|금전소비대차|변제|대여금/.test(title)
  ) {
    return {
      mode: "panel-bar",
      caption: "법정이율 검증",
      primary: {
        label: "법정이자(최고 연 20%)·지연이자 계산 (마음계산기)",
        href: "https://www.maumcalc.com/calculators/overdue-rent-interest",
      },
      secondary: {
        label: "인지세 계산",
        href: "https://www.maumcalc.com/calculators/stamp-tax",
      },
    };
  }

  if (
    category === "부동산" ||
    id.startsWith("realty_") ||
    id.startsWith("generic_gov_real_estate") ||
    id.startsWith("generic_gov_rent") ||
    id === "generic_gov_premium_rent"
  ) {
    return {
      mode: "panel-bar",
      caption: "임대·매매 검증",
      primary: {
        label: "전월세 전환율 계산 (마음계산기)",
        href: "https://www.maumcalc.com/calculators/rent-conversion",
      },
      secondary: {
        label: "부동산 중개보수 계산",
        href: "https://www.maumcalc.com/calculators/real-estate-brokerage",
      },
    };
  }

  return null;
}

/**
 * 사업장 소재지 주소에 맞는 스테이차트 출장 숙소 시세 칩 정보를 반환합니다.
 */
export function resolveCompactStayChartChip(address: string): CompactStayChartChip {
  const adr = String(address || "");
  if (adr.includes("서울")) {
    return {
      url: "https://www.staychart.com/ko/destinations/seoul",
      shortLabel: "서울 인근 출장 숙소 시세 (스테이차트)",
      title: "서울 주요 비즈니스 권역 호텔·숙소 90일 가격 변동 확인",
    };
  }
  if (adr.includes("부산")) {
    return {
      url: "https://www.staychart.com/ko/destinations/busan",
      shortLabel: "부산 인근 출장 숙소 시세 (스테이차트)",
      title: "부산·해운대 출장 숙소 90일 최저가 차트 비교",
    };
  }
  if (adr.includes("제주")) {
    return {
      url: "https://www.staychart.com/ko/destinations/jeju",
      shortLabel: "제주 인근 출장 숙소 시세 (스테이차트)",
      title: "제주 출장·워크샵 숙소 90일 가격 변동 확인",
    };
  }
  if (adr.includes("강릉")) {
    return {
      url: "https://www.staychart.com/ko/destinations/gangneung",
      shortLabel: "강릉 인근 출장 숙소 시세 (스테이차트)",
      title: "강릉 출장 숙소 90일 최저가 차트 비교",
    };
  }
  if (adr.includes("경주")) {
    return {
      url: "https://www.staychart.com/ko/destinations/gyeongju",
      shortLabel: "경주 인근 출장 숙소 시세 (스테이차트)",
      title: "경주 출장 숙소 90일 최저가 차트 비교",
    };
  }
  if (adr.includes("여수")) {
    return {
      url: "https://www.staychart.com/ko/destinations/yeosu",
      shortLabel: "여수 인근 출장 숙소 시세 (스테이차트)",
      title: "여수·산단 출장 숙소 90일 최저가 차트 비교",
    };
  }
  if (adr.includes("전주")) {
    return {
      url: "https://www.staychart.com/ko/destinations/jeonju",
      shortLabel: "전주 인근 출장 숙소 시세 (스테이차트)",
      title: "전주 출장 숙소 90일 최저가 차트 비교",
    };
  }
  return {
    url: "https://www.staychart.com/ko/deals/korea-picks",
    shortLabel: "인근 출장 숙소 시세 비교 (스테이차트)",
    title: "국내 주요 출장지 숙소 90일 가격 변동 차트 확인",
  };
}

export interface EveryConvToolTip {
  emoji: string;
  label: string;
  desc: string;
  href: string;
}

export const EVERYCONV_HWP_VIEWER: EveryConvToolTip = {
  emoji: "📄",
  label: "받은 HWP 서식 한컴 없이 열기",
  desc: "한글 프로그램 설치 없이 브라우저에서 HWP 문서 즉시 열람·텍스트 복사",
  href: "https://www.everyconv.com/ko/tool/hwp-viewer",
};

export const EVERYCONV_HWP_TO_PDF: EveryConvToolTip = {
  emoji: "🔁",
  label: "HWP 서식 → PDF 무료 변환",
  desc: "거래처·관공서에서 받은 HWP 양식을 제출용 PDF로 서버 전송 없이 변환",
  href: "https://www.everyconv.com/ko/tool/hwp-to-pdf",
};

export const EVERYCONV_PROTECT_PDF: EveryConvToolTip = {
  emoji: "🔒",
  label: "계약서 PDF 비밀번호 잠금",
  desc: "인쇄·저장한 계약서 PDF에 열람 암호를 걸어 안전하게 전달",
  href: "https://www.everyconv.com/ko/tool/protect-pdf",
};

export const EVERYCONV_UNLOCK_PDF: EveryConvToolTip = {
  emoji: "🔓",
  label: "PDF 비밀번호 잠금 해제",
  desc: "보안 암호가 걸린 계약서·증빙 PDF의 비밀번호를 로컬에서 즉시 해제",
  href: "https://www.everyconv.com/ko/tool/unlock-pdf",
};

export const EVERYCONV_STAMP_20KB: EveryConvToolTip = {
  emoji: "🖊️",
  label: "도장·서명 이미지 20KB 맞추기",
  desc: "관공서·전자계약 포털 용량 제한(20KB)에 맞춰 도장·서명 이미지 경량화",
  href: "https://www.everyconv.com/ko/tool/compress-image-to-20kb",
};

export const EVERYCONV_PHOTO_100KB: EveryConvToolTip = {
  emoji: "🖼️",
  label: "이력서 증명사진 100KB 맞추기",
  desc: "채용 포털 사진 용량 제한(100KB)에 맞춰 선명하게 자동 압축",
  href: "https://www.everyconv.com/ko/tool/compress-image-to-100kb",
};

export const EVERYCONV_MERGE_PDF: EveryConvToolTip = {
  emoji: "📑",
  label: "계약서·첨부서류 PDF 합치기",
  desc: "사업자등록증·통장사본·계약서를 제출용 1개 PDF로 통합",
  href: "https://www.everyconv.com/ko/tool/merge-pdf",
};

export const EVERYCONV_EXCEL_CONVERTER: EveryConvToolTip = {
  emoji: "📊",
  label: "엑셀(XLSX) ↔ CSV 무료 변환",
  desc: "서버 업로드 없이 엑셀 시트를 일괄 조회용 CSV로 1초 변환",
  href: "https://www.everyconv.com/ko/tool/excel-converter",
};

/**
 * 서식 상세페이지용 에브리콘브(서버 미전송) 후처리 도구 3종을 문맥에 맞게 반환합니다.
 */
export function resolveFormEveryConvTips(params: {
  templateId?: string;
  title?: string;
  category?: string;
}): EveryConvToolTip[] {
  const id = String(params.templateId || "").toLowerCase().trim();
  const title = String(params.title || "").trim();
  const category = String(params.category || "").trim();

  if (
    id === "resume" ||
    id.includes("career") ||
    id.includes("employment") ||
    category === "개인" ||
    /이력서|자기소개서|경력증명|재직증명/.test(title)
  ) {
    return [EVERYCONV_PHOTO_100KB, EVERYCONV_MERGE_PDF, EVERYCONV_HWP_TO_PDF];
  }

  if (
    id.startsWith("contract") ||
    id === "iou" ||
    category === "계약" ||
    category === "부동산" ||
    category === "법률" ||
    category === "법인" ||
    /계약서|차용증|합의서|위임장|의사록/.test(title)
  ) {
    return [EVERYCONV_PROTECT_PDF, EVERYCONV_UNLOCK_PDF, EVERYCONV_STAMP_20KB];
  }

  return [EVERYCONV_HWP_VIEWER, EVERYCONV_HWP_TO_PDF, EVERYCONV_STAMP_20KB];
}

export const CONTRACT_VAULT_EVERYCONV_TIPS: EveryConvToolTip[] = [
  EVERYCONV_HWP_VIEWER,
  EVERYCONV_PROTECT_PDF,
  EVERYCONV_UNLOCK_PDF,
  EVERYCONV_STAMP_20KB,
];

export const SIGN_PAGE_EVERYCONV_TIPS: {
  completed: EveryConvToolTip[];
  pending: EveryConvToolTip[];
} = {
  completed: [EVERYCONV_PROTECT_PDF, EVERYCONV_UNLOCK_PDF, EVERYCONV_MERGE_PDF],
  pending: [EVERYCONV_STAMP_20KB, EVERYCONV_HWP_VIEWER, EVERYCONV_PROTECT_PDF],
};
