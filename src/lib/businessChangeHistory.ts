export type HistoryCategory =
  | "all"
  | "identity"
  | "status"
  | "location"
  | "governance"
  | "milestone";

export type ChangeSource =
  | "auto_sync"
  | "admin_edit"
  | "nts_official"
  | "ftc_official"
  | "dart_official"
  | "official_timeline";

export interface BusinessChangeLogItem {
  id: number;
  fieldKey: string;
  oldValue: string;
  newValue: string;
  changedAt: string;
  changeSource: string;
}

export interface UnifiedChangeEntry {
  id: string;
  category: Exclude<HistoryCategory, "all">;
  source: ChangeSource;
  dateSort: string; // YYYYMMDD for sorting
  dateLabel: string; // YYYY.MM.DD or YYYY.MM or 기록 시점
  title: string;
  oldValue?: string;
  newValue?: string;
  summary?: string;
  tone?: "normal" | "positive" | "warning" | "danger";
}

export interface MetricTrajectoryItem {
  key: string;
  label: string;
  fromPeriod: string;
  toPeriod: string;
  fromValueText: string;
  toValueText: string;
  deltaText: string;
  deltaTone: "positive" | "negative" | "neutral";
}

export interface UnifiedBusinessHistoryResult {
  entries: UnifiedChangeEntry[];
  previousNames: string[];
  previousCeos: string[];
  changeEntryCount: number;
  availableCategories: Array<{ key: HistoryCategory; label: string; count: number }>;
}

export const FIELD_META_MAP: Record<
  string,
  { label: string; category: Exclude<HistoryCategory, "all"> }
> = {
  b_nm: { label: "상호명", category: "identity" },
  p_nm: { label: "대표자", category: "identity" },
  b_stt: { label: "영업 상태", category: "status" },
  tax_type: { label: "과세 유형", category: "status" },
  b_adr: { label: "사업장 소재지", category: "location" },
  tel_no: { label: "대표 전화번호", category: "location" },
  homepage: { label: "공식 홈페이지", category: "location" },
  b_sector: { label: "업종", category: "governance" },
  b_type: { label: "기업 구분", category: "governance" },
  is_sme: { label: "기업 규모", category: "governance" },
  listing_status: { label: "상장 상태", category: "governance" },
  stock_code: { label: "종목 코드", category: "governance" },
  auditor_name: { label: "외부감사인", category: "governance" },
  audit_opinion: { label: "감사의견", category: "governance" },
  main_bank: { label: "주거래은행", category: "governance" },
};

const PLACEHOLDER_SET = new Set([
  "",
  "-",
  "--",
  "N/A",
  "n/a",
  "NULL",
  "null",
  "undefined",
  "해당없음",
  "없음",
  "미상",
  "미등록",
  "상호 정보 없음",
  "상호 미등록 사업자",
  "대표자 정보 없음",
  "대표자 미상",
  "불러오는 중...",
  "정보 조회 중...",
  "정보 없음",
]);

/**
 * 공정위 통신판매업 원문 변경이력에 간혹 포함된 대표자 생년월일(예: `이병철(1972.01.03.)`, `(720103)`) 제거
 * 단, 이벤트 날짜 헤더(`변경(2024-04-25)`, `변경(2025.07.15.)`)는 절대 지우지 않습니다.
 */
