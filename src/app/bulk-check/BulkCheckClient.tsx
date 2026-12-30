"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { BulkCheckResultItem } from "@/app/api/biz/bulk-status/route";
import { notifyAppAhaMoment, saveOrDownloadBlob, showAppToast, vibrateDevice } from "@/lib/appBridge";
import { validateBizrNo } from "@/lib/bizValidation";
import {
  loadWatchlist,
  removeWatchlistEntry,
  upsertWatchlistEntries,
  type WatchlistEntry,
} from "@/lib/watchlistStore";

const MAX_BULK_COUNT = 100;
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2MB

interface UploadNotice {
  fileName: string;
  extractedCount: number;
  totalFound: number;
  truncated: boolean;
}

type FilterTab = "all" | "danger" | "caution" | "safe";

const SAMPLE_PRESET_TEXT = [
  "삼성전자  124-81-00998",
  "SK하이닉스  126-81-03725",
  "대한항공  110-81-14794",
  "셀트리온  133-81-23603",
  "아모레퍼시픽  106-86-43373",
  "카카오  120-81-47521",
].join("\n");

/**
 * 엑셀 복붙(상호명 + 탭 + 사업자번호), 줄바꿈, 쉼표, 하이픈 유무와 무관하게
 * 텍스트에서 10자리 사업자등록번호 후보를 순서대로 최대 100개 추출합니다.
 */
function extractAllBizNumbersFromRawText(raw: string): string[] {
  if (!raw) return [];
  const regex = /(?:^|[^\d])(\d{3}-\d{2}-\d{5}|\d{10})(?=$|[^\d])/g;
  const seen = new Set<string>();
  const out: string[] = [];

  let match: RegExpExecArray | null;
  while ((match = regex.exec(raw)) !== null) {
    const digits = match[1].replace(/[^0-9]/g, "");
    if (digits.length !== 10) continue;
    if (seen.has(digits)) continue;
    seen.add(digits);
    out.push(digits);
  }

  if (out.length === 0) {
    for (const line of raw.split(/[\r\n,;]+/)) {
      const digits = line.replace(/[^0-9]/g, "");
      if (digits.length === 10 && !seen.has(digits)) {
        seen.add(digits);
        out.push(digits);
      }
    }
  }

  return out;
}

function extractBizNumbersFromRawText(raw: string): string[] {
  return extractAllBizNumbersFromRawText(raw).slice(0, MAX_BULK_COUNT);
}

function formatBizNo10(digits: string): string {
  if (digits.length !== 10) return digits;
  return `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`;
}

/**
 * 업로드된 CSV / TXT / TSV 파일 본문에서 중복 제거된 10자리 사업자등록번호를 순서대로 추출합니다.
 * - 하이픈 포함 형식(000-00-00000)은 오타 검증을 위해 그대로 포함합니다.
 * - 하이픈 없는 10자리 숫자는 전화번호·주문번호 혼입을 줄이기 위해 국세청 체크섬 통과 번호를 우선 선별합니다.
 */
function extractAllBizNumbersFromFileText(raw: string): string[] {
  if (!raw) return [];
  const cleaned = raw.replace(/^\uFEFF/, "");
  const regex = /(?:^|[^\d])(\d{3}-\d{2}-\d{5}|\d{10})(?=$|[^\d])/g;

  const preferredSeen = new Set<string>();
  const preferred: string[] = [];
  const rawSeen = new Set<string>();
  const allRaw: string[] = [];

  let match: RegExpExecArray | null;
  while ((match = regex.exec(cleaned)) !== null) {
    const token = match[1];
    const digits = token.replace(/[^0-9]/g, "");
    if (digits.length !== 10) continue;

    if (!rawSeen.has(digits)) {
      rawSeen.add(digits);
      allRaw.push(digits);
    }

    const isHyphenated = token.includes("-");
    if ((isHyphenated || validateBizrNo(digits)) && !preferredSeen.has(digits)) {
      preferredSeen.add(digits);
      preferred.push(digits);
    }
  }

  if (preferred.length > 0) return preferred;
  if (allRaw.length > 0) return allRaw;

  const fallbackSeen = new Set<string>();
  const fallback: string[] = [];
  for (const line of cleaned.split(/[\r\n,;\t]+/)) {
    const digits = line.replace(/[^0-9]/g, "");
    if (digits.length === 10 && !fallbackSeen.has(digits)) {
      fallbackSeen.add(digits);
      fallback.push(digits);
    }
  }
  return fallback;
}

function formatYmd8(raw: string | null | undefined): string {
  const digits = String(raw || "").replace(/[^0-9]/g, "");
  if (digits.length === 8) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
  }
  return raw ? String(raw) : "-";
}

