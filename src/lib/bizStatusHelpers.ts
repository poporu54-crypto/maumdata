import { resolveMarketBoard } from "@/lib/directoryConfig";

export type MarketBoard = NonNullable<ReturnType<typeof resolveMarketBoard>>;

export interface InactiveBusinessFlags {
  isClosed: boolean;
  isSuspended: boolean;
  isBankruptCeo: boolean;
  blockExternalHomepage: boolean;
  isInactiveListing: boolean;
}

export interface EffectiveListingStatus {
  displayLabel: string;
  isActiveListed: boolean;
  isHistoricalDelisted: boolean;
  activeMarketBoard: MarketBoard | null;
  activeStockCode: string | null;
}

export interface SafeHomepageUrlItem {
  display: string;
  href: string;
}

/**
 * 대표자 성명에 파산관재인/청산인/파산관리인 표기가 포함되어 있는지 판별합니다.
 */
export function isBankruptOrLiquidatingCeo(pNm?: string | null): boolean {
  return /(?:파산관재인|청산인|파산\s*관리인)/.test(String(pNm || ""));
}

/**
 * 폐업·휴업·파산/청산 절차 여부를 판별하여 외부 홈페이지 차단 및 상장 이력 교정 플래그를 반환합니다.
 */
export function isInactiveOrBankruptBusiness(
  bSttCd?: string | null,
  bStt?: string | null,
  pNm?: string | null
): InactiveBusinessFlags {
  const code = String(bSttCd || "").trim();
  const statusText = String(bStt || "");
  const isClosed = code === "03" || statusText.includes("폐업");
  const isSuspended = code === "02" || statusText.includes("휴업");
  const isBankruptCeo = isBankruptOrLiquidatingCeo(pNm);
  const blockExternalHomepage = isClosed || isSuspended || isBankruptCeo;
  const isInactiveListing = isClosed || isSuspended || isBankruptCeo;

  return {
    isClosed,
    isSuspended,
    isBankruptCeo,
    blockExternalHomepage,
    isInactiveListing,
  };
}

/**
 * 외부 홈페이지 이동이 차단된 비활성(폐업·휴업·파산) 기업 안내 문구를 반환합니다.
 */
export function getBlockedHomepageNotice(params: {
  bSttCd?: string | null;
  bStt?: string | null;
  pNm?: string | null;
}): string {
  const { isClosed, isSuspended } = isInactiveOrBankruptBusiness(
    params.bSttCd,
    params.bStt,
    params.pNm
  );
  if (isClosed) return "폐업 전 기록 · 외부 이동 차단";
  if (isSuspended) return "휴업 중 · 외부 이동 차단";
  return "파산·청산 절차 · 외부 이동 차단";
}

/**
 * 폐업·휴업·파산 법인의 과거 상장 이력 오표기를 교정하고, 현행 상장 여부 및 종목코드를 산출합니다.
 */
export function formatEffectiveListingStatus(params: {
  rawListingStatus?: string | null;
  enpPbncYn?: string | null;
  stockCode?: string | null;
  bSttCd?: string | null;
  bStt?: string | null;
  pNm?: string | null;
}): EffectiveListingStatus {
  const rawListing = String(params.rawListingStatus || "").trim();
  const enpPbncYn = String(params.enpPbncYn || "").trim().toUpperCase();

  const rawCode =
    String(params.stockCode || "").trim() ||
    rawListing.match(/\((\d{6})\)/)?.[1] ||
    "";
  const validCode = /^\d{6}$/.test(rawCode) ? rawCode : null;
  const rawBoard = resolveMarketBoard(rawListing);

  const hasHistoricalListing = Boolean(
    rawBoard ||
      validCode ||
      (rawListing &&
        !rawListing.includes("비상장") &&
        rawListing !== "-" &&
        rawListing !== "불러오는 중...") ||
      enpPbncYn === "Y"
  );

  const { isClosed, isSuspended, isBankruptCeo, isInactiveListing } =
    isInactiveOrBankruptBusiness(params.bSttCd, params.bStt, params.pNm);

  if (isInactiveListing) {
    if (hasHistoricalListing) {
      const boardKo =
        rawBoard === "KOSPI"
          ? "코스피"
          : rawBoard === "KOSDAQ"
            ? "코스닥"
            : rawListing.includes("코넥스")
              ? "코넥스"
              : "상장";
      const detail = validCode ? `구 ${boardKo} ${validCode}` : `구 ${boardKo}`;
      const prefix = isClosed
        ? "폐업 · 과거 상장 이력"
        : isBankruptCeo
          ? "파산·청산 · 과거 상장 이력"
          : isSuspended
            ? "휴업 · 과거 상장 이력"
            : "과거 상장 이력";

      return {
        displayLabel: `${prefix} (${detail})`,
        isActiveListed: false,
        isHistoricalDelisted: true,
        activeMarketBoard: null,
        activeStockCode: null,
      };
    }

    return {
      displayLabel: "국내 비상장",
      isActiveListed: false,
      isHistoricalDelisted: false,
      activeMarketBoard: null,
      activeStockCode: null,
    };
  }

  const displayLabel =
    rawListing && rawListing !== "-" && rawListing !== "불러오는 중..."
      ? rawListing
      : enpPbncYn === "Y"
        ? "상장"
        : "국내 비상장";

  return {
    displayLabel,
    isActiveListed: hasHistoricalListing,
    isHistoricalDelisted: false,
    activeMarketBoard: rawBoard,
    activeStockCode: validCode,
  };
}

/**
 * 쉼표로 구분된 홈페이지 문자열에서 안전한 http/https URL 목록만 추출·중복 제거합니다.
 */
export function parseSafeHomepageUrls(
  rawHomepage?: string | null
): SafeHomepageUrlItem[] {
  const raw = String(rawHomepage || "").trim();
  if (!raw || raw === "-" || raw === "없음") return [];

  const seenHref = new Set<string>();
  const results: SafeHomepageUrlItem[] = [];

  for (const token of raw.split(",")) {
    const cleanUrl = token.trim();
    if (!cleanUrl || cleanUrl === "-" || cleanUrl === "없음") continue;
    if (/^(?:javascript|data|vbscript):/i.test(cleanUrl)) continue;

    const candidate = /^https?:\/\//i.test(cleanUrl)
      ? cleanUrl
      : `https://${cleanUrl}`;

    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
      if (!parsed.hostname || !parsed.hostname.includes(".")) continue;

      const normalizedHref = parsed.toString();
      if (seenHref.has(normalizedHref)) continue;
      seenHref.add(normalizedHref);

      results.push({
        display: cleanUrl,
        href: normalizedHref,
      });
    } catch {
      continue;
    }
  }

  return results;
}