export function sanitizePersonalBirthdates(raw: string | null | undefined): string {
  if (!raw) return "";
  return String(raw)
    .replace(
      /(?<!변경|번경)\(\s*(?:19\d{2}|200\d|201\d)\s*[.\-/년]\s*\d{1,2}\s*[.\-/월]\s*\d{1,2}\s*[.일]?\s*\)/g,
      (match, offset: number, full: string) => {
        const prev = full.slice(Math.max(0, offset - 6), offset).trim();
        if (/(?:변경|번경|신고|등록|폐업|이전|수정)$/.test(prev)) {
          return match;
        }
        return "";
      }
    )
    .replace(/\(\s*\d{2}[.\-/]\d{2}[.\-/]\d{2}\s*생?\s*\)/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function isMeaningful(val?: string | null): val is string {
  if (!val) return false;
  return !PLACEHOLDER_SET.has(val.trim());
}

function normalizeDateToken(raw?: string | null): { sort: string; label: string } {
  if (!raw) return { sort: "00000000", label: "날짜 미상" };
  const s = String(raw).trim();

  // ISO timestamp (e.g. 2027-01-02T03:00:00Z)
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return { sort: `${y}${m}${d}`, label: `${y}.${m}.${d}` };
  }

  // 2025.07.15. / 2024-04-25 / 2026. 11. 19.
  const fullMatch = s.match(/(19\d{2}|20\d{2})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})/);
  if (fullMatch) {
    const y = fullMatch[1];
    const m = fullMatch[2].padStart(2, "0");
    const d = fullMatch[3].padStart(2, "0");
    return { sort: `${y}${m}${d}`, label: `${y}.${m}.${d}` };
  }

  // Short YY.MM.DD (e.g. 24.01.04 / 26.08.19)
  const shortMatch = s.match(/^(\d{2})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})\.?$/);
  if (shortMatch) {
    const yy = Number(shortMatch[1]);
    const y = yy >= 70 ? `19${shortMatch[1]}` : `20${shortMatch[1]}`;
    const m = shortMatch[2].padStart(2, "0");
    const d = shortMatch[3].padStart(2, "0");
    return { sort: `${y}${m}${d}`, label: `${y}.${m}.${d}` };
  }

  // Plain 8 digits YYYYMMDD
  const digits = s.replace(/[^0-9]/g, "");
  if (digits.length === 8 && (digits.startsWith("19") || digits.startsWith("20"))) {
    return {
      sort: digits,
      label: `${digits.slice(0, 4)}.${digits.slice(4, 6)}.${digits.slice(6, 8)}`,
    };
  }
  if (digits.length === 6 && (digits.startsWith("19") || digits.startsWith("20"))) {
    return {
      sort: `${digits}00`,
      label: `${digits.slice(0, 4)}.${digits.slice(4, 6)}`,
    };
  }

  return { sort: "00000000", label: s.slice(0, 16) };
}

function classifyFtcCategory(header: string): {
  category: Exclude<HistoryCategory, "all">;
  title: string;
} {
  if (/상호/.test(header) && /소재지/.test(header)) {
    return { category: "identity", title: "상호 · 소재지 변경" };
  }
  if (/상호/.test(header)) {
    return { category: "identity", title: "상호 변경" };
  }
  if (/대표자/.test(header)) {
    return { category: "identity", title: "대표자 변경" };
  }
  if (/이메일|메일|전화|연락처|도메인|홈페이지|인터넷/.test(header)) {
    return { category: "location", title: "연락처 · 도메인 변경" };
  }
  if (/소재지|주소|호수|이전/.test(header)) {
    return { category: "location", title: "소재지 변경" };
  }
  if (/폐업|휴업|영업/.test(header)) {
    return { category: "status", title: "영업 상태 변경" };
  }
  return { category: "milestone", title: "통신판매 신고 변경" };
}