function neutralizeSpreadsheetFormula(val: string | number | null | undefined): string {
  const s = String(val ?? "");
  if (!s) return s;

  // 안전 예외: 빈 칸 표기("-") 및 순수 음수 숫자 리터럴("-123", "-12.3")
  if (s === "-" || /^-\d+(?:\.\d+)?$/.test(s)) {
    return s;
  }

  // 원문 선두 또는 선행 공백 이후 수식 트리거(=, +, -, @, \t, \r) 차단
  if (/^[=+\-@\t\r]/.test(s) || /^\s+[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }

  return s;
}

function escapeCsvCell(val: string | number | null | undefined): string {
  const s = neutralizeSpreadsheetFormula(val);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function escapeTsvCell(val: string | number | null | undefined): string {
  const neutralized = neutralizeSpreadsheetFormula(val);
  return neutralized.replace(/[\t\r\n]+/g, " ");
}

export default function BulkCheckClient() {
  const [rawInput, setRawInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [warningMsg, setWarningMsg] = useState("");
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [results, setResults] = useState<BulkCheckResultItem[]>([]);
  const [summary, setSummary] = useState<{
    total: number;
    safeCount: number;
    cautionCount: number;
    dangerCount: number;
    invalidChecksumCount: number;
  } | null>(null);
  const [filterTab, setFilterTab] = useState<FilterTab>("all");
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [copiedRiskSummary, setCopiedRiskSummary] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<UploadNotice | null>(null);
  const [pinRiskTop, setPinRiskTop] = useState(true);
  const [batchQueue, setBatchQueue] = useState<string[]>([]);
  const [batchCursor, setBatchCursor] = useState(0);
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>([]);
  const [watchlistLoading, setWatchlistLoading] = useState(false);
  const [watchlistSavedFlash, setWatchlistSavedFlash] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setWatchlist(loadWatchlist());
  }, []);

  const allDetectedBNos = useMemo(() => extractAllBizNumbersFromRawText(rawInput), [rawInput]);
  const detectedBNos = useMemo(() => allDetectedBNos.slice(0, MAX_BULK_COUNT), [allDetectedBNos]);
  const remainingQueueCount = Math.max(0, batchQueue.length - batchCursor);

  const filteredResults = useMemo(() => {
    const base =
      filterTab === "all" ? results : results.filter((r) => r.statusLevel === filterTab);
    if (!pinRiskTop) return base;
    const rank = (lvl: BulkCheckResultItem["statusLevel"]) =>
      lvl === "danger" ? 0 : lvl === "caution" ? 1 : 2;
    return [...base].sort((a, b) => rank(a.statusLevel) - rank(b.statusLevel));
  }, [results, filterTab, pinRiskTop]);

  const riskStats = useMemo(() => {
    let closedCount = 0;
    let suspendedCount = 0;
    let simplifiedTaxCount = 0;
    let simplifiedCannotIssueCount = 0;

    for (const row of results) {
      const sttCd = (row.bSttCd || "").trim();
      const sttText = row.bStt || "";
      const taxCd = (row.taxTypeCd || "").trim();
      const taxText = row.taxType || "";

      if (sttCd === "03" || sttText.includes("폐업")) {
        closedCount++;
      } else if (sttCd === "02" || sttText.includes("휴업")) {
        suspendedCount++;
      } else if (sttCd === "01" && (taxCd === "02" || taxText.includes("간이"))) {
        simplifiedTaxCount++;
        if (!taxText.includes("세금계산서 발급사업자")) {
          simplifiedCannotIssueCount++;
        }
      }
    }

    const closedOrSuspendedCount = closedCount + suspendedCount;
    return {
      closedCount,
      suspendedCount,
      closedOrSuspendedCount,
      simplifiedTaxCount,
      simplifiedCannotIssueCount,
      hasAnyRisk: closedOrSuspendedCount > 0 || simplifiedTaxCount > 0,
    };
  }, [results]);

  const handleFileUpload = async (file: File | null | undefined) => {
    if (!file) return;

    const validExt = /\.(csv|txt|tsv)$/i.test(file.name);
    const validMime =
      file.type === "text/csv" ||
      file.type === "text/plain" ||
      file.type === "text/tab-separated-values" ||
      file.type === "application/vnd.ms-excel";

    if (!validExt && !validMime) {
      setErrorMsg("CSV, TXT, TSV 파일만 업로드할 수 있습니다. 엑셀 파일은 CSV로 저장한 뒤 올려 주세요.");
      return;
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      setErrorMsg("파일 용량은 최대 2MB까지 지원합니다. 목록을 나누어 업로드해 주세요.");
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      let decoded = new TextDecoder("utf-8", { fatal: false }).decode(buffer);
      if (decoded.includes("\uFFFD")) {
        try {
          decoded = new TextDecoder("euc-kr").decode(buffer);
        } catch {
          // 일부 환경에서 euc-kr 디코더 미지원 시 UTF-8 결과 유지
        }
      }

      const allUnique = extractAllBizNumbersFromFileText(decoded);
      if (allUnique.length === 0) {
        setUploadNotice(null);
        setErrorMsg(`"${file.name}" 파일에서 10자리 사업자등록번호를 찾지 못했습니다. 파일 내용을 확인해 주세요.`);
        return;
      }

      const capped = allUnique.slice(0, MAX_BULK_COUNT);
      setRawInput(capped.map(formatBizNo10).join("\n"));
      setErrorMsg("");
      setUploadNotice({
        fileName: file.name,
        extractedCount: capped.length,
        totalFound: allUnique.length,
        truncated: allUnique.length > MAX_BULK_COUNT,
      });
      vibrateDevice(15);
    } catch {
      setErrorMsg("파일을 읽는 중 오류가 발생했습니다. CSV 또는 TXT 파일인지 확인해 주세요.");
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    void handleFileUpload(file);
    e.target.value = "";
  };

  const handleDropFile = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (loading) return;
    const file = e.dataTransfer.files?.[0];
    void handleFileUpload(file);
  };

  const recomputeSummary = (rows: BulkCheckResultItem[]) => ({
    total: rows.length,
    safeCount: rows.filter((r) => r.statusLevel === "safe").length,
    cautionCount: rows.filter((r) => r.statusLevel === "caution").length,
    dangerCount: rows.filter((r) => r.statusLevel === "danger").length,
    invalidChecksumCount: rows.filter((r) => !r.checksumValid).length,
  });

  const runCheck = async (targetBNos: string[], options?: { append?: boolean; fullQueue?: string[]; nextCursor?: number }) => {
    if (targetBNos.length === 0) {
      setErrorMsg("10자리 사업자등록번호가 인식되지 않았습니다. 번호를 붙여넣어 주세요.");
      return;
    }

    const isAppend = Boolean(options?.append);
    setLoading(true);
    setErrorMsg("");
    setWarningMsg("");
    if (!isAppend) setFilterTab("all");
    vibrateDevice(20);

    try {
      const res = await fetch("/api/biz/bulk-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bNos: targetBNos }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "상태 조회 요청 처리에 실패했습니다.");
      }
      if (json.partialFallback && json.warning) {
        setWarningMsg(String(json.warning));
      }
      const fetched: BulkCheckResultItem[] = Array.isArray(json.results) ? json.results : [];
      if (isAppend) {
        const mergedMap = new Map<string, BulkCheckResultItem>();
        for (const r of results) mergedMap.set(r.bNo, r);
        for (const r of fetched) mergedMap.set(r.bNo, r);
        const merged = Array.from(mergedMap.values());
        setResults(merged);
        setSummary(recomputeSummary(merged));
      } else {
        setResults(fetched);
        setSummary(json.summary || recomputeSummary(fetched));
        if (allDetectedBNos.length > MAX_BULK_COUNT && !options?.fullQueue) {
          setBatchQueue(allDetectedBNos);
          setBatchCursor(Math.min(MAX_BULK_COUNT, allDetectedBNos.length));
        } else if (!options?.fullQueue) {
          setBatchQueue([]);
          setBatchCursor(0);
        }
      }
      if (options?.fullQueue) {
        setBatchQueue(options.fullQueue);
        setBatchCursor(options.nextCursor ?? options.fullQueue.length);
      }
      setCheckedAt(json.checkedAt || new Date().toISOString());
      if (fetched.length > 0) {
        notifyAppAhaMoment("bulk_check", 1500);
      }
    } catch (err: any) {
      setErrorMsg(err.message || "네트워크 오류가 발생했습니다. 다시 시도해 주세요.");
    } finally {
      setLoading(false);
    }
  };

  const handleContinueNextBatch = () => {
    if (remainingQueueCount <= 0 || loading) return;
    const nextChunk = batchQueue.slice(batchCursor, batchCursor + MAX_BULK_COUNT);
    const nextCursor = batchCursor + nextChunk.length;
    void runCheck(nextChunk, { append: true, fullQueue: batchQueue, nextCursor });
  };

  const handleSaveToWatchlist = () => {
    if (results.length === 0) return;
    const { entries, addedCount, changedCount } = upsertWatchlistEntries(
      results.map((r) => ({
        bNo: r.bNo,
        companyName: r.companyName,
        bStt: r.bStt,
        bSttCd: r.bSttCd,
        taxType: r.taxType,
        statusLevel: r.statusLevel,
      })),
      checkedAt || undefined
    );
    setWatchlist(entries);
    setWatchlistSavedFlash(true);
    window.setTimeout(() => setWatchlistSavedFlash(false), 2600);
    vibrateDevice(20);
    showAppToast(
      changedCount > 0
        ? `워치리스트 저장 완료 (신규 ${addedCount}건 · 변동 감지 ${changedCount}건)`
        : `워치리스트에 저장했습니다 (총 ${entries.length}개사 관리 중)`
    );
  };

  const handleRecheckWatchlist = async () => {
    if (watchlist.length === 0 || watchlistLoading) return;
    setWatchlistLoading(true);
    try {
      const target = watchlist.slice(0, MAX_BULK_COUNT).map((w) => w.bNo);
      const res = await fetch("/api/biz/bulk-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bNos: target }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "재검증에 실패했습니다.");
      }
      const fetched: BulkCheckResultItem[] = Array.isArray(json.results) ? json.results : [];
      const { entries, changedCount } = upsertWatchlistEntries(
        fetched.map((r) => ({
          bNo: r.bNo,
          companyName: r.companyName,
          bStt: r.bStt,
          bSttCd: r.bSttCd,
          taxType: r.taxType,
          statusLevel: r.statusLevel,
        })),
        json.checkedAt || new Date().toISOString()
      );
      setWatchlist(entries);
      showAppToast(
        changedCount > 0
          ? `재검증 완료: ${changedCount}개 거래처의 상태 변동이 감지되었습니다!`
          : `워치리스트 ${fetched.length}건 재검증 완료 (변동 없음)`
      );
    } catch (err: any) {
      showAppToast(err?.message || "워치리스트 재검증 중 오류가 발생했습니다.");
    } finally {
      setWatchlistLoading(false);
    }
  };

  const handleLoadSample = () => {
    setUploadNotice(null);
    setRawInput(SAMPLE_PRESET_TEXT);
    const parsed = extractBizNumbersFromRawText(SAMPLE_PRESET_TEXT);
    void runCheck(parsed);
  };

  const riskyResults = useMemo(
    () => results.filter((r) => r.statusLevel === "danger" || r.statusLevel === "caution"),
    [results]
  );

  const exportCsvRows = (targetRows: BulkCheckResultItem[], filenameSuffix: string) => {
    if (targetRows.length === 0) return;
    const headers = [
      "사업자번호",
      "상호",
      "대표자",
      "업종",
      "상태분류",
      "납세자상태",
      "과세유형",
      "폐업일",
      "직전과세유형",
      "과세유형전환일",
      "실무검토의견",
    ];
    const rows = targetRows.map((r) => [
      r.formattedBNo,
      r.companyName || "-",
      r.representative || "-",
      r.sector || "-",
      r.statusBadge,
      r.bStt || "-",
      r.taxType || "-",
      formatYmd8(r.endDt),
      r.rbfTaxType || "-",
      formatYmd8(r.taxTypeChangeDt),
      r.advisoryNote,
    ]);

    const csvBody = [headers, ...rows]
      .map((row) => row.map((cell) => escapeCsvCell(cell)).join(","))
      .join("\r\n");

    // 한글 엑셀 깨짐 방지를 위한 UTF-8 BOM 추가 및 안드로이드 앱/웹 공용 다운로드 브릿지 사용
    const blob = new Blob(["\uFEFF" + csvBody], { type: "text/csv;charset=utf-8;" });
    const ymd = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const fileName = `마음데이타_거래처휴폐업검증_${filenameSuffix}_${ymd}.csv`;
    void saveOrDownloadBlob({
      blob,
      fileName,
      mimeType: "text/csv;charset=utf-8;",
    });
  };

  const handleDownloadCsv = () => {
    exportCsvRows(results, "전체");
  };

  const handleDownloadRiskCsv = () => {
    exportCsvRows(riskyResults, "위험주의");
  };

  const handleCopyRiskSummary = async () => {
    if (!summary || riskyResults.length === 0) return;

    const checkedLabel = checkedAt
      ? new Date(checkedAt).toLocaleString("ko-KR")
      : new Date().toLocaleString("ko-KR");

    const detailParts = [
      riskStats.closedCount > 0 ? `폐업 ${riskStats.closedCount}건` : null,
      riskStats.suspendedCount > 0 ? `휴업 ${riskStats.suspendedCount}건` : null,
      riskStats.simplifiedTaxCount > 0 ? `간이과세 ${riskStats.simplifiedTaxCount}건` : null,
      summary.invalidChecksumCount > 0 ? `번호오류 ${summary.invalidChecksumCount}건` : null,
    ].filter(Boolean);

    const bullets = riskyResults.map((r) => {
      const namePart = r.companyName || "상호 미등록";
      const closePart = r.endDt ? ` · 폐업일 ${formatYmd8(r.endDt)}` : "";
      const taxPart = r.taxType && r.statusLevel === "caution" ? ` (${r.taxType})` : "";
      return `• [${r.statusBadge}] ${r.formattedBNo} | ${namePart} | ${r.bStt || "-"}${taxPart}${closePart} — ${r.advisoryNote}`;
    });

    const summaryText = [
      `[마음데이타 거래처 휴·폐업 검증 위험 요약]`,
      `검증시각: ${checkedLabel}`,
      `조회결과: 총 ${summary.total}건 중 위험 ${summary.dangerCount}건 · 주의 ${summary.cautionCount}건 (정상 ${summary.safeCount}건)`,
      detailParts.length > 0 ? `세부현황: ${detailParts.join(" / ")}` : null,
      "",
      "확인 필요 거래처 목록:",
      ...bullets,
    ]
      .filter((line) => line !== null)
      .join("\n");

    try {
      await navigator.clipboard.writeText(summaryText);
      setCopiedRiskSummary(true);
      vibrateDevice(15);
      setTimeout(() => setCopiedRiskSummary(false), 2500);
    } catch {
      setErrorMsg("클립보드 복사에 실패했습니다. 위험·주의만 CSV 다운로드를 이용해 주세요.");
    }
  };

  const handleCopyTsvForExcel = async () => {
    if (results.length === 0) return;
    const headers = [
      "순번",
      "사업자등록번호",
      "상호명",
      "판정",
      "납세상태",
      "과세유형",
      "폐업일",
      "세무체크메모",
    ];
    const lines = [
      headers.map((cell) => escapeTsvCell(cell)).join("\t"),
      ...results.map((r) =>
        [
          r.inputOrder,
          r.formattedBNo,
          r.companyName || "-",
          r.statusBadge,
          r.bStt,
          r.taxType,
          r.endDt ? `${r.endDt.slice(0, 4)}-${r.endDt.slice(4, 6)}-${r.endDt.slice(6, 8)}` : "-",
          r.advisoryNote,
        ]
          .map((cell) => escapeTsvCell(cell))
          .join("\t")
      ),
    ];

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 2500);
    } catch {
      setErrorMsg("클립보드 복사에 실패했습니다. CSV 다운로드를 이용해 주세요.");
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "22px" }}>
      {/* 입력 카드 */}
      <div className="card" style={{ padding: "26px", border: "1px solid var(--color-border)" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "10px",
            marginBottom: "12px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div
              style={{
                width: "40px",
                height: "40px",
                borderRadius: "12px",
                backgroundColor: "var(--color-primary-light)",
                color: "var(--color-primary)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
                <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                <path d="m9 14 2 2 4-4" />
              </svg>
            </div>
            <div>
              <strong style={{ fontSize: "1.02rem", fontWeight: 800, color: "var(--color-text-main)", wordBreak: "keep-all" }}>
                거래처 사업자등록번호 일괄 입력 (최대 100건 동시 조회)
              </strong>
              <p style={{ fontSize: "0.82rem", color: "var(--color-text-desc)", margin: "4px 0 0 0", wordBreak: "keep-all" }}>
                엑셀 표에서 상호명과 번호 열을 통째로 복사해 붙여넣어도 사업자번호만 자동으로 추출합니다.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLoadSample}
            disabled={loading}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "7px 13px",
              borderRadius: "10px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-main)",
              color: "var(--color-primary)",
              fontSize: "0.8rem",
              fontWeight: 700,
              cursor: loading ? "not-allowed" : "pointer",
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
            </svg>
            예시 번호 6건으로 1초 체험하기
          </button>
        </div>

        {/* CSV / TXT / TSV 파일 드래그앤드롭 + 선택 업로드 */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!loading) setIsDragOver(true);
          }}
          onDragEnter={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!loading) setIsDragOver(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragOver(false);
          }}
          onDrop={handleDropFile}
          style={{
            marginBottom: "12px",
            padding: "14px 16px",
            borderRadius: "12px",
            border: isDragOver
              ? "2px dashed var(--color-primary)"
              : "1.5px dashed var(--color-border)",
            backgroundColor: isDragOver
              ? "var(--color-primary-light)"
              : "var(--bg-color-main)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "10px",
            transition: "border-color 0.15s ease, background-color 0.15s ease",
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.txt,.tsv,text/csv,text/plain,text/tab-separated-values"
            onChange={handleFileInputChange}
            disabled={loading}
            aria-label="CSV 또는 TXT 거래처 목록 파일 선택"
            style={{ display: "none" }}
          />
          <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0, flex: "1 1 240px" }}>
            <div
              style={{
                width: "40px",
                height: "40px",
                borderRadius: "12px",
                backgroundColor: "var(--color-primary-light)",
                color: "var(--color-primary)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
                <path d="M12 10v6" />
                <path d="m9.5 12.5 2.5-2.5 2.5 2.5" />
              </svg>
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: "0.84rem", fontWeight: 700, color: "var(--color-text-main)", wordBreak: "keep-all" }}>
                {isDragOver
                  ? "여기에 파일을 놓으면 사업자번호를 자동으로 추출합니다"
                  : "CSV · TXT · TSV 파일을 끌어다 놓거나 불러오세요"}
              </div>
              <div style={{ fontSize: "0.75rem", color: "var(--color-text-desc)", marginTop: "2px", wordBreak: "keep-all" }}>
                한글 엑셀(EUC-KR / UTF-8) CSV 자동 인식 · 최대 2MB · 중복 제외 상위 100건 추출
              </div>
              <div style={{ fontSize: "0.75rem", color: "var(--color-text-sub)", marginTop: "4px", wordBreak: "keep-all" }}>
                엑셀(.xlsx) 파일이거나 CSV 형식이 안 맞나요?{" "}
                <a
                  href="https://www.everyconv.com/ko/tool/excel-converter"
                  target="_blank"
                  rel="noopener"
                  style={{ color: "var(--color-primary)", fontWeight: 700, textDecoration: "none" }}
                >
                  엑셀 → CSV 무료 변환 (에브리콘브 · 서버 미전송) ↗
                </a>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => fileInputRef.current?.click()}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "8px 14px",
              borderRadius: "10px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
              color: "var(--color-text-main)",
              fontSize: "0.8rem",
              fontWeight: 700,
              cursor: loading ? "not-allowed" : "pointer",
              whiteSpace: "nowrap",
            }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="12" x2="12" y1="18" y2="12" />
              <line x1="9" x2="15" y1="15" y2="15" />
            </svg>
            CSV / TXT 파일 불러오기
          </button>
        </div>

        {uploadNotice && (
          <div
            role="status"
            style={{
              marginBottom: "12px",
              padding: "11px 14px",
              borderRadius: "10px",
              border: "1px solid rgba(49, 130, 246, 0.28)",
              backgroundColor: "var(--color-primary-light)",
              color: "var(--color-text-main)",
              fontSize: "0.82rem",
              lineHeight: 1.5,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "10px",
              flexWrap: "wrap",
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--color-primary)" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
                <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
                <polyline points="14 2 14 8 20 8" />
              </svg>
              <strong>{uploadNotice.fileName}</strong>에서 중복 제외{" "}
              <strong style={{ color: "var(--color-primary)" }}>{uploadNotice.extractedCount}건</strong>의
              사업자번호를 추출했습니다.
              {uploadNotice.truncated && (
                <span style={{ color: "var(--color-text-sub)" }}>
                  {" "}
                  (총 {uploadNotice.totalFound.toLocaleString("ko-KR")}건 중 1회 한도인 상위 100건만 입력됨)
                </span>
              )}
            </span>
            <button
              type="button"
              onClick={() => setUploadNotice(null)}
              aria-label="업로드 안내 닫기"
              style={{
                background: "none",
                border: "none",
                color: "var(--color-text-desc)",
                fontSize: "0.78rem",
                cursor: "pointer",
                padding: "2px 4px",
              }}
            >
              닫기
            </button>
          </div>
        )}

        <textarea
          value={rawInput}
          onChange={(e) => {
            setRawInput(e.target.value);
            if (uploadNotice) setUploadNotice(null);
          }}
          rows={7}
          placeholder={
            "예시 (줄바꿈·쉼표·탭·하이픈 유무 모두 자동 인식):\n124-81-00998\n(주)거래처상사\t220-81-62517\n1208147521, 131-86-27632"
          }
          style={{
            width: "100%",
            padding: "16px",
            borderRadius: "14px",
            border: "1.5px solid var(--color-border)",
            backgroundColor: "var(--bg-color-main)",
            color: "var(--color-text-main)",
            fontSize: "0.93rem",
            lineHeight: 1.6,
            fontFamily: "inherit",
            resize: "vertical",
            outline: "none",
            boxSizing: "border-box",
          }}
        />

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px",
            marginTop: "14px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px", fontSize: "0.84rem" }}>
            <span style={{ color: "var(--color-text-sub)", fontWeight: 700 }}>
              자동 인식된 사업자번호:{" "}
              <strong style={{ color: "var(--color-primary)" }}>{detectedBNos.length}건</strong> / 100건
            </span>
            {rawInput.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setRawInput("");
                  setResults([]);
                  setSummary(null);
                  setErrorMsg("");
                  setUploadNotice(null);
                }}
                style={{
                  background: "none",
                  border: "none",
                  color: "var(--color-text-desc)",
                  fontSize: "0.8rem",
                  cursor: "pointer",
                  textDecoration: "underline",
                }}
              >
                비우기
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={loading || detectedBNos.length === 0}
            onClick={() => runCheck(detectedBNos)}
            className="btn-primary"
            style={
              loading || detectedBNos.length === 0
                ? {
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "7px",
                    padding: "12px 26px",
                    borderRadius: "12px",
                    fontSize: "0.96rem",
                    fontWeight: 800,
                    backgroundColor: "var(--bg-color-main)",
                    color: "var(--color-text-sub)",
                    border: "1.5px solid var(--color-border)",
                    opacity: 1,
                    cursor: "not-allowed",
                  }
                : {
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "7px",
                    padding: "12px 26px",
                    borderRadius: "12px",
                    border: "1px solid transparent",
                    fontSize: "0.96rem",
                    fontWeight: 800,
                    cursor: "pointer",
                  }
            }
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            {loading
              ? "국세청 실시간 검증 중..."
              : `${detectedBNos.length > 0 ? `${detectedBNos.length}건 ` : ""}실시간 휴·폐업 일괄 검증`}
          </button>
        </div>

        {warningMsg && (
          <div
            role="status"
            style={{
              marginTop: "14px",
              padding: "12px 16px",
              borderRadius: "10px",
              backgroundColor: "var(--color-warning-bg)",
              border: "1px solid var(--color-warning-border)",
              color: "var(--color-warning-text)",
              fontSize: "0.85rem",
              fontWeight: 700,
              lineHeight: 1.5,
              wordBreak: "keep-all",
            }}
          >
            ⚠️ {warningMsg}
          </div>
        )}

        {errorMsg && (
          <div
            style={{
              marginTop: "14px",
              padding: "12px 16px",
              borderRadius: "10px",
              backgroundColor: "var(--color-danger-bg)",
              color: "var(--color-danger-text)",
              fontSize: "0.86rem",
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
              <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
              <path d="M12 9v4" />
              <path d="M12 17h.01" />
            </svg>
            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <span>{errorMsg}</span>
              {errorMsg.includes("CSV") && (
                <a
                  href="https://www.everyconv.com/ko/tool/excel-converter"
                  target="_blank"
                  rel="noopener"
                  style={{ color: "var(--color-primary)", fontWeight: 700, fontSize: "0.82rem", textDecoration: "underline" }}
                >
                  → 에브리콘브에서 엑셀(.xlsx)을 CSV로 1초 변환하기 ↗
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 검증 결과 요약 & 표 */}
      {summary && results.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          {/* 인쇄/PDF 전용 공식 세무 증빙 헤더 */}
          <div className="bulk-print-only-header">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: "12px" }}>
              <div>
                <div style={{ fontSize: "0.75rem", fontWeight: 800, color: "#1d4ed8" }}>
                  MAUMDATA B2B TAX &amp; RISK VERIFICATION REPORT
                </div>
                <h2 style={{ margin: "4px 0 0 0", fontSize: "1.35rem", fontWeight: 900 }}>
                  거래처 휴·폐업 및 과세유형 일괄 검증 증빙서
                </h2>
              </div>
              <div style={{ textAlign: "right", fontSize: "0.78rem", lineHeight: 1.5 }}>
                <div>검증 일시: {checkedAt ? new Date(checkedAt).toLocaleString("ko-KR") : new Date().toLocaleString("ko-KR")}</div>
                <div>총 {summary.total}건 (정상 {summary.safeCount} · 주의 {summary.cautionCount} · 위험 {summary.dangerCount})</div>
                <div>발행처: 마음데이타 (maumdata.com)</div>
              </div>
            </div>
          </div>

          {remainingQueueCount > 0 && (
            <div
              className="card bulk-print-hide"
              style={{
                padding: "14px 18px",
                border: "1.5px solid var(--color-info-border)",
                backgroundColor: "var(--color-info-bg)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "10px",
              }}
            >
              <div style={{ fontSize: "0.84rem", fontWeight: 700, color: "var(--color-info-text)" }}>
                총 {batchQueue.length}건 중 {batchCursor}건 검증 완료 · 잔여{" "}
                <strong>{remainingQueueCount}건</strong>이 대기 중입니다.
              </div>
              <button
                type="button"
                onClick={handleContinueNextBatch}
                disabled={loading}
                style={{
                  padding: "8px 14px",
                  borderRadius: "10px",
                  border: "none",
                  backgroundColor: "var(--color-primary)",
                  color: "#ffffff",
                  fontSize: "0.82rem",
                  fontWeight: 800,
                  cursor: loading ? "wait" : "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                {loading
                  ? "조회 중..."
                  : `⏭️ 다음 ${Math.min(MAX_BULK_COUNT, remainingQueueCount)}건 이어서 조회 (${batchCursor + 1}~${Math.min(batchQueue.length, batchCursor + MAX_BULK_COUNT)}번)`}
              </button>
            </div>
          )}

          {/* 4대 판정 요약 카드 */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
              gap: "12px",
            }}
          >
            <button
              type="button"
              onClick={() => setFilterTab("all")}
              className="card"
              style={{
                padding: "18px",
                textAlign: "left",
                cursor: "pointer",
                border:
                  filterTab === "all"
                    ? "2px solid var(--color-primary)"
                    : "1px solid var(--color-border)",
              }}
            >
              <div style={{ fontSize: "0.76rem", color: "var(--color-text-desc)", fontWeight: 700 }}>
                전체 조회 거래처
              </div>
              <div style={{ fontSize: "1.45rem", fontWeight: 850, color: "var(--color-text-main)", marginTop: "4px" }}>
                {summary.total}건
              </div>
            </button>

            <button
              type="button"
              onClick={() => setFilterTab("safe")}
              className="card"
              style={{
                padding: "18px",
                textAlign: "left",
                cursor: "pointer",
                border:
                  filterTab === "safe"
                    ? "2px solid var(--color-success-text)"
                    : "1px solid var(--color-border)",
              }}
            >
              <div style={{ fontSize: "0.76rem", color: "var(--color-success-text)", fontWeight: 800 }}>
                🟢 정상 (계속 · 일반과세)
              </div>
              <div style={{ fontSize: "1.45rem", fontWeight: 850, color: "var(--color-success-text)", marginTop: "4px" }}>
                {summary.safeCount}건
              </div>
            </button>

            <button
              type="button"
              onClick={() => setFilterTab("caution")}
              className="card"
              style={{
                padding: "18px",
                textAlign: "left",
                cursor: "pointer",
                border:
                  filterTab === "caution"
                    ? "2px solid var(--color-warning-text)"
                    : "1px solid var(--color-border)",
              }}
            >
              <div style={{ fontSize: "0.76rem", color: "var(--color-warning-text)", fontWeight: 800 }}>
                🟠 주의 (간이 · 면세 · 전환)
              </div>
              <div style={{ fontSize: "1.45rem", fontWeight: 850, color: "var(--color-warning-text)", marginTop: "4px" }}>
                {summary.cautionCount}건
              </div>
            </button>

            <button
              type="button"
              onClick={() => setFilterTab("danger")}
              className="card"
              style={{
                padding: "18px",
                textAlign: "left",
                cursor: "pointer",
                border:
                  filterTab === "danger"
                    ? "2px solid var(--color-danger-text)"
                    : "1px solid var(--color-border)",
              }}
            >
              <div style={{ fontSize: "0.76rem", color: "var(--color-danger-text)", fontWeight: 800 }}>
                🔴 위험 (폐업 · 휴업 · 오류)
              </div>
              <div style={{ fontSize: "1.45rem", fontWeight: 850, color: "var(--color-danger-text)", marginTop: "4px" }}>
                {summary.dangerCount}건
              </div>
            </button>
          </div>

          {/* 위험·주의 거래처 감지 시 맥락형 실무 대응 CTA 배너 */}
          {riskStats.hasAnyRisk && (
            <div
              role="region"
              aria-label="감지된 거래처 세무·계약 리스크 대응 가이드"
              className="card"
              style={{
                padding: "20px 22px",
                border:
                  riskStats.closedOrSuspendedCount > 0
                    ? "1.5px solid rgba(220, 38, 38, 0.35)"
                    : "1.5px solid rgba(217, 119, 6, 0.35)",
                backgroundColor:
                  riskStats.closedOrSuspendedCount > 0
                    ? "var(--color-danger-bg)"
                    : "var(--color-warning-bg)",
                display: "flex",
                flexDirection: "column",
                gap: "12px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "10px", flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 320px", minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: "0.95rem",
                      fontWeight: 850,
                      color:
                        riskStats.closedOrSuspendedCount > 0
                          ? "var(--color-danger-text)"
                          : "var(--color-warning-text)",
                      marginBottom: "6px",
                      wordBreak: "keep-all",
                    }}
                  >
                    {riskStats.closedOrSuspendedCount > 0
                      ? `🚨 휴·폐업 거래처 ${riskStats.closedOrSuspendedCount}건 감지 (${[
                          riskStats.closedCount > 0 ? `폐업 ${riskStats.closedCount}건` : null,
                          riskStats.suspendedCount > 0 ? `휴업 ${riskStats.suspendedCount}건` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}) — 매입세액 불공제 주의`
                      : `⚠️ 간이과세자 거래처 ${riskStats.simplifiedTaxCount}건 감지 — 세금계산서 발급 가능 여부 확인`}
                  </div>
                  <p
                    style={{
                      fontSize: "0.84rem",
                      color: "var(--color-text-sub)",
                      lineHeight: 1.6,
                      margin: 0,
                      wordBreak: "keep-all",
                    }}
                  >
                    {riskStats.closedOrSuspendedCount > 0 ? (
                      <>
                        폐업일 이후 수취한 세금계산서는 부가가치세 <strong>매입세액 공제가 부인</strong>되고 가산세가 부과될 수 있습니다. 대금 송금을 보류하고 미수금 회수나 계약 해지 통지가 필요하다면 공식 문서로 기록을 남겨 두세요.
                        {riskStats.simplifiedTaxCount > 0 && (
                          <>
                            {" "}
                            함께 확인된 간이과세자 <strong>{riskStats.simplifiedTaxCount}건</strong>도 세금계산서 발급 가능 대상인지 구분해 정산하시기 바랍니다.
                          </>
                        )}
                      </>
                    ) : (
                      <>
                        간이과세자는 매출 규모에 따라 세금계산서 발급 가능 사업자와 발급 불가 사업자로 나뉩니다.{" "}
                        {riskStats.simplifiedCannotIssueCount > 0
                          ? `이번 조회에서 발급 제한이 의심되는 간이과세자 ${riskStats.simplifiedCannotIssueCount}건이 확인되었으므로, 정산 전 영수증·거래명세서 또는 카드·현금영수증 적격증빙 처리 가능 여부를 꼭 점검하세요.`
                          : "표의 과세유형 세부 문구와 전환일자를 확인한 뒤 세금계산서 수취 및 부가세 정산을 진행하세요."}
                      </>
                    )}
                  </p>
                </div>

                {riskStats.closedOrSuspendedCount > 0 && filterTab !== "danger" && (
                  <button
                    type="button"
                    onClick={() => setFilterTab("danger")}
                    style={{
                      padding: "6px 12px",
                      borderRadius: "8px",
                      border: "1px solid rgba(220, 38, 38, 0.35)",
                      backgroundColor: "var(--bg-color-card)",
                      color: "var(--color-danger-text)",
                      fontSize: "0.78rem",
                      fontWeight: 700,
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    위험 {summary.dangerCount}건만 필터링
                  </button>
                )}
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                {riskStats.closedOrSuspendedCount > 0 ? (
                  <>
                    <Link
                      href="/form/generic_certification_of_contents"
                      prefetch={false}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        padding: "9px 14px",
                        borderRadius: "10px",
                        backgroundColor: "var(--bg-color-card)",
                        border: "1px solid rgba(220, 38, 38, 0.3)",
                        color: "var(--color-text-main)",
                        fontSize: "0.82rem",
                        fontWeight: 800,
                        textDecoration: "none",
                      }}
                    >
                      📄 내용증명(대금청구·계약해지) 무료 작성 ➔
                    </Link>
                    <Link
                      href="/partners?type=closure_alert"
                      prefetch={false}
                      rel="nofollow"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        padding: "9px 14px",
                        borderRadius: "10px",
                        backgroundColor: "var(--color-primary)",
                        color: "#ffffff",
                        fontSize: "0.82rem",
                        fontWeight: 800,
                        textDecoration: "none",
                      }}
                    >
                      🔔 거래처 휴·폐업 정기 모니터링 · B2B 제휴 문의 ➔
                    </Link>
                  </>
                ) : (
                  <>
                    <Link
                      href="/form/generic_gov_transaction_statement"
                      prefetch={false}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        padding: "9px 14px",
                        borderRadius: "10px",
                        backgroundColor: "var(--bg-color-card)",
                        border: "1px solid rgba(217, 119, 6, 0.35)",
                        color: "var(--color-text-main)",
                        fontSize: "0.82rem",
                        fontWeight: 800,
                        textDecoration: "none",
                      }}
                    >
                      🧾 거래명세서 무료 작성 ➔
                    </Link>
                    <Link
                      href="/form/generic_receipt"
                      prefetch={false}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        padding: "9px 14px",
                        borderRadius: "10px",
                        backgroundColor: "var(--bg-color-card)",
                        border: "1px solid var(--color-border)",
                        color: "var(--color-text-main)",
                        fontSize: "0.82rem",
                        fontWeight: 700,
                        textDecoration: "none",
                      }}
                    >
                      📄 영수증 양식 작성 ➔
                    </Link>
                    <Link
                      href="/partners?type=closure_alert"
                      prefetch={false}
                      rel="nofollow"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        padding: "9px 14px",
                        borderRadius: "10px",
                        backgroundColor: "var(--color-primary)",
                        color: "#ffffff",
                        fontSize: "0.82rem",
                        fontWeight: 800,
                        textDecoration: "none",
                      }}
                    >
                      🔔 과세전환 · 휴폐업 자동 알림 신청 ➔
                    </Link>
                  </>
                )}
              </div>
            </div>
          )}

          {/* 액션 툴바 (엑셀 CSV 다운로드 / 클립보드 복사) */}
          <div
            className="card"
            style={{
              padding: "14px 18px",
              border: "1px solid var(--color-border)",
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "10px",
            }}
          >
            <div style={{ fontSize: "0.82rem", color: "var(--color-text-desc)" }}>
              {checkedAt && (
                <span>
                  국세청 실시간 검증 시각: <strong>{new Date(checkedAt).toLocaleString("ko-KR")}</strong>
                </span>
              )}
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              {summary.dangerCount + summary.cautionCount > 0 && (
                <>
                  <button
                    type="button"
                    onClick={handleCopyRiskSummary}
                    style={{
                      padding: "8px 14px",
                      borderRadius: "10px",
                      border: "1px solid rgba(217, 119, 6, 0.4)",
                      backgroundColor: "var(--color-warning-bg)",
                      color: "var(--color-warning-text)",
                      fontSize: "0.82rem",
                      fontWeight: 800,
                      cursor: "pointer",
                    }}
                  >
                    {copiedRiskSummary ? "✅ 위험 요약 복사 완료 (슬랙·메일 붙여넣기)" : "📋 위험 요약 복사"}
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadRiskCsv}
                    style={{
                      padding: "8px 14px",
                      borderRadius: "10px",
                      border: "1px solid rgba(220, 38, 38, 0.4)",
                      backgroundColor: "var(--color-danger-bg)",
                      color: "var(--color-danger-text)",
                      fontSize: "0.82rem",
                      fontWeight: 800,
                      cursor: "pointer",
                    }}
                  >
                    🚨 위험·주의만 CSV ({summary.dangerCount + summary.cautionCount}건)
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={handleCopyTsvForExcel}
                style={{
                  padding: "8px 14px",
                  borderRadius: "10px",
                  border: "1px solid var(--color-border)",
                  backgroundColor: "var(--bg-color-main)",
                  color: "var(--color-text-main)",
                  fontSize: "0.82rem",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {copiedNotice ? "✅ 복사 완료 (엑셀에 Ctrl+V 하세요)" : "📋 표 복사 (엑셀 붙여넣기용)"}
              </button>

              <button
                type="button"
                onClick={() => setPinRiskTop((v) => !v)}
                style={{
                  padding: "8px 12px",
                  borderRadius: "10px",
                  border: pinRiskTop ? "1px solid var(--color-danger-border)" : "1px solid var(--color-border)",
                  backgroundColor: pinRiskTop ? "var(--color-danger-bg)" : "var(--bg-color-main)",
                  color: pinRiskTop ? "var(--color-danger-text)" : "var(--color-text-sub)",
                  fontSize: "0.8rem",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {pinRiskTop ? "📌 위험 상단고정 ON" : "위험 상단고정 OFF"}
              </button>

              <button
                type="button"
                onClick={handleSaveToWatchlist}
                style={{
                  padding: "8px 13px",
                  borderRadius: "10px",
                  border: watchlistSavedFlash
                    ? "1px solid var(--color-success-border)"
                    : "1px solid var(--color-info-border)",
                  backgroundColor: watchlistSavedFlash
                    ? "var(--color-success-bg)"
                    : "var(--color-info-bg)",
                  color: watchlistSavedFlash
                    ? "var(--color-success-text)"
                    : "var(--color-info-text)",
                  fontSize: "0.8rem",
                  fontWeight: 800,
                  cursor: "pointer",
                  transition: "all 0.2s ease",
                }}
              >
                {watchlistSavedFlash
                  ? `✓ 워치리스트 저장 완료 (총 ${watchlist.length}개사)`
                  : `⭐ 워치리스트 저장 (${results.length}건)`}
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                style={{
                  padding: "8px 13px",
                  borderRadius: "10px",
                  border: "1px solid var(--color-border)",
                  backgroundColor: "var(--bg-color-card)",
                  color: "var(--color-text-main)",
                  fontSize: "0.8rem",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                🖨️ 증빙 리포트 PDF/인쇄
              </button>

              <button
                type="button"
                onClick={handleDownloadCsv}
                style={{
                  padding: "8px 14px",
                  borderRadius: "10px",
                  border: "1px solid rgba(5, 150, 105, 0.35)",
                  backgroundColor: "var(--color-success-bg)",
                  color: "var(--color-success-text)",
                  fontSize: "0.82rem",
                  fontWeight: 800,
                  cursor: "pointer",
                }}
              >
                📥 전체 결과 CSV
              </button>
            </div>
          </div>

          {/* 상세 결과 표 */}
          <div
            className="card card-flush"
            style={{
              border: "1px solid var(--color-border)",
              overflowX: "auto",
              padding: 0,
            }}
          >
            <div className="bulk-mobile-scroll-hint" aria-hidden="true">
              ← 표를 좌우로 밀어 과세유형 · 실무 체크를 확인하세요 →
            </div>
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                fontSize: "0.86rem",
                minWidth: "740px",
              }}
            >
              <thead>
                <tr
                  style={{
                    backgroundColor: "var(--bg-color-main)",
                    borderBottom: "1px solid var(--color-border)",
                    color: "var(--color-text-desc)",
                    textAlign: "left",
                  }}
                >
                  <th style={{ padding: "12px 14px", fontWeight: 800, width: "52px" }}>#</th>
                  <th style={{ padding: "12px 14px", fontWeight: 800 }}>사업자등록번호</th>
                  <th style={{ padding: "12px 14px", fontWeight: 800 }}>상호명 · 대표자</th>
                  <th style={{ padding: "12px 14px", fontWeight: 800 }}>판정 결과</th>
                  <th style={{ padding: "12px 14px", fontWeight: 800 }}>국세청 과세유형</th>
                  <th style={{ padding: "12px 14px", fontWeight: 800 }}>세금계산서 실무 체크</th>
                </tr>
              </thead>
              <tbody>
                {filteredResults.map((row) => {
                  const badgeStyle =
                    row.statusLevel === "safe"
                      ? { bg: "var(--color-success-bg)", color: "var(--color-success-text)" }
                      : row.statusLevel === "caution"
                        ? { bg: "var(--color-warning-bg)", color: "var(--color-warning-text)" }
                        : { bg: "var(--color-danger-bg)", color: "var(--color-danger-text)" };

                  return (
                    <tr
                      key={row.bNo}
                      style={{
                        borderBottom: "1px solid var(--color-border)",
                        backgroundColor:
                          row.statusLevel === "danger"
                            ? "rgba(239, 68, 68, 0.03)"
                            : "transparent",
                      }}
                    >
                      <td style={{ padding: "13px 14px", color: "var(--color-text-desc)", fontWeight: 700 }}>
                        {row.inputOrder}
                      </td>
                      <td style={{ padding: "13px 14px", fontFamily: "monospace", fontWeight: 700, whiteSpace: "nowrap" }}>
                        {row.checksumValid ? (
                          <Link
                            href={`/biz/${row.bNo}`}
                            prefetch={false}
                            style={{ color: "var(--color-primary)", textDecoration: "none", whiteSpace: "nowrap" }}
                          >
                            {row.formattedBNo} ↗
                          </Link>
                        ) : (
                          <span style={{ color: "var(--color-danger-text)", whiteSpace: "nowrap" }}>{row.formattedBNo}</span>
                        )}
                      </td>
                      <td style={{ padding: "13px 14px", minWidth: "120px", wordBreak: "keep-all" }}>
                        {row.companyName ? (
                          <div>
                            <Link
                              href={`/biz/${row.bNo}`}
                              prefetch={false}
                              style={{
                                fontWeight: 800,
                                color: "var(--color-text-main)",
                                textDecoration: "none",
                              }}
                            >
                              {row.companyName}
                            </Link>
                            {row.representative && (
                              <>
                                {" "}
                                <span
                                  style={{
                                    fontSize: "0.77rem",
                                    color: "var(--color-text-desc)",
                                    marginLeft: "4px",
                                  }}
                                >
                                  ({row.representative})
                                </span>
                              </>
                            )}
                          </div>
                        ) : row.checksumValid ? (
                          <Link
                            href={`/biz/${row.bNo}`}
                            prefetch={false}
                            style={{
                              fontSize: "0.8rem",
                              color: "var(--color-text-desc)",
                              textDecoration: "underline",
                            }}
                          >
                            상세 기업분석 열기 ↗
                          </Link>
                        ) : (
                          <span style={{ color: "var(--color-text-desc)" }}>-</span>
                        )}
                      </td>
                      <td style={{ padding: "13px 14px" }}>
                        <span
                          style={{
                            display: "inline-block",
                            padding: "4px 9px",
                            borderRadius: "999px",
                            backgroundColor: badgeStyle.bg,
                            color: badgeStyle.color,
                            fontWeight: 800,
                            fontSize: "0.77rem",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {row.statusBadge}
                        </span>
                      </td>
                      <td style={{ padding: "13px 14px", color: "var(--color-text-sub)", fontWeight: 600 }}>
                        {row.taxType || "-"}
                      </td>
                      <td style={{ padding: "13px 14px", color: "var(--color-text-desc)", fontSize: "0.8rem" }}>
                        {row.advisoryNote}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 내 관심 거래처 워치리스트 & 정기 변동 추적 패널 */}
      {watchlist.length > 0 && (
        <section
          className="card bulk-print-hide"
          aria-label="내 관심 거래처 워치리스트"
          style={{
            marginTop: "24px",
            padding: "22px",
            border: "1px solid var(--color-border)",
            backgroundColor: "var(--bg-color-card)",
            display: "flex",
            flexDirection: "column",
            gap: "14px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
            <div>
              <h2 style={{ margin: 0, fontSize: "1.08rem", fontWeight: 850, color: "var(--color-text-main)" }}>
                📌 내 관심 거래처 워치리스트 ({watchlist.length}개사)
              </h2>
              <p style={{ margin: "4px 0 0 0", fontSize: "0.8rem", color: "var(--color-text-desc)" }}>
                저장된 거래처의 휴·폐업 및 과세유형 변동을 원클릭으로 재검증합니다.
              </p>
            </div>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => void handleRecheckWatchlist()}
                disabled={watchlistLoading}
                style={{
                  padding: "8px 14px",
                  borderRadius: "10px",
                  border: "none",
                  backgroundColor: "var(--color-primary)",
                  color: "#ffffff",
                  fontSize: "0.81rem",
                  fontWeight: 800,
                  cursor: watchlistLoading ? "wait" : "pointer",
                }}
              >
                {watchlistLoading ? "재검증 중..." : "🔄 전체 최신 상태 재검증"}
              </button>
              <Link
                href="/workspace"
                prefetch={false}
                style={{
                  padding: "8px 13px",
                  borderRadius: "10px",
                  border: "1px solid var(--color-border)",
                  backgroundColor: "var(--bg-color-main)",
                  color: "var(--color-text-main)",
                  fontSize: "0.81rem",
                  fontWeight: 700,
                  textDecoration: "none",
                }}
              >
                기업 관리 센터 ➔
              </Link>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))", gap: "10px" }}>
            {watchlist.slice(0, 12).map((item) => (
              <div
                key={item.bNo}
                style={{
                  padding: "12px 14px",
                  borderRadius: "12px",
                  border: item.statusChanged
                    ? "1.5px solid var(--color-danger-border)"
                    : "1px solid var(--color-border)",
                  backgroundColor: "var(--bg-color-main)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: "10px",
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                    <Link
                      href={`/biz/${item.bNo}`}
                      prefetch={false}
                      style={{ fontSize: "0.88rem", fontWeight: 800, color: "var(--color-text-main)", textDecoration: "none" }}
                    >
                      {item.companyName}
                    </Link>
                    {item.statusChanged && (
                      <span
                        style={{
                          fontSize: "0.66rem",
                          fontWeight: 800,
                          padding: "1px 6px",
                          borderRadius: "999px",
                          backgroundColor: "var(--color-danger-bg)",
                          color: "var(--color-danger-text)",
                        }}
                      >
                        변동 감지
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "var(--color-text-desc)", marginTop: "3px" }}>
                    {formatBizNo10(item.bNo)} · {item.bStt} ({item.taxType})
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setWatchlist(removeWatchlistEntry(item.bNo))}
                  aria-label={`${item.companyName} 워치리스트에서 제거`}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "var(--color-text-desc)",
                    cursor: "pointer",
                    fontSize: "0.9rem",
                    padding: "2px 4px",
                  }}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
          {watchlist.length > 12 && (
            <div style={{ fontSize: "0.76rem", color: "var(--color-text-desc)", textAlign: "right" }}>
              외 {watchlist.length - 12}개사 저장됨 (재검증 시 상위 100건까지 자동 확인)
            </div>
          )}
        </section>
      )}
    </div>
  );
}
