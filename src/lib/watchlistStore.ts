export interface WatchlistEntry {
  bNo: string;
  companyName: string;
  bStt: string;
  bSttCd: string;
  taxType: string;
  statusLevel: "safe" | "caution" | "danger";
  lastCheckedAt: string;
  previousBStt?: string;
  previousTaxType?: string;
  statusChanged?: boolean;
}

const WATCHLIST_KEY = "maumdata_watchlist_v1";
const MAX_WATCHLIST_ITEMS = 200;

export function loadWatchlist(): WatchlistEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(WATCHLIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x) => x && typeof x.bNo === "string" && x.bNo.replace(/[^0-9]/g, "").length === 10)
      .slice(0, MAX_WATCHLIST_ITEMS);
  } catch {
    return [];
  }
}

export function saveWatchlist(entries: WatchlistEntry[]): WatchlistEntry[] {
  const sliced = entries.slice(0, MAX_WATCHLIST_ITEMS);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(WATCHLIST_KEY, JSON.stringify(sliced));
    } catch {
      // ignore storage quota errors
    }
  }
  return sliced;
}

export function upsertWatchlistEntries(
  incoming: Array<{
    bNo: string;
    companyName?: string | null;
    bStt?: string | null;
    bSttCd?: string | null;
    taxType?: string | null;
    statusLevel: "safe" | "caution" | "danger";
  }>,
  checkedAtIso?: string
): { entries: WatchlistEntry[]; addedCount: number; changedCount: number } {
  const existing = loadWatchlist();
  const map = new Map<string, WatchlistEntry>();
  for (const e of existing) {
    map.set(e.bNo, e);
  }

  const ts = checkedAtIso || new Date().toISOString();
  let addedCount = 0;
  let changedCount = 0;

  for (const item of incoming) {
    const cleanBNo = String(item.bNo || "").replace(/[^0-9]/g, "");
    if (cleanBNo.length !== 10) continue;
    const prev = map.get(cleanBNo);
    const nextBStt = String(item.bStt || "").trim() || "-";
    const nextTax = String(item.taxType || "").trim() || "-";
    const nextName = String(item.companyName || "").trim() || prev?.companyName || cleanBNo;

    if (!prev) {
      addedCount += 1;
      map.set(cleanBNo, {
        bNo: cleanBNo,
        companyName: nextName,
        bStt: nextBStt,
        bSttCd: String(item.bSttCd || "").trim(),
        taxType: nextTax,
        statusLevel: item.statusLevel,
        lastCheckedAt: ts,
        statusChanged: false,
      });
    } else {
      const changed = prev.bStt !== nextBStt || prev.taxType !== nextTax;
      if (changed) changedCount += 1;
      map.set(cleanBNo, {
        ...prev,
        companyName: nextName,
        previousBStt: changed ? prev.bStt : prev.previousBStt,
        previousTaxType: changed ? prev.taxType : prev.previousTaxType,
        bStt: nextBStt,
        bSttCd: String(item.bSttCd || "").trim(),
        taxType: nextTax,
        statusLevel: item.statusLevel,
        lastCheckedAt: ts,
        statusChanged: changed || Boolean(prev.statusChanged && changed),
      });
    }
  }

  const merged = Array.from(map.values()).slice(0, MAX_WATCHLIST_ITEMS);
  saveWatchlist(merged);
  return { entries: merged, addedCount, changedCount };
}

export function removeWatchlistEntry(bNo: string): WatchlistEntry[] {
  const clean = String(bNo || "").replace(/[^0-9]/g, "");
  const next = loadWatchlist().filter((e) => e.bNo !== clean);
  return saveWatchlist(next);
}

export function clearWatchlist(): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(WATCHLIST_KEY);
    } catch {
      // ignore
    }
  }
}