function cleanDiffEndpoint(val: string): string {
  let out = sanitizePersonalBirthdates(val)
    .replace(/^[\s:：\-○□◎*·\[]+/, "")
    .replace(/[\s\-○□◎*·\]]+$/, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  // 닫는 괄호가 여는 괄호보다 많을 때만 끝의 짝 없는 ')' 제거
  while (out.endsWith(")")) {
    const opens = (out.match(/\(/g) || []).length;
    const closes = (out.match(/\)/g) || []).length;
    if (closes > opens) {
      out = out.slice(0, -1).replace(/[\s\-○□◎*·]+$/, "").trim();
    } else {
      break;
    }
  }
  return out;
}

function extractBeforeAfter(segmentText: string): { oldValue?: string; newValue?: string } {
  const cleaned = sanitizePersonalBirthdates(segmentText);

  // Pattern 1: O(n) split without backtracking: "변경전 : A ... 변경후 : B"
  // Stop `afterPart` before any subsequent "변경 전:" / "변경전:" boundary!
  const afterMatch = cleaned.match(/변경\s*후\s*[:：]\s*/i);
  if (afterMatch && afterMatch.index !== undefined) {
    const beforePart = cleaned.slice(0, afterMatch.index);
    const rawAfterPart = cleaned.slice(afterMatch.index + afterMatch[0].length);
    const nextBeforeMatch = rawAfterPart.match(/[-○□◎*·\s]*변경\s*전\s*[:：]/i);
    const afterPart =
      nextBeforeMatch && nextBeforeMatch.index !== undefined
        ? rawAfterPart.slice(0, nextBeforeMatch.index)
        : rawAfterPart;

    const beforeSplits = beforePart.split(/변경\s*전\s*[:：]\s*/i);
    if (beforeSplits.length >= 2) {
      const oldV = cleanDiffEndpoint(beforeSplits[beforeSplits.length - 1]);
      const newV = cleanDiffEndpoint(afterPart);
      if (oldV && newV && oldV !== newV) {
        return { oldValue: oldV.slice(0, 180), newValue: newV.slice(0, 180) };
      }
    }
  }

  // Pattern 2: "A -> B" or "A → B" (only when both sides exist and not deeply nested multi-arrow)
  const arrowParts = cleaned.split(/\s*(?:→|->)\s*/);
  if (arrowParts.length === 2) {
    const oldV = cleanDiffEndpoint(arrowParts[0].replace(/^.*?전\s*[:：]\s*/, ""));
    const newV = cleanDiffEndpoint(arrowParts[1].replace(/^후\s*[:：]\s*/, ""));
    if (oldV && newV && oldV !== newV && oldV.length <= 160 && newV.length <= 160) {
      return { oldValue: oldV, newValue: newV };
    }
  }

  // Pattern 3: "[전: ...]" or "(전:...)" (only old value known)
  const onlyOldMatch = cleaned.match(/전\s*[:：]\s*([^\]\n)]+)/);
  if (onlyOldMatch) {
    const oldV = cleanDiffEndpoint(onlyOldMatch[1]);
    if (oldV && oldV.length <= 180) {
      return { oldValue: oldV };
    }
  }

  return {};
}

/**
 * 공정위 `ftc_change_history` 원문을 날짜·항목별 구조화 변경 이력으로 파싱합니다.
 */
export function parseFtcChangeHistory(
  raw: string | null | undefined,
  fallbackDate?: string | null
): UnifiedChangeEntry[] {
  if (!isMeaningful(raw)) return [];

  const sanitized = sanitizePersonalBirthdates(raw);
  if (!sanitized) return [];

  // Insert O(n) split sentinels in a single pass with longest headers first so compound headers
  // ("상호&소재지변경", "대표자 및 도메인 추가", "이메일주소 변경") are NEVER split mid-phrase!
  const FTC_HEADER_RE =
    /((?:[*◎■□○](?!\*)\s*)?(?:관외\s*)?(?:동일\s*소재지\s*내\s*호수\s*번?경|상호\s*(?:및|&)\s*소재지\s*변경|대표자\s*및\s*도메인\s*(?:추가|변경)|이메일\s*주소\s*변경|상호\s*변경|대표자\s*변경|소재지\s*변경|주소\s*변경|이메일\s*변경|도메인\s*(?:추가|변경)|전화번호\s*변경))/g;
  const marked = sanitized.replace(FTC_HEADER_RE, "\n§FTC§$1");

  const rawSegments = marked
    .split("\n§FTC§")
    .map((s) => s.trim())
    .filter(Boolean);

  const segments = rawSegments.length > 0 ? rawSegments : [sanitized];
  const entries: UnifiedChangeEntry[] = [];

  segments.forEach((seg, idx) => {
    // Extract date from `(YYYY-MM-DD)` / `(YYYY.MM.DD.)` / `(YY.MM.DD)`
    const dateParenMatch = seg.match(
      /\(\s*((?:19|20)?\d{2}\s*[.\-/]\s*\d{1,2}\s*[.\-/]\s*\d{1,2}\.?)\s*\)/
    );
    const dateInfo = dateParenMatch
      ? normalizeDateToken(dateParenMatch[1])
      : normalizeDateToken(fallbackDate);

    // Strip leading marker & header date if present
    const headerPart = seg.slice(0, Math.min(seg.length, 48));
    const { category, title } = classifyFtcCategory(headerPart);

    let body = seg;
    if (dateParenMatch && dateParenMatch.index !== undefined) {
      body = seg.slice(dateParenMatch.index + dateParenMatch[0].length).trim();
    } else {
      body = seg.replace(/^[○◎■□*·\s]+/, "").trim();
    }
    body = body
      .replace(/^[\s\-:：○◎■□*·]+/, "")
      .replace(/(도메인\s*(?:추가|변경))(?=[a-zA-Z0-9])/g, "$1 ")
      .trim();

    // Special case: "상호&소재지변경(date) 구상호 → 신상호 구주소 → 신주소"
    if (/상호/.test(headerPart) && /소재지/.test(headerPart) && body.includes("→")) {
      const twoParts = body.split("→");
      if (twoParts.length >= 3) {
        const oldName = cleanDiffEndpoint(twoParts[0]);
        const middle = twoParts[1].trim();
        const addrStartMatch = middle.match(
          /((?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충청|충북|충남|전라|전북|전남|경상|경북|경남|제주)[가-힣]*(?:특별)?(?:자치)?(?:시|도))/
        );
        if (addrStartMatch && addrStartMatch.index !== undefined && addrStartMatch.index > 0) {
          const newName = cleanDiffEndpoint(middle.slice(0, addrStartMatch.index));
          const oldAddr = cleanDiffEndpoint(middle.slice(addrStartMatch.index));
          const newAddr = cleanDiffEndpoint(twoParts.slice(2).join(" → "));
          if (oldName && newName && oldName !== newName) {
            entries.push({
              id: `ftc-${idx}-name-${dateInfo.sort}`,
              category: "identity",
              source: "ftc_official",
              dateSort: dateInfo.sort,
              dateLabel: dateInfo.label,
              title: "상호 변경",
              oldValue: oldName.slice(0, 120),
              newValue: newName.slice(0, 120),
              tone: "warning",
            });
          }
          if (oldAddr && newAddr && oldAddr !== newAddr) {
            entries.push({
              id: `ftc-${idx}-addr-${dateInfo.sort}`,
              category: "location",
              source: "ftc_official",
              dateSort: dateInfo.sort,
              dateLabel: dateInfo.label,
              title: "소재지 변경",
              oldValue: oldAddr.slice(0, 180),
              newValue: newAddr.slice(0, 180),
              tone: "normal",
            });
          }
          return;
        }
      }
    }

    // Remove redundant leading label like "상호변경" / "소재지변경" if body still has it
    body = body
      .replace(/^(?:관외\s*)?(?:동일\s*소재지\s*내\s*호수\s*번?경|상호\s*변경|대표자\s*변경|소재지\s*변경|이메일\s*주소\s*변경|이메일\s*변경)\s*/i, "")
      .trim();

    // If a segment embeds multiple "변경 전: ... 변경 후: ..." blocks (e.g. Samsung's FTC string),
    // split out trailing repeated "변경 전:" summaries cleanly
    const diff = extractBeforeAfter(body);
    const isRisk = title.includes("대표자") || title.includes("상호") || category === "status";

    if (diff.oldValue && diff.newValue) {
      const cleanOld = diff.oldValue.replace(/^대표자\s+/, "").trim();
      const cleanNew = diff.newValue.replace(/^대표자\s+/, "").trim();
      const useOld = title.includes("대표자") && cleanOld ? cleanOld : diff.oldValue;
      const useNew = title.includes("대표자") && cleanNew ? cleanNew : diff.newValue;
      entries.push({
        id: `ftc-${idx}-${dateInfo.sort}`,
        category,
        source: "ftc_official",
        dateSort: dateInfo.sort,
        dateLabel: dateInfo.label,
        title,
        oldValue: useOld,
        newValue: useNew,
        tone: isRisk ? "warning" : "normal",
      });
    } else if (diff.oldValue && !diff.newValue) {
      entries.push({
        id: `ftc-${idx}-${dateInfo.sort}`,
        category,
        source: "ftc_official",
        dateSort: dateInfo.sort,
        dateLabel: dateInfo.label,
        title,
        oldValue: diff.oldValue,
        summary: body.slice(0, 260),
        tone: isRisk ? "warning" : "normal",
      });
    } else {
      entries.push({
        id: `ftc-${idx}-${dateInfo.sort}`,
        category,
        source: "ftc_official",
        dateSort: dateInfo.sort,
        dateLabel: dateInfo.label,
        title,
        summary: body.slice(0, 280) || sanitized.slice(0, 280),
        tone: isRisk ? "warning" : "normal",
      });
    }
  });

  return entries;
}

function getFieldTone(
  fieldKey: string,
  newValue: string
): "normal" | "positive" | "warning" | "danger" {
  if (fieldKey === "b_stt") {
    if (newValue.includes("폐업") || newValue.includes("휴업")) return "danger";
    if (newValue.includes("계속")) return "positive";
  }
  if (fieldKey === "tax_type") {
    if (newValue.includes("일반")) return "positive";
    if (newValue.includes("간이") || newValue.includes("면세")) return "warning";
  }
  if (fieldKey === "b_nm" || fieldKey === "p_nm") return "warning";
  if (fieldKey === "listing_status" && /코스피|코스닥|상장/.test(newValue) && !newValue.includes("비상장")) {
    return "positive";
  }
  return "normal";
}

export function buildUnifiedBusinessHistory(params: {
  companyName: string;
  currentCeo?: string | null;
  startDt?: string | null;
  listingDate?: string | null;
  listingStatus?: string | null;
  closeDate?: string | null;
  ntsCloseDate?: string | null;
  taxType?: string | null;
  rbfTaxType?: string | null;
  taxTypeChangeDt?: string | null;
  ftcChangeHistory?: string | null;
  ftcModifiedDate?: string | null;
  timeline?: Array<{
    eventDate: string;
    eventTitle: string;
    eventDescription: string;
  }>;
  changeLogs?: BusinessChangeLogItem[];
}): UnifiedBusinessHistoryResult {
  const entries: UnifiedChangeEntry[] = [];
  const seenKeys = new Set<string>();
  const previousNamesSet = new Set<string>();
  const previousCeosSet = new Set<string>();

  const currentNameNorm = (params.companyName || "").trim();
  const currentCeoNorm = (params.currentCeo || "").trim();

  const pushUnique = (entry: UnifiedChangeEntry, dedupKey?: string) => {
    const key =
      dedupKey ||
      `${entry.source}|${entry.dateSort}|${entry.title}|${entry.oldValue || ""}|${entry.newValue || ""}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    entries.push(entry);
  };

  // 1. DB 자동 추적 변경 로그 (`business_change_logs`)
  for (const log of params.changeLogs || []) {
    const meta = FIELD_META_MAP[log.fieldKey] || {
      label: log.fieldKey,
      category: "governance" as const,
    };
    const dt = normalizeDateToken(log.changedAt);
    const source: ChangeSource =
      log.changeSource === "admin_edit" ? "admin_edit" : "auto_sync";

    if (log.fieldKey === "b_nm" && isMeaningful(log.oldValue) && log.oldValue !== currentNameNorm) {
      previousNamesSet.add(log.oldValue.trim());
    }
    if (log.fieldKey === "p_nm" && isMeaningful(log.oldValue) && log.oldValue !== currentCeoNorm) {
      previousCeosSet.add(log.oldValue.trim());
    }

    pushUnique({
      id: `log-${log.id}`,
      category: meta.category,
      source,
      dateSort: dt.sort,
      dateLabel: dt.label,
      title: `${meta.label} 변경`,
      oldValue: log.oldValue,
      newValue: log.newValue,
      tone: getFieldTone(log.fieldKey, log.newValue),
    });
  }

  // 2. 국세청 공식 과세유형 전환 (`rbfTaxType` → `taxType`)
  if (isMeaningful(params.rbfTaxType) && isMeaningful(params.taxType)) {
    const dt = normalizeDateToken(params.taxTypeChangeDt);
    const oldT = params.rbfTaxType.trim();
    const newT = params.taxType.trim();
    if (oldT !== newT) {
      pushUnique(
        {
          id: `nts-tax-${dt.sort}`,
          category: "status",
          source: "nts_official",
          dateSort: dt.sort,
          dateLabel: dt.label,
          title: "과세 유형 전환",
          oldValue: oldT,
          newValue: newT,
          tone: getFieldTone("tax_type", newT),
        },
        `tax|${dt.sort}|${oldT}|${newT}`
      );
    }
  }

  // 3. 공정위 통신판매업 공식 변경이력 파싱
  const ftcEntries = parseFtcChangeHistory(params.ftcChangeHistory, params.ftcModifiedDate);
  for (const e of ftcEntries) {
    if (e.title === "상호 변경" && isMeaningful(e.oldValue) && e.oldValue !== currentNameNorm) {
      previousNamesSet.add(e.oldValue.trim());
    }
    if (e.title === "대표자 변경" && isMeaningful(e.oldValue) && e.oldValue !== currentCeoNorm) {
      previousCeosSet.add(e.oldValue.trim());
    }
    pushUnique(e);
  }

  // 4. 핵심 생애주기 이정표 (폐업 · 상장 · 설립 · 승인 연혁)
  const effectiveCloseDt = params.ntsCloseDate || params.closeDate;
  if (isMeaningful(effectiveCloseDt)) {
    const dt = normalizeDateToken(effectiveCloseDt);
    if (dt.sort !== "00000000") {
      pushUnique(
        {
          id: `close-${dt.sort}`,
          category: "status",
          source: params.ntsCloseDate ? "nts_official" : "ftc_official",
          dateSort: dt.sort,
          dateLabel: dt.label,
          title: params.ntsCloseDate ? "국세청 폐업 신고" : "통신판매업 폐업",
          summary: `${params.companyName} 폐업 처리일자`,
          tone: "danger",
        },
        `close|${dt.sort}`
      );
    }
  }

  if (
    isMeaningful(params.listingDate) &&
    params.listingStatus &&
    !params.listingStatus.includes("비상장")
  ) {
    const dt = normalizeDateToken(params.listingDate);
    if (dt.sort !== "00000000") {
      pushUnique(
        {
          id: `list-${dt.sort}`,
          category: "milestone",
          source: "official_timeline",
          dateSort: dt.sort,
          dateLabel: dt.label,
          title: `${params.listingStatus} 상장`,
          summary: `${params.companyName} 유가증권/코스닥 시장 상장일`,
          tone: "positive",
        },
        `list|${dt.sort}`
      );
    }
  }

  // 사용자 승인/기존 `business_timeline` 연혁
  const hasFounding = new Set<string>();
  for (let i = 0; i < (params.timeline || []).length; i++) {
    const ev = params.timeline![i];
    if (!ev?.eventTitle) continue;
    const dt = normalizeDateToken(ev.eventDate);
    if (/설립|개업/.test(ev.eventTitle)) {
      hasFounding.add(dt.sort);
    }
    pushUnique(
      {
        id: `tl-${i}-${dt.sort}`,
        category: "milestone",
        source: "official_timeline",
        dateSort: dt.sort,
        dateLabel: dt.label,
        title: ev.eventTitle,
        summary: sanitizePersonalBirthdates(ev.eventDescription),
        tone: "normal",
      },
      `tl|${dt.sort}|${ev.eventTitle}`
    );
  }

  if (isMeaningful(params.startDt)) {
    const dt = normalizeDateToken(params.startDt);
    if (dt.sort !== "00000000" && !hasFounding.has(dt.sort)) {
      pushUnique(
        {
          id: `found-${dt.sort}`,
          category: "milestone",
          source: "official_timeline",
          dateSort: dt.sort,
          dateLabel: dt.label,
          title: "법인 설립",
          summary: `${params.companyName} 설립 및 개업`,
          tone: "normal",
        },
        `tl|${dt.sort}|법인 설립`
      );
    }
  }

  // 최신순 정렬
  entries.sort((a, b) => {
    if (a.dateSort !== b.dateSort) return b.dateSort.localeCompare(a.dateSort);
    const rank = (s: ChangeSource) =>
      s === "admin_edit" ? 0 : s === "auto_sync" ? 1 : s === "nts_official" ? 2 : s === "ftc_official" ? 3 : 4;
    return rank(a.source) - rank(b.source);
  });

  // 카테고리별 카운트 (실제 항목이 있는 탭만 노출)
  const countMap = new Map<Exclude<HistoryCategory, "all">, number>();
  for (const e of entries) {
    countMap.set(e.category, (countMap.get(e.category) || 0) + 1);
  }

  const labelByCat: Record<HistoryCategory, string> = {
    all: "전체",
    identity: "상호·대표자",
    status: "영업·과세",
    location: "소재지·연락처",
    governance: "거버넌스",
    milestone: "연혁",
  };

  const order: Array<Exclude<HistoryCategory, "all">> = [
    "identity",
    "status",
    "location",
    "governance",
    "milestone",
  ];
  const availableCategories: Array<{ key: HistoryCategory; label: string; count: number }> = [
    { key: "all", label: labelByCat.all, count: entries.length },
  ];
  for (const cat of order) {
    const c = countMap.get(cat) || 0;
    if (c > 0) {
      availableCategories.push({ key: cat, label: labelByCat[cat], count: c });
    }
  }

  const changeEntryCount = entries.filter((e) => e.category !== "milestone").length;

  return {
    entries,
    previousNames: Array.from(previousNamesSet).slice(0, 3),
    previousCeos: Array.from(previousCeosSet).slice(0, 3),
    changeEntryCount,
    availableCategories,
  };
}

function formatEokShort(eok: number): string {
  const abs = Math.abs(eok);
  const sign = eok < 0 ? "-" : "";
  if (abs >= 10_000) {
    return `${sign}${(abs / 10_000).toFixed(1).replace(/\.0$/, "")}조원`;
  }
  if (abs >= 1) {
    return `${sign}${Math.round(abs).toLocaleString("ko-KR")}억원`;
  }
  if (abs > 0) {
    return `${sign}${Math.round(abs * 10_000).toLocaleString("ko-KR")}만원`;
  }
  return "0원";
}

function formatDeltaPct(fromVal: number, toVal: number): { text: string; tone: "positive" | "negative" | "neutral" } {
  if (fromVal <= 0 || !Number.isFinite(fromVal) || !Number.isFinite(toVal)) {
    const diff = toVal - fromVal;
    if (diff > 0) return { text: `+${formatEokShort(diff)}`, tone: "positive" };
    if (diff < 0) return { text: formatEokShort(diff), tone: "negative" };
    return { text: "변동 없음", tone: "neutral" };
  }
  const pct = ((toVal - fromVal) / Math.abs(fromVal)) * 100;
  if (Math.abs(pct) < 0.1) return { text: "변동 없음", tone: "neutral" };
  return {
    text: `${pct > 0 ? "+" : ""}${pct.toFixed(1)}%`,
    tone: pct > 0 ? "positive" : "negative",
  };
}

export function buildMetricTrajectories(
  business: {
    history?: Array<{ year: number; revenue: number; operatingIncome: number }>;
    employmentHistory?: Array<{ recordMonth: string; employees: number }>;
  },
  options?: { hideFinancials?: boolean }
): MetricTrajectoryItem[] {
  const items: MetricTrajectoryItem[] = [];

  if (!options?.hideFinancials && Array.isArray(business.history)) {
    const validRev = business.history
      .filter((h) => h && Number.isFinite(h.year) && Number(h.revenue || 0) > 0)
      .sort((a, b) => a.year - b.year);

    if (validRev.length >= 2) {
      const first = validRev[0];
      const last = validRev[validRev.length - 1];
      if (first.year !== last.year) {
        const d = formatDeltaPct(first.revenue, last.revenue);
        items.push({
          key: "revenue",
          label: "매출액 추이",
          fromPeriod: `${first.year}년`,
          toPeriod: `${last.year}년`,
          fromValueText: formatEokShort(first.revenue),
          toValueText: formatEokShort(last.revenue),
          deltaText: d.text,
          deltaTone: d.tone,
        });
      }
    }

    const validOp = business.history
      .filter((h) => h && Number.isFinite(h.year) && Number(h.operatingIncome || 0) !== 0)
      .sort((a, b) => a.year - b.year);
    if (validOp.length >= 2) {
      const first = validOp[0];
      const last = validOp[validOp.length - 1];
      if (first.year !== last.year) {
        const diff = last.operatingIncome - first.operatingIncome;
        let deltaText = "변동 없음";
        let deltaTone: "positive" | "negative" | "neutral" = "neutral";
        if (first.operatingIncome < 0 && last.operatingIncome > 0) {
          deltaText = "흑자 전환";
          deltaTone = "positive";
        } else if (first.operatingIncome > 0 && last.operatingIncome < 0) {
          deltaText = "적자 전환";
          deltaTone = "negative";
        } else if (first.operatingIncome > 0) {
          const d = formatDeltaPct(first.operatingIncome, last.operatingIncome);
          deltaText = d.text;
          deltaTone = d.tone;
        } else if (diff !== 0) {
          deltaText = diff > 0 ? `+${formatEokShort(diff)}` : formatEokShort(diff);
          deltaTone = diff > 0 ? "positive" : "negative";
        }
        items.push({
          key: "operating_income",
          label: "영업이익 추이",
          fromPeriod: `${first.year}년`,
          toPeriod: `${last.year}년`,
          fromValueText: formatEokShort(first.operatingIncome),
          toValueText: formatEokShort(last.operatingIncome),
          deltaText,
          deltaTone,
        });
      }
    }
  }

  if (Array.isArray(business.employmentHistory)) {
    const validEmp = business.employmentHistory
      .filter((e) => e && e.recordMonth && Number(e.employees || 0) > 0)
      .sort((a, b) => a.recordMonth.localeCompare(b.recordMonth));

    if (validEmp.length >= 2) {
      const first = validEmp[0];
      const last = validEmp[validEmp.length - 1];
      if (first.recordMonth !== last.recordMonth) {
        const diff = last.employees - first.employees;
        const pct = first.employees > 0 ? (diff / first.employees) * 100 : 0;
        items.push({
          key: "employees",
          label: "국민연금 고용 추이",
          fromPeriod: first.recordMonth,
          toPeriod: last.recordMonth,
          fromValueText: `${first.employees.toLocaleString("ko-KR")}명`,
          toValueText: `${last.employees.toLocaleString("ko-KR")}명`,
          deltaText:
            diff === 0
              ? "변동 없음"
              : `${diff > 0 ? "+" : ""}${diff.toLocaleString("ko-KR")}명 (${pct > 0 ? "+" : ""}${pct.toFixed(1)}%)`,
          deltaTone: diff > 0 ? "positive" : diff < 0 ? "negative" : "neutral",
        });
      }
    }
  }

  return items;
}
