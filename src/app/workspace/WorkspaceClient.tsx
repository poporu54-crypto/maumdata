"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ContractUser,
  getContractAuthHeaders,
  setLoggedInUser,
} from "@/lib/contractStorage";
import { showAppToast, vibrateDevice } from "@/lib/appBridge";
import type {
  BusinessCustomProfile,
  BusinessVerificationRequest,
  CoverThemeId,
  HiringStatus,
  OwnedBusinessSummary,
} from "@/lib/businessOwnerDb";
import {
  COVER_THEMES,
  PRESET_CULTURE_TAGS,
  computeProfileChecklist,
  formatBNoDisplay,
  type WorkspaceContractSummary,
} from "./workspaceShared";
import WorkspaceLandingShowcase from "./WorkspaceLandingShowcase";
import ExecutiveOfficeBanner from "./ExecutiveOfficeBanner";
import ExecutiveOfficeSideboard from "./ExecutiveOfficeSideboard";
import { saveMyCompanyProfile } from "@/lib/myCompanyProfile";
import { loadWatchlist, type WatchlistEntry } from "@/lib/watchlistStore";

type WorkspaceTab = "overview" | "verify" | "studio";

interface AutofillPreview {
  found: boolean;
  bNo?: string;
  formattedBNo?: string;
  companyName?: string;
  representative?: string;
  address?: string;
  sector?: string;
  bizType?: string;
  bStt?: string;
  bSttCd?: string;
  error?: string;
}

interface OfficialCompanySummary {
  bNo: string;
  companyName: string;
  ceoName: string;
  startDt: string;
  address: string;
  sector: string;
  bizType: string;
  bStt: string;
  bSttCd: string;
  homepage: string;
  telNo: string;
  listingStatus: string;
  hasFinancialHistory: boolean;
  hasValuation: boolean;
}

const EMPTY_CONTRACT_SUMMARY: WorkspaceContractSummary = {
  total: 0,
  completed: 0,
  pending: 0,
  recent: [],
};

async function resizeLogoToDataUrl(file: File): Promise<string> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    throw new Error("PNG, JPEG, WEBP 이미지 파일만 업로드할 수 있습니다.");
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error("원본 로고 파일 크기는 5MB 이하여야 합니다.");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("이미지를 읽을 수 없습니다."));
      el.src = objectUrl;
    });

    const maxSide = 256;
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height, 1));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("브라우저 이미지 변환을 초기화하지 못했습니다.");

    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // 투명 배경 유지를 위해 WebP -> PNG 순으로 250KB(dataURL ~330,000자) 이하 최적화
    let dataUrl = canvas.toDataURL("image/webp", 0.88);
    if (!dataUrl.startsWith("data:image/webp")) {
      dataUrl = canvas.toDataURL("image/png");
    }
    if (dataUrl.length > 330_000) {
      dataUrl = canvas.toDataURL("image/webp", 0.72);
    }
    if (dataUrl.length > 330_000) {
      dataUrl = canvas.toDataURL("image/jpeg", 0.8);
    }
    if (dataUrl.length > 340_000) {
      throw new Error("압축 후에도 이미지 크기가 250KB를 초과합니다. 더 단순한 로고 이미지를 사용해 주세요.");
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function optimizeProofImageToWebp(
  file: File,
  bNoHint: string
): Promise<{ file: File; compressed: boolean; originalKb: number; finalKb: number }> {
  const originalKb = Math.max(1, Math.round(file.size / 1024));
  if (file.type === "application/pdf" || file.type === "image/avif") {
    return { file, compressed: false, originalKb, finalKb: originalKb };
  }

  const cleanBNo = bNoHint.replace(/[^0-9]/g, "").slice(0, 10);
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("이미지를 읽을 수 없습니다."));
      el.src = objectUrl;
    });

    const maxSide = 1800;
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height, 1));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return { file, compressed: false, originalKb, finalKb: originalKb };
    }

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const webpBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((blob) => resolve(blob), "image/webp", 0.84)
    );

    if (
      webpBlob &&
      webpBlob.size > 0 &&
      webpBlob.type === "image/webp" &&
      (webpBlob.size < file.size || file.type === "image/png" || file.type === "image/jpeg")
    ) {
      const optimized = new File([webpBlob], `${cleanBNo || "proof"}.webp`, {
        type: "image/webp",
      });
      return {
        file: optimized,
        compressed: true,
        originalKb,
        finalKb: Math.max(1, Math.round(optimized.size / 1024)),
      };
    }

    return { file, compressed: false, originalKb, finalKb: originalKb };
  } catch {
    return { file, compressed: false, originalKb, finalKb: originalKb };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export default function WorkspaceClient() {
  const searchParams = useSearchParams();
  const claimParam = useMemo(() => {
    const raw =
      searchParams.get("claim") ||
      searchParams.get("b_no") ||
      searchParams.get("bNo") ||
      "";
    const digits = raw.replace(/[^0-9]/g, "");
    return digits.length === 10 ? digits : "";
  }, [searchParams]);

  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<ContractUser | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [ownedBusinesses, setOwnedBusinesses] = useState<OwnedBusinessSummary[]>([]);
  const [requests, setRequests] = useState<BusinessVerificationRequest[]>([]);
  const [contractSummary, setContractSummary] =
    useState<WorkspaceContractSummary>(EMPTY_CONTRACT_SUMMARY);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("overview");
  const [watchlistPreview, setWatchlistPreview] = useState<WatchlistEntry[]>([]);

  useEffect(() => {
    setWatchlistPreview(loadWatchlist());
  }, []);
  const initialClaimHandledRef = useRef(false);

  // Tab 2: 기업 공식 인증 신청 상태
  const [verifyBNo, setVerifyBNo] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const [autofillPreview, setAutofillPreview] = useState<AutofillPreview | null>(null);
  const [submittedCeoName, setSubmittedCeoName] = useState("");
  const [submittedStartDt, setSubmittedStartDt] = useState("");
  const [applicantName, setApplicantName] = useState("");
  const [applicantRole, setApplicantRole] = useState("");
  const [applicantPhone, setApplicantPhone] = useState("");
  const [verifyNote, setVerifyNote] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofOptimizeInfo, setProofOptimizeInfo] = useState("");
  const [verifySubmitting, setVerifySubmitting] = useState(false);
  const [verifyError, setVerifyError] = useState("");
  const [verifySuccessMsg, setVerifySuccessMsg] = useState("");

  // Tab 3: 기업 프로필 꾸미기 & 재무 비공개 스튜디오 상태
  const [selectedBNo, setSelectedBNo] = useState<string>("");
  const [studioLoading, setStudioLoading] = useState(false);
  const [studioSaving, setStudioSaving] = useState(false);
  const [studioError, setStudioError] = useState("");
  const [studioSavedMsg, setStudioSavedMsg] = useState("");
  const [officialInfo, setOfficialInfo] = useState<OfficialCompanySummary | null>(null);

  const [coverTheme, setCoverTheme] = useState<CoverThemeId>("executive-navy");
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [tagline, setTagline] = useState("");
  const [customIntro, setCustomIntro] = useState("");
  const [cultureTags, setCultureTags] = useState<string[]>([]);
  const [newTagInput, setNewTagInput] = useState("");
  const [officialPhone, setOfficialPhone] = useState("");
  const [officialWebsite, setOfficialWebsite] = useState("");
  const [hiringStatus, setHiringStatus] = useState<HiringStatus>("NONE");
  const [hiringHeadline, setHiringHeadline] = useState("");
  const [hiringUrl, setHiringUrl] = useState("");
  const [hideSalary, setHideSalary] = useState(false);
  const [hideFinancials, setHideFinancials] = useState(false);
  const [hideValuation, setHideValuation] = useState(false);

  const handleLookupCompany = useCallback(async (rawBNo: string) => {
    const clean = rawBNo.replace(/[^0-9]/g, "");
    if (clean.length !== 10) {
      setAutofillPreview({
        found: false,
        error: "사업자등록번호 10자리를 정확히 입력해 주세요.",
      });
      return;
    }

    setPreviewLoading(true);
    setAutofillPreview(null);
    try {
      const res = await fetch(`/api/biz/${clean}/autofill`, { cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as AutofillPreview;
      setAutofillPreview(data);
    } catch {
      setAutofillPreview({
        found: false,
        error: "기업 조회 중 네트워크 오류가 발생했습니다.",
      });
    } finally {
      setPreviewLoading(false);
    }
  }, []);

  const loadWorkspaceOverview = useCallback(async () => {
    const ovRes = await fetch("/api/workspace/overview", {
      headers: getContractAuthHeaders(),
      cache: "no-store",
    });
    if (!ovRes.ok) {
      return null;
    }
    const ovData = await ovRes.json().catch(() => null);
    if (!ovData?.authenticated) return null;

    const owned: OwnedBusinessSummary[] = Array.isArray(ovData.ownedBusinesses)
      ? ovData.ownedBusinesses
      : [];
    const reqs: BusinessVerificationRequest[] = Array.isArray(ovData.requests)
      ? ovData.requests
      : [];

    setIsAdmin(Boolean(ovData.isAdmin));
    setOwnedBusinesses(owned);
    setRequests(reqs);
    if (ovData.contractSummary && typeof ovData.contractSummary === "object") {
      setContractSummary({
        total: Number(ovData.contractSummary.total) || 0,
        completed: Number(ovData.contractSummary.completed) || 0,
        pending: Number(ovData.contractSummary.pending) || 0,
        recent: Array.isArray(ovData.contractSummary.recent)
          ? ovData.contractSummary.recent
          : [],
      });
    } else {
      setContractSummary(EMPTY_CONTRACT_SUMMARY);
    }

    setSelectedBNo((prev) => {
      if (prev && owned.some((b) => b.bNo === prev)) return prev;
      return owned[0]?.bNo || "";
    });

    return { owned, reqs };
  }, []);

  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      setLoading(true);
      try {
        const oauthLogin = searchParams.get("oauth_login");
        const oauthSession = searchParams.get("oauth_session");

        if (oauthSession) {
          const exRes = await fetch("/api/auth/session", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "exchange_oauth",
              oauthToken: oauthSession,
            }),
          });
          const exData = await exRes.json().catch(() => ({}));
          if (exRes.ok && exData.success && exData.user?.id) {
            setLoggedInUser(exData.user);
          }
        }

        if ((oauthLogin === "1" || oauthSession) && typeof window !== "undefined") {
          const nextUrl = claimParam ? `/workspace?claim=${claimParam}` : "/workspace";
          window.history.replaceState({}, "", nextUrl);
        }

        const sessRes = await fetch("/api/auth/session", {
          headers: getContractAuthHeaders(),
          cache: "no-store",
        });
        const sessData = await sessRes.json().catch(() => ({}));

        if (cancelled) return;

        if (!sessRes.ok || !sessData.authenticated || !sessData.user?.id) {
          setLoggedInUser(null);
          setCurrentUser(null);
          setIsAdmin(false);
          setOwnedBusinesses([]);
          setRequests([]);
          setContractSummary(EMPTY_CONTRACT_SUMMARY);
          return;
        }

        setLoggedInUser(sessData.user);
        setCurrentUser(sessData.user);
        setIsAdmin(Boolean(sessData.isAdmin));
        setApplicantName((prev) => prev || sessData.user.name || "");

        const ov = await loadWorkspaceOverview();
        if (cancelled) return;

        if (claimParam && !initialClaimHandledRef.current) {
          initialClaimHandledRef.current = true;
          const alreadyOwned = ov?.owned.some((b) => b.bNo === claimParam);
          if (alreadyOwned) {
            setSelectedBNo(claimParam);
            setActiveTab("studio");
          } else {
            setVerifyBNo(claimParam);
            setActiveTab("verify");
            handleLookupCompany(claimParam);
          }
        }
      } catch (err) {
        console.warn("[Workspace] Failed to bootstrap:", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    bootstrap();
    return () => {
      cancelled = true;
    };
  }, [claimParam, handleLookupCompany, loadWorkspaceOverview, searchParams]);

  // Tab 3 선택 기업 변경 시 상세 프로필 로드
  useEffect(() => {
    if (!currentUser || !selectedBNo) {
      setOfficialInfo(null);
      return;
    }

    let cancelled = false;
    const loadCompanyProfile = async () => {
      setStudioLoading(true);
      setStudioError("");
      setStudioSavedMsg("");
      try {
        const res = await fetch(`/api/workspace/company/${selectedBNo}`, {
          headers: getContractAuthHeaders(),
          cache: "no-store",
        });
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok || !data.success) {
          setStudioError(data.error || "기업 프로필을 불러오지 못했습니다.");
          return;
        }

        setOfficialInfo(data.official || null);
        const p: BusinessCustomProfile | null = data.profile || null;
        setCoverTheme(p?.coverTheme || "executive-navy");
        setLogoDataUrl(p?.logoDataUrl || null);
        setTagline(p?.tagline || "");
        setCustomIntro(p?.customIntro || "");
        setCultureTags(Array.isArray(p?.cultureTags) ? p.cultureTags : []);
        setOfficialPhone(p?.officialPhone || data.official?.telNo || "");
        setOfficialWebsite(p?.officialWebsite || data.official?.homepage || "");
        setHiringStatus(p?.hiringStatus || "NONE");
        setHiringHeadline(p?.hiringHeadline || "");
        setHiringUrl(p?.hiringUrl || "");
        setHideSalary(Boolean(p?.hideSalary));
        setHideFinancials(Boolean(p?.hideFinancials));
        setHideValuation(Boolean(p?.hideValuation));
      } catch {
        if (!cancelled) {
          setStudioError("기업 프로필 정보를 불러오는 중 네트워크 오류가 발생했습니다.");
        }
      } finally {
        if (!cancelled) setStudioLoading(false);
      }
    };

    loadCompanyProfile();
    return () => {
      cancelled = true;
    };
  }, [currentUser, selectedBNo]);

  const handleLogout = async () => {
    vibrateDevice(20);
    try {
      await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
    } catch {
      // ignore
    }
    setLoggedInUser(null);
    setCurrentUser(null);
    setIsAdmin(false);
    setOwnedBusinesses([]);
    setRequests([]);
    setContractSummary(EMPTY_CONTRACT_SUMMARY);
    showAppToast("로그아웃되었습니다.");
  };

  const handleProofFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setVerifyError("");
    setProofOptimizeInfo("");
    const file = e.target.files?.[0] || null;
    if (!file) {
      setProofFile(null);
      return;
    }
    const allowed = [
      "image/png",
      "image/jpeg",
      "image/webp",
      "image/avif",
      "application/pdf",
    ];
    if (!allowed.includes(file.type)) {
      setVerifyError("증빙 서류는 PNG, JPEG, WEBP, AVIF 또는 PDF 형식만 첨부할 수 있습니다.");
      e.target.value = "";
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setVerifyError("원본 파일 크기는 최대 12MB 이하만 선택할 수 있습니다.");
      e.target.value = "";
      return;
    }

    const optimized = await optimizeProofImageToWebp(file, verifyBNo);
    if (optimized.file.size > 5 * 1024 * 1024) {
      setVerifyError("압축 후에도 파일 크기가 5MB를 초과합니다. 해상도를 낮춰 다시 시도해 주세요.");
      e.target.value = "";
      return;
    }

    setProofFile(optimized.file);
    if (optimized.compressed) {
      setProofOptimizeInfo(
        `WebP 자동 경량화 (${optimized.originalKb.toLocaleString()}KB → ${optimized.finalKb.toLocaleString()}KB)`
      );
    }
  };

  const handleSubmitVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyError("");
    setVerifySuccessMsg("");

    const cleanBNo = verifyBNo.replace(/[^0-9]/g, "");
    const cleanCeoName = submittedCeoName.trim();
    const cleanStartDt = submittedStartDt.replace(/[^0-9]/g, "");

    if (cleanBNo.length !== 10) {
      setVerifyError("사업자등록번호 10자리를 정확히 입력해 주세요.");
      return;
    }
    if (cleanStartDt.length > 0 && cleanStartDt.length !== 8) {
      setVerifyError("개업일자를 입력하실 경우 8자리(예: 20200101)를 정확히 입력해 주세요.");
      return;
    }
    if ((cleanCeoName && !cleanStartDt) || (!cleanCeoName && cleanStartDt)) {
      setVerifyError(
        "국세청 3중 자동검증을 사용하려면 대표자 성명과 개업일자(8자리)를 함께 입력해 주세요. 둘 다 비워두고 증빙 서류만 첨부하셔도 됩니다."
      );
      return;
    }
    if (!applicantName.trim() || !applicantRole.trim() || !applicantPhone.trim()) {
      setVerifyError("신청자 성명, 직책/부서, 연락처를 모두 입력해 주세요.");
      return;
    }
    if (!cleanCeoName && !proofFile) {
      setVerifyError("대표자 성명·개업일자를 입력하시거나 증빙 서류를 첨부해 주세요.");
      return;
    }

    setVerifySubmitting(true);
    vibrateDevice(25);

    try {
      const form = new FormData();
      form.append("bNo", cleanBNo);
      form.append("submittedCeoName", cleanCeoName);
      form.append("submittedStartDt", cleanStartDt);
      form.append("applicantName", applicantName.trim());
      form.append("applicantRole", applicantRole.trim());
      form.append("applicantPhone", applicantPhone.trim());
      if (verifyNote.trim()) form.append("note", verifyNote.trim());
      if (proofFile) form.append("proofFile", proofFile);

      const res = await fetch("/api/workspace/verify", {
        method: "POST",
        headers: getContractAuthHeaders(),
        body: form,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "공식 인증 신청 접수에 실패했습니다.");
      }

      const ntsText = data.ntsValid
        ? "국세청 3중 검증 일치(01)"
        : data.ntsValidateCode
          ? "국세청 불일치/미확인 (관리자 서류 심사 진행)"
          : "증빙 서류 접수 (관리자 검토 진행)";
      const domainText = data.emailDomainMatched
        ? " · 사내 이메일 도메인 일치 확인"
        : "";
      setVerifySuccessMsg(
        `기업 공식 인증 신청이 접수되었습니다. (${ntsText}${domainText}) 관리자 승인 완료 시 바로 스튜디오가 활성화됩니다.`
      );
      showAppToast("공식 인증 신청이 접수되었습니다.");

      setSubmittedCeoName("");
      setSubmittedStartDt("");
      setVerifyNote("");
      setProofFile(null);
      setProofOptimizeInfo("");

      await loadWorkspaceOverview();
    } catch (err: unknown) {
      setVerifyError(
        err instanceof Error ? err.message : "인증 신청 중 오류가 발생했습니다."
      );
    } finally {
      setVerifySubmitting(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setStudioError("");
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const resized = await resizeLogoToDataUrl(file);
      setLogoDataUrl(resized);
      showAppToast("로고 이미지가 256px 규격으로 최적화되었습니다.");
    } catch (err: unknown) {
      setStudioError(
        err instanceof Error ? err.message : "로고 이미지 처리에 실패했습니다."
      );
    } finally {
      e.target.value = "";
    }
  };

  const handleAddCultureTag = (rawTag?: string) => {
    const clean = (rawTag ?? newTagInput).trim().slice(0, 24);
    if (!clean) return;
    if (cultureTags.includes(clean)) {
      if (!rawTag) setNewTagInput("");
      return;
    }
    if (cultureTags.length >= 8) {
      setStudioError("기업 문화·복지 태그는 최대 8개까지 등록할 수 있습니다.");
      return;
    }
    setStudioError("");
    setCultureTags((prev) => [...prev, clean]);
    if (!rawTag) setNewTagInput("");
  };

  const handleRemoveCultureTag = (tag: string) => {
    setCultureTags((prev) => prev.filter((t) => t !== tag));
  };

  const handleSaveStudio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBNo) return;

    setStudioSaving(true);
    setStudioError("");
    setStudioSavedMsg("");
    vibrateDevice(25);

    try {
      const res = await fetch(`/api/workspace/company/${selectedBNo}`, {
        method: "PUT",
        headers: getContractAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          coverTheme,
          logoDataUrl,
          tagline: tagline.trim() || null,
          customIntro: customIntro.trim() || null,
          cultureTags,
          officialPhone: officialPhone.trim() || null,
          officialWebsite: officialWebsite.trim() || null,
          hiringStatus,
          hiringHeadline: hiringHeadline.trim() || null,
          hiringUrl: hiringUrl.trim() || null,
          hideSalary,
          hideFinancials,
          hideValuation,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "기업 프로필 저장에 실패했습니다.");
      }

      setStudioSavedMsg(
        "변경 사항이 저장되어 기업 상세페이지에 즉시 반영되었습니다."
      );
      showAppToast("기업 공식 프로필이 저장되었습니다.");
      await loadWorkspaceOverview();
    } catch (err: unknown) {
      setStudioError(
        err instanceof Error ? err.message : "저장 중 오류가 발생했습니다."
      );
    } finally {
      setStudioSaving(false);
    }
  };

  const loginReturnTarget = claimParam
    ? `/workspace?claim=${claimParam}`
    : "/workspace";
  const loginHref = `/login?returnTo=${encodeURIComponent(loginReturnTarget)}`;

  const activeThemeObj =
    COVER_THEMES.find((t) => t.id === coverTheme) || COVER_THEMES[0];

  const primaryBiz = ownedBusinesses[0] || null;
  const totalBizViews = ownedBusinesses.reduce(
    (sum, biz) => sum + (Number(biz.viewCount) || 0),
    0
  );
  const primaryChecklist = computeProfileChecklist(primaryBiz?.profile);

  const handleCopyBizLink = async (bNo: string) => {
    const url = `https://www.maumdata.com/biz/${bNo}`;
    try {
      await navigator.clipboard.writeText(url);
      showAppToast("공식 기업 상세페이지 링크가 복사되었습니다.");
    } catch {
      showAppToast(`기업 주소: ${url}`);
    }
  };

  if (loading) {
    return (
      <div
        style={{
          backgroundColor: "var(--bg-color-main)",
          minHeight: "75vh",
          padding: "36px 20px",
          display: "flex",
          justifyContent: "center",
        }}
      >
        <div style={{ width: "min(1280px, 100%)", display: "flex", flexDirection: "column", gap: "18px" }}>
          <div className="card" style={{ height: "180px", border: "1px solid var(--color-border)", opacity: 0.6 }} />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "14px" }}>
            <div className="card" style={{ height: "96px", border: "1px solid var(--color-border)", opacity: 0.55 }} />
            <div className="card" style={{ height: "96px", border: "1px solid var(--color-border)", opacity: 0.55 }} />
            <div className="card" style={{ height: "96px", border: "1px solid var(--color-border)", opacity: 0.55 }} />
            <div className="card" style={{ height: "96px", border: "1px solid var(--color-border)", opacity: 0.55 }} />
          </div>
        </div>
      </div>
    );
  }

  // 비로그인 상태 안내 화면 (1440px 홍보·기능 쇼케이스)
  if (!currentUser) {
    return (
      <WorkspaceLandingShowcase
        claimParam={claimParam}
        loginHref={loginHref}
      />
    );
  }

  return (
    <div
      style={{
        backgroundColor: "var(--bg-color-main)",
        minHeight: "calc(100vh - 64px)",
        padding: "28px 0 84px 0",
      }}
    >
      <div className="workspace-container">
        {/* 1. 임원 사무실 파노라마 헤더 */}
        <ExecutiveOfficeBanner
          currentUser={currentUser}
          primaryBiz={primaryBiz}
          ownedCount={ownedBusinesses.length}
          isAdmin={isAdmin}
          onLogout={handleLogout}
        />

        {/* 2. 4열 실데이터 경영 KPI 스트립 */}
        <section className="exec-office-kpi-grid" aria-label="임원실 주요 현황 지표">
          <div
            className="card"
            style={{
              padding: "16px 18px",
              borderRadius: "16px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
              display: "flex",
              flexDirection: "column",
              gap: "4px",
            }}
          >
            <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text-desc)" }}>
              공식 관리 기업
            </span>
            <strong style={{ fontSize: "1.45rem", fontWeight: 850, color: "var(--color-text-main)" }}>
              {ownedBusinesses.length}곳
            </strong>
            <span style={{ fontSize: "0.75rem", color: "var(--color-text-sub)" }}>
              심사 신청 이력 {requests.length}건
            </span>
          </div>

          <div
            className="card"
            style={{
              padding: "16px 18px",
              borderRadius: "16px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
              display: "flex",
              flexDirection: "column",
              gap: "4px",
            }}
          >
            <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text-desc)" }}>
              내 기업 누적 조회수
            </span>
            <strong style={{ fontSize: "1.45rem", fontWeight: 850, color: "var(--color-text-main)" }}>
              {ownedBusinesses.length > 0
                ? `${totalBizViews.toLocaleString()}회`
                : "인증 후 집계"}
            </strong>
            <span style={{ fontSize: "0.75rem", color: "var(--color-text-sub)" }}>
              {ownedBusinesses.length > 0
                ? "보유 기업 상세페이지 실조회 합계"
                : "기업 인증 승인 즉시 실시간 반영"}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              if (primaryBiz) {
                setSelectedBNo(primaryBiz.bNo);
                setActiveTab("studio");
              } else {
                setActiveTab("verify");
              }
            }}
            className="card exec-office-card-hover"
            style={{
              padding: "16px 18px",
              borderRadius: "16px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
              textAlign: "left",
              cursor: "pointer",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text-desc)" }}>
                대표 기업 프로필 완성도
              </span>
              <strong style={{ fontSize: "1.45rem", fontWeight: 850, color: "var(--color-primary)" }}>
                {primaryBiz ? `${primaryChecklist.percent}%` : "미인증"}
              </strong>
              <span style={{ fontSize: "0.75rem", color: "var(--color-text-sub)" }}>
                {primaryBiz
                  ? `${primaryChecklist.completedCount}/${primaryChecklist.totalCount} 항목 설정 완료`
                  : "공식 인증 신청하러 가기 ➔"}
              </span>
            </div>

            <svg width="48" height="48" viewBox="0 0 48 48" aria-hidden="true" style={{ flexShrink: 0 }}>
              <circle
                cx="24"
                cy="24"
                r="19"
                fill="none"
                stroke="var(--color-border)"
                strokeWidth="5"
              />
              <circle
                cx="24"
                cy="24"
                r="19"
                fill="none"
                stroke="var(--color-primary)"
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={`${Math.round((primaryBiz ? primaryChecklist.percent : 0) * 1.194)} 120`}
                transform="rotate(-90 24 24)"
              />
            </svg>
          </button>

          <Link
            href="/contracts"
            prefetch={false}
            className="card exec-office-card-hover"
            style={{
              padding: "16px 18px",
              borderRadius: "16px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
              display: "flex",
              flexDirection: "column",
              gap: "4px",
              textDecoration: "none",
              color: "inherit",
            }}
          >
            <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text-desc)" }}>
              내 전자계약 보관함
            </span>
            <strong style={{ fontSize: "1.45rem", fontWeight: 850, color: "var(--color-text-main)" }}>
              {contractSummary.total}건
            </strong>
            <span style={{ fontSize: "0.75rem", color: "var(--color-text-sub)" }}>
              체결 {contractSummary.completed}건 · 대기 {contractSummary.pending}건
            </span>
          </Link>
        </section>

        {/* 3. 임원실 3-Tab 네비게이션 */}
        <div
          style={{
            display: "flex",
            gap: "10px",
            marginBottom: "24px",
            flexWrap: "wrap",
          }}
        >
          {[
            {
              id: "overview" as const,
              label: `🏛️ 임원실 대시보드 (${ownedBusinesses.length})`,
            },
            {
              id: "verify" as const,
              label: "🛡️ 기업 공식 인증 신청",
            },
            {
              id: "studio" as const,
              label: "🎨 브랜드 · 비공개 스튜디오",
            },
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  vibrateDevice(15);
                  setActiveTab(tab.id);
                }}
                style={{
                  padding: "12px 18px",
                  borderRadius: "12px",
                  border: isActive
                    ? "1px solid var(--color-primary)"
                    : "1px solid var(--color-border)",
                  backgroundColor: isActive
                    ? "var(--color-primary)"
                    : "var(--bg-color-card)",
                  color: isActive ? "#ffffff" : "var(--color-text-main)",
                  fontWeight: 800,
                  fontSize: "0.9rem",
                  cursor: "pointer",
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* TAB 1: 임원실 대시보드 (1440px 2단 레이아웃) */}
        {activeTab === "overview" && (
          <div className="exec-office-desk-grid">
            {/* 왼쪽 메인 데스크 */}
            <div style={{ display: "flex", flexDirection: "column", gap: "24px", minWidth: 0 }}>
              {/* 보유 기업 포트폴리오 */}
              <section>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: "14px",
                    flexWrap: "wrap",
                    gap: "10px",
                  }}
                >
                  <h2 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 850 }}>
                    공식 인증 보유 기업 포트폴리오
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab("verify")}
                    style={{
                      padding: "8px 14px",
                      borderRadius: "10px",
                      border: "1px solid var(--color-primary)",
                      backgroundColor: "var(--color-primary-light)",
                      color: "var(--color-primary)",
                      fontSize: "0.84rem",
                      fontWeight: 800,
                      cursor: "pointer",
                    }}
                  >
                    + 새 기업 공식 인증 신청
                  </button>
                </div>

                {ownedBusinesses.length === 0 ? (
                  <div
                    className="card"
                    style={{
                      padding: "42px 24px",
                      borderRadius: "20px",
                      border: "1px dashed var(--color-border)",
                      backgroundColor: "var(--bg-color-card)",
                      textAlign: "center",
                    }}
                  >
                    <div style={{ fontSize: "2.3rem", marginBottom: "10px" }}>🏛️</div>
                    <h3 style={{ margin: "0 0 8px 0", fontSize: "1.1rem", fontWeight: 850 }}>
                      아직 공식 인증된 보유 기업이 없습니다
                    </h3>
                    <p
                      style={{
                        margin: "0 auto 18px auto",
                        maxWidth: "500px",
                        fontSize: "0.87rem",
                        color: "var(--color-text-sub)",
                        lineHeight: 1.6,
                      }}
                    >
                      재직 중이거나 운영 중인 기업의 사업자등록번호로 공식 관리자 인증을 신청해 보세요. 승인 즉시 기업 페이지 꾸미기와 급여·재무 비공개 설정이 열립니다.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab("verify")}
                      style={{
                        padding: "12px 24px",
                        borderRadius: "12px",
                        border: "none",
                        backgroundColor: "var(--color-primary)",
                        color: "#ffffff",
                        fontWeight: 800,
                        fontSize: "0.92rem",
                        cursor: "pointer",
                      }}
                    >
                      기업 공식 인증 신청하러 가기 ➔
                    </button>
                  </div>
                ) : (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 360px), 1fr))",
                      gap: "16px",
                    }}
                  >
                    {ownedBusinesses.map((biz) => {
                      const themeObj =
                        COVER_THEMES.find((t) => t.id === biz.profile?.coverTheme) ||
                        COVER_THEMES[0];
                      const bizCheck = computeProfileChecklist(biz.profile);

                      return (
                        <div
                          key={biz.bNo}
                          className="card exec-office-card-hover"
                          style={{
                            borderRadius: "20px",
                            border: "1px solid var(--color-border)",
                            backgroundColor: "var(--bg-color-card)",
                            overflow: "hidden",
                            display: "flex",
                            flexDirection: "column",
                            justifyContent: "space-between",
                          }}
                        >
                          <div>
                            {/* 상단 브랜드 커버 스트립 */}
                            <div
                              style={{
                                padding: "16px 20px",
                                background: themeObj.gradient,
                                color: "#ffffff",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: "12px",
                              }}
                            >
                              <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0 }}>
                                <div
                                  style={{
                                    width: "48px",
                                    height: "48px",
                                    borderRadius: "12px",
                                    backgroundColor: "rgba(255,255,255,0.95)",
                                    color: "#0f172a",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    overflow: "hidden",
                                    flexShrink: 0,
                                    fontWeight: 900,
                                    fontSize: "1.15rem",
                                  }}
                                >
                                  {biz.profile?.logoDataUrl ? (
                                    <img
                                      src={biz.profile.logoDataUrl}
                                      alt={`${biz.companyName} 로고`}
                                      style={{ width: "100%", height: "100%", objectFit: "contain" }}
                                    />
                                  ) : (
                                    biz.companyName.slice(0, 1)
                                  )}
                                </div>
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontSize: "0.71rem", opacity: 0.9, fontWeight: 700 }}>
                                    ✓ 공식 관리자 인증 ·{" "}
                                    <span style={{ whiteSpace: "nowrap" }}>{formatBNoDisplay(biz.bNo)}</span>
                                  </div>
                                  <h3
                                    style={{
                                      margin: "2px 0 0 0",
                                      fontSize: "1.12rem",
                                      fontWeight: 850,
                                      color: "#ffffff",
                                      display: "-webkit-box",
                                      WebkitLineClamp: 2,
                                      WebkitBoxOrient: "vertical",
                                      overflow: "hidden",
                                      wordBreak: "keep-all",
                                      lineHeight: 1.3,
                                    }}
                                  >
                                    {biz.companyName}
                                  </h3>
                                </div>
                              </div>

                              {/* 공식 인장 SVG 배지 */}
                              <svg
                                width="34"
                                height="34"
                                viewBox="0 0 36 36"
                                fill="none"
                                aria-hidden="true"
                                style={{ flexShrink: 0 }}
                              >
                                <circle
                                  cx="18"
                                  cy="18"
                                  r="16"
                                  fill="rgba(255,255,255,0.14)"
                                  stroke="rgba(253,224,71,0.7)"
                                  strokeWidth="1.5"
                                />
                                <path
                                  d="M12 18.5 L16 22.5 L24 14"
                                  stroke="#fde68a"
                                  strokeWidth="2.4"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>
                            </div>

                            {/* 본문 실데이터 요약 */}
                            <div style={{ padding: "16px 20px", display: "flex", flexDirection: "column", gap: "12px" }}>
                              {biz.profile?.tagline && (
                                <div
                                  style={{
                                    fontSize: "0.85rem",
                                    fontWeight: 700,
                                    color: "var(--color-text-main)",
                                  }}
                                >
                                  {biz.profile.tagline}
                                </div>
                              )}

                              <div
                                style={{
                                  display: "grid",
                                  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                                  gap: "8px",
                                  fontSize: "0.78rem",
                                }}
                              >
                                <div
                                  style={{
                                    padding: "8px 10px",
                                    borderRadius: "10px",
                                    backgroundColor: "var(--bg-color-main)",
                                    border: "1px solid var(--color-border)",
                                  }}
                                >
                                  <div style={{ color: "var(--color-text-desc)" }}>직책 · 상태</div>
                                  <strong style={{ color: "var(--color-text-main)", wordBreak: "keep-all" }}>
                                    {biz.role} ·{" "}
                                    <span style={{ whiteSpace: "nowrap" }}>{biz.bStt || "계속사업자"}</span>
                                  </strong>
                                </div>
                                <div
                                  style={{
                                    padding: "8px 10px",
                                    borderRadius: "10px",
                                    backgroundColor: "var(--bg-color-main)",
                                    border: "1px solid var(--color-border)",
                                  }}
                                >
                                  <div style={{ color: "var(--color-text-desc)" }}>상세 조회 · 인원</div>
                                  <strong style={{ color: "var(--color-text-main)" }}>
                                    {biz.viewCount.toLocaleString()}회
                                    {biz.npsEmployees > 0
                                      ? ` · ${biz.npsEmployees.toLocaleString()}명`
                                      : ""}
                                  </strong>
                                </div>
                              </div>

                              {biz.sector && (
                                <div style={{ fontSize: "0.78rem", color: "var(--color-text-sub)" }}>
                                  업종: {biz.sector}
                                </div>
                              )}

                              {/* 프로필 완성도 미니 바 */}
                              <div>
                                <div
                                  style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    fontSize: "0.74rem",
                                    marginBottom: "4px",
                                  }}
                                >
                                  <span style={{ color: "var(--color-text-desc)", fontWeight: 700 }}>
                                    브랜드 프로필 완성도
                                  </span>
                                  <strong style={{ color: "var(--color-primary)" }}>
                                    {bizCheck.percent}%
                                  </strong>
                                </div>
                                <div
                                  style={{
                                    height: "6px",
                                    borderRadius: "999px",
                                    backgroundColor: "var(--bg-color-main)",
                                    overflow: "hidden",
                                  }}
                                >
                                  <div
                                    style={{
                                      width: `${bizCheck.percent}%`,
                                      height: "100%",
                                      backgroundColor: "var(--color-primary)",
                                    }}
                                  />
                                </div>
                              </div>

                              {/* 채용 및 비공개 배지 */}
                              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                                {biz.profile?.hiringStatus &&
                                  biz.profile.hiringStatus !== "NONE" && (
                                    <span
                                      style={{
                                        fontSize: "0.72rem",
                                        fontWeight: 800,
                                        padding: "3px 8px",
                                        borderRadius: "6px",
                                        backgroundColor: "var(--color-success-bg)",
                                        color: "var(--color-success-text)",
                                      }}
                                    >
                                      {biz.profile.hiringStatus === "HIRING"
                                        ? "🔥 적극 채용 중"
                                        : "✨ 상시 영입"}
                                    </span>
                                  )}
                                {biz.profile?.hideSalary && (
                                  <span
                                    style={{
                                      fontSize: "0.72rem",
                                      padding: "3px 8px",
                                      borderRadius: "6px",
                                      backgroundColor: "var(--bg-color-main)",
                                      border: "1px solid var(--color-border)",
                                    }}
                                  >
                                    🔒 급여 비공개
                                  </span>
                                )}
                                {biz.profile?.hideFinancials && (
                                  <span
                                    style={{
                                      fontSize: "0.72rem",
                                      padding: "3px 8px",
                                      borderRadius: "6px",
                                      backgroundColor: "var(--bg-color-main)",
                                      border: "1px solid var(--color-border)",
                                    }}
                                  >
                                    🔒 재무 비공개
                                  </span>
                                )}
                                {biz.profile?.hideValuation && (
                                  <span
                                    style={{
                                      fontSize: "0.72rem",
                                      padding: "3px 8px",
                                      borderRadius: "6px",
                                      backgroundColor: "var(--bg-color-main)",
                                      border: "1px solid var(--color-border)",
                                    }}
                                  >
                                    🔒 밸류에이션 비공개
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div
                            style={{
                              padding: "0 20px 18px 20px",
                              display: "flex",
                              gap: "8px",
                              flexWrap: "wrap",
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedBNo(biz.bNo);
                                setActiveTab("studio");
                              }}
                              style={{
                                flex: 1,
                                padding: "10px 14px",
                                borderRadius: "10px",
                                border: "none",
                                backgroundColor: "var(--color-primary)",
                                color: "#ffffff",
                                fontWeight: 800,
                                fontSize: "0.84rem",
                                cursor: "pointer",
                              }}
                            >
                              프로필 스튜디오 열기
                            </button>
                            <Link
                              href={`/biz/${biz.bNo}`}
                              prefetch={false}
                              style={{
                                padding: "10px 13px",
                                borderRadius: "10px",
                                border: "1px solid var(--color-border)",
                                backgroundColor: "var(--bg-color-main)",
                                color: "var(--color-text-main)",
                                fontWeight: 700,
                                fontSize: "0.83rem",
                                textAlign: "center",
                              }}
                            >
                              상세페이지 ↗
                            </Link>
                            <button
                              type="button"
                              onClick={() => handleCopyBizLink(biz.bNo)}
                              title="기업 리포트 링크 복사"
                              style={{
                                padding: "10px 12px",
                                borderRadius: "10px",
                                border: "1px solid var(--color-border)",
                                backgroundColor: "var(--bg-color-main)",
                                color: "var(--color-text-sub)",
                                fontWeight: 700,
                                fontSize: "0.82rem",
                                cursor: "pointer",
                              }}
                            >
                              🔗 복사
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const saved = saveMyCompanyProfile({
                                  companyName: biz.companyName || "",
                                  bizNo: biz.bNo,
                                  ownerName: biz.ceoName || "",
                                  address: biz.address || "",
                                  phone: biz.profile?.officialPhone || "",
                                  sector: biz.sector || "",
                                });
                                if (saved) {
                                  vibrateDevice(25);
                                  showAppToast(`'${saved.companyName}'을(를) 서식 기본 공급자로 저장했습니다.`);
                                }
                              }}
                              style={{
                                width: "100%",
                                padding: "8px 12px",
                                borderRadius: "9px",
                                border: "1px solid var(--color-info-border)",
                                backgroundColor: "var(--color-info-bg)",
                                color: "var(--color-info-text)",
                                fontWeight: 700,
                                fontSize: "0.79rem",
                                cursor: "pointer",
                              }}
                            >
                              📋 서식 기본 공급자로 저장 (원클릭 견적·계약)
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* 임원실 빠른 업무 서랍 (4열 B2B 도구) */}
              <section>
                <h2 style={{ margin: "0 0 12px 0", fontSize: "1.12rem", fontWeight: 850 }}>
                  임원실 빠른 업무 서랍
                </h2>
                <div className="exec-office-drawer-grid">
                  {[
                    {
                      icon: "📁",
                      title: "전자계약 보관함",
                      desc: "보낸·받은 계약 PDF 열람",
                      href: "/contracts",
                    },
                    {
                      icon: "📝",
                      title: "무료 서식 481종",
                      desc: "근로계약·견적서 즉시 작성",
                      href: "/form",
                    },
                    {
                      icon: "🔍",
                      title: "거래처 대량실사",
                      desc: "100건 휴·폐업 1초 검증",
                      href: "/bulk-check",
                    },
                    {
                      icon: "⚖️",
                      title: "기업 1:1 스펙 비교",
                      desc: "경쟁사·협력사 재무 대조",
                      href: "/compare",
                    },
                  ].map((tool) => (
                    <Link
                      key={tool.href}
                      href={tool.href}
                      prefetch={false}
                      className="card exec-office-card-hover"
                      style={{
                        padding: "16px",
                        borderRadius: "16px",
                        border: "1px solid var(--color-border)",
                        backgroundColor: "var(--bg-color-card)",
                        display: "flex",
                        flexDirection: "column",
                        gap: "6px",
                        color: "inherit",
                      }}
                    >
                      <span style={{ fontSize: "1.35rem" }}>{tool.icon}</span>
                      <strong style={{ fontSize: "0.92rem", fontWeight: 800 }}>
                        {tool.title}
                      </strong>
                      <span style={{ fontSize: "0.77rem", color: "var(--color-text-desc)" }}>
                        {tool.desc}
                      </span>
                    </Link>
                  ))}
                </div>
              </section>

              {/* 인증 신청 이력 */}
              <section>
                <h2 style={{ margin: "0 0 14px 0", fontSize: "1.15rem", fontWeight: 850 }}>
                  인증 신청 및 심사 현황
                </h2>
                {requests.length === 0 ? (
                  <div
                    className="card"
                    style={{
                      padding: "28px 20px",
                      borderRadius: "16px",
                      border: "1px solid var(--color-border)",
                      backgroundColor: "var(--bg-color-card)",
                      color: "var(--color-text-desc)",
                      fontSize: "0.88rem",
                      textAlign: "center",
                    }}
                  >
                    접수된 기업 공식 인증 신청 내역이 없습니다.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                    {requests.map((reqItem) => {
                      const statusBadge =
                        reqItem.status === "APPROVED"
                          ? {
                              label: "승인 완료",
                              bg: "var(--color-success-bg)",
                              color: "var(--color-success-text)",
                              border: "var(--color-success-border)",
                            }
                          : reqItem.status === "REJECTED"
                            ? {
                                label: "반려됨",
                                bg: "var(--color-danger-bg)",
                                color: "var(--color-danger-text)",
                                border: "var(--color-danger-border)",
                              }
                            : {
                                label: "심사 대기 중",
                                bg: "var(--color-warning-bg)",
                                color: "var(--color-warning-text)",
                                border: "var(--color-warning-border)",
                              };

                      return (
                        <div
                          key={reqItem.id}
                          className="card"
                          style={{
                            padding: "18px 20px",
                            borderRadius: "16px",
                            border: "1px solid var(--color-border)",
                            backgroundColor: "var(--bg-color-card)",
                            display: "flex",
                            flexDirection: "column",
                            gap: "10px",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              flexWrap: "wrap",
                              gap: "8px",
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                              <span
                                style={{
                                  fontSize: "0.75rem",
                                  fontWeight: 800,
                                  padding: "3px 9px",
                                  borderRadius: "6px",
                                  backgroundColor: statusBadge.bg,
                                  color: statusBadge.color,
                                  border: `1px solid ${statusBadge.border}`,
                                }}
                              >
                                {statusBadge.label}
                              </span>
                              <strong style={{ fontSize: "1rem" }}>
                                {reqItem.companyName || formatBNoDisplay(reqItem.bNo)}
                              </strong>
                              <span style={{ fontSize: "0.8rem", color: "var(--color-text-desc)" }}>
                                ({formatBNoDisplay(reqItem.bNo)})
                              </span>
                            </div>
                            <span style={{ fontSize: "0.78rem", color: "var(--color-text-desc)" }}>
                              신청일: {new Date(reqItem.createdAt).toLocaleDateString("ko-KR")}
                            </span>
                          </div>

                          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", fontSize: "0.78rem" }}>
                            <span
                              style={{
                                padding: "3px 8px",
                                borderRadius: "6px",
                                backgroundColor:
                                  reqItem.ntsValidateCode === "01"
                                    ? "var(--color-success-bg)"
                                    : "var(--bg-color-main)",
                                color:
                                  reqItem.ntsValidateCode === "01"
                                    ? "var(--color-success-text)"
                                    : "var(--color-text-sub)",
                                border: "1px solid var(--color-border)",
                                fontWeight: 700,
                              }}
                            >
                              국세청 3중 검증:{" "}
                              {reqItem.ntsValidateCode === "01"
                                ? "01 일치"
                                : reqItem.ntsValidateCode === "02"
                                  ? "불일치"
                                  : "미입력(서류심사)"}
                            </span>

                            {reqItem.emailDomainMatched && (
                              <span
                                style={{
                                  padding: "3px 8px",
                                  borderRadius: "6px",
                                  backgroundColor: "var(--color-info-bg)",
                                  color: "var(--color-info-text)",
                                  border: "1px solid var(--color-info-border)",
                                  fontWeight: 700,
                                }}
                              >
                                사내 도메인 이메일 일치
                              </span>
                            )}

                            {reqItem.proofFilename && (
                              <span
                                style={{
                                  padding: "3px 8px",
                                  borderRadius: "6px",
                                  backgroundColor: "var(--bg-color-main)",
                                  border: "1px solid var(--color-border)",
                                  color: "var(--color-text-sub)",
                                  fontWeight: 600,
                                }}
                              >
                                📎 첨부: {reqItem.proofFilename}
                              </span>
                            )}
                          </div>

                          <div style={{ fontSize: "0.83rem", color: "var(--color-text-sub)" }}>
                            신청자: {reqItem.applicantName} ({reqItem.applicantRole}) · 제출 대표자명:{" "}
                            {reqItem.submittedCeoName || "미입력"}
                          </div>

                          {reqItem.reviewerNote && (
                            <div
                              style={{
                                padding: "10px 12px",
                                borderRadius: "10px",
                                backgroundColor: "var(--bg-color-main)",
                                border: "1px solid var(--color-border)",
                                fontSize: "0.82rem",
                                color: "var(--color-text-main)",
                              }}
                            >
                              <strong>심사 코멘트:</strong> {reqItem.reviewerNote}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* 관심 거래처 워치리스트 요약 카드 */}
              <section
                className="card"
                style={{
                  padding: "20px 22px",
                  borderRadius: "18px",
                  border: "1px solid var(--color-border)",
                  backgroundColor: "var(--bg-color-card)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: "12px",
                }}
              >
                <div style={{ minWidth: 0, flex: "1 1 260px" }}>
                  <div style={{ fontSize: "0.95rem", fontWeight: 800, color: "var(--color-text-main)" }}>
                    📌 관심 거래처 워치리스트 ({watchlistPreview.length}개사)
                  </div>
                  <p style={{ margin: "4px 0 0 0", fontSize: "0.82rem", color: "var(--color-text-desc)" }}>
                    {watchlistPreview.length > 0
                      ? `최근 변동 감지 ${watchlistPreview.filter((w) => w.statusChanged).length}건 · 위험 ${watchlistPreview.filter((w) => w.statusLevel === "danger").length}건`
                      : "거래처 일괄 조회에서 주요 거래처를 저장해 두고 휴·폐업 변동을 한 번에 점검하세요."}
                  </p>
                </div>
                <Link
                  href="/bulk-check"
                  prefetch={false}
                  style={{
                    padding: "9px 14px",
                    borderRadius: "10px",
                    border: "1px solid var(--color-border)",
                    backgroundColor: "var(--bg-color-main)",
                    color: "var(--color-primary)",
                    fontWeight: 800,
                    fontSize: "0.82rem",
                    textDecoration: "none",
                    whiteSpace: "nowrap",
                  }}
                >
                  일괄조회 · 재검증 열기 ➔
                </Link>
              </section>
            </div>

            {/* 오른쪽 임원실 사이드보드 */}
            <ExecutiveOfficeSideboard
              userId={currentUser.id}
              primaryBiz={primaryBiz}
              contractSummary={contractSummary}
              onOpenVerify={() => setActiveTab("verify")}
              onOpenStudio={(bNo) => {
                setSelectedBNo(bNo);
                setActiveTab("studio");
              }}
            />
          </div>
        )}

        {/* TAB 2: 기업 공식 인증 신청 (1440px 2단 레이아웃) */}
        {activeTab === "verify" && (
          <div className="exec-office-verify-grid">
            <div
              className="card"
              style={{
                padding: "28px 26px",
                borderRadius: "20px",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--bg-color-card)",
                minWidth: 0,
              }}
            >
            <h2 style={{ margin: "0 0 8px 0", fontSize: "1.25rem", fontWeight: 800 }}>
              기업 공식 관리자 인증 신청
            </h2>
            <p style={{ margin: "0 0 22px 0", fontSize: "0.86rem", color: "var(--color-text-sub)", lineHeight: 1.55 }}>
              사업자등록정보 확인(선택 시 국세청 3중 자동검증)과 증빙 서류 · 담당자 확인을 거쳐 공식 관리 권한을 부여합니다.
            </p>

            {/* Step 1: 사업자등록번호 조회 */}
            <div
              style={{
                padding: "18px",
                borderRadius: "14px",
                backgroundColor: "var(--bg-color-main)",
                border: "1px solid var(--color-border)",
                marginBottom: "22px",
              }}
            >
              <div style={{ fontSize: "0.86rem", fontWeight: 800, marginBottom: "10px" }}>
                1단계 · 인증할 기업 사업자등록번호 조회
              </div>
              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                <input
                  type="text"
                  value={verifyBNo}
                  onChange={(e) => setVerifyBNo(e.target.value)}
                  placeholder="사업자등록번호 10자리 (예: 1208147521)"
                  style={{
                    flex: 1,
                    minWidth: "220px",
                    padding: "11px 14px",
                    borderRadius: "10px",
                    border: "1.5px solid var(--color-border)",
                    backgroundColor: "var(--bg-color-card)",
                    color: "var(--color-text-main)",
                    fontSize: "0.94rem",
                  }}
                />
                <button
                  type="button"
                  onClick={() => handleLookupCompany(verifyBNo)}
                  disabled={previewLoading}
                  style={{
                    padding: "11px 20px",
                    borderRadius: "10px",
                    border: "none",
                    backgroundColor: "#0f172a",
                    color: "#ffffff",
                    fontWeight: 800,
                    fontSize: "0.88rem",
                    cursor: previewLoading ? "wait" : "pointer",
                  }}
                >
                  {previewLoading ? "조회 중..." : "기업 조회"}
                </button>
              </div>

              {autofillPreview && (
                <div
                  style={{
                    marginTop: "12px",
                    padding: "12px 14px",
                    borderRadius: "10px",
                    backgroundColor: autofillPreview.found
                      ? "var(--bg-color-card)"
                      : "var(--color-danger-bg)",
                    border: `1px solid ${
                      autofillPreview.found
                        ? "var(--color-border)"
                        : "var(--color-danger-border)"
                    }`,
                    fontSize: "0.84rem",
                  }}
                >
                  {autofillPreview.found ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <strong style={{ fontSize: "0.96rem" }}>
                          {autofillPreview.companyName || "(상호 미상)"}
                        </strong>
                        <span
                          style={{
                            fontSize: "0.74rem",
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: "6px",
                            backgroundColor:
                              autofillPreview.bSttCd === "01" || !autofillPreview.bSttCd
                                ? "var(--color-success-bg)"
                                : "var(--color-danger-bg)",
                            color:
                              autofillPreview.bSttCd === "01" || !autofillPreview.bSttCd
                                ? "var(--color-success-text)"
                                : "var(--color-danger-text)",
                          }}
                        >
                          {autofillPreview.bStt || "사업자 확인됨"}
                        </span>
                      </div>
                      <div style={{ color: "var(--color-text-sub)" }}>
                        {autofillPreview.sector ? `업종: ${autofillPreview.sector}` : ""}
                        {autofillPreview.address ? ` · 소재지: ${autofillPreview.address}` : ""}
                      </div>
                      {(autofillPreview.bSttCd === "02" || autofillPreview.bSttCd === "03") && (
                        <div style={{ color: "var(--color-danger-text)", fontWeight: 700, marginTop: "4px" }}>
                          ⚠️ 휴·폐업 상태의 사업자는 공식 기업 관리 인증을 신청할 수 없습니다.
                        </div>
                      )}
                    </div>
                  ) : (
                    <div style={{ color: "var(--color-danger-text)", fontWeight: 600 }}>
                      ⚠️ {autofillPreview.error || "기업 정보를 조회하지 못했습니다."}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Step 2: 국세청 3중 진위 확인 + 신청자 정보 */}
            <form
              onSubmit={handleSubmitVerification}
              style={{ display: "flex", flexDirection: "column", gap: "16px" }}
            >
              <div style={{ fontSize: "0.86rem", fontWeight: 800 }}>
                2단계 · 국세청 3중 실명·사업자 진위 검증 정보 (선택 · 입력 시 자동 검증)
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px" }}>
                <div>
                  <label
                    htmlFor="verify-ceo"
                    style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "5px" }}
                  >
                    대표자 성명 (사업자등록증 기준)
                  </label>
                  <input
                    id="verify-ceo"
                    type="text"
                    value={submittedCeoName}
                    onChange={(e) => setSubmittedCeoName(e.target.value)}
                    placeholder="예: 홍길동 (미입력 시 아래 증빙서류로 심사)"
                    style={{
                      width: "100%",
                      padding: "10px 12px",
                      borderRadius: "10px",
                      border: "1.5px solid var(--color-border)",
                      backgroundColor: "var(--bg-color-main)",
                      color: "var(--color-text-main)",
                      fontSize: "0.9rem",
                    }}
                  />
                </div>
                <div>
                  <label
                    htmlFor="verify-startdt"
                    style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "5px" }}
                  >
                    개업일자 (8자리 YYYYMMDD)
                  </label>
                  <input
                    id="verify-startdt"
                    type="text"
                    value={submittedStartDt}
                    onChange={(e) => setSubmittedStartDt(e.target.value)}
                    placeholder="예: 20180315 (미입력 시 아래 증빙서류로 심사)"
                    style={{
                      width: "100%",
                      padding: "10px 12px",
                      borderRadius: "10px",
                      border: "1.5px solid var(--color-border)",
                      backgroundColor: "var(--bg-color-main)",
                      color: "var(--color-text-main)",
                      fontSize: "0.9rem",
                    }}
                  />
                </div>
              </div>

              <div style={{ fontSize: "0.86rem", fontWeight: 800, marginTop: "4px" }}>
                3단계 · 담당자 정보 및 증빙 서류
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "12px" }}>
                <div>
                  <label
                    htmlFor="app-name"
                    style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "5px" }}
                  >
                    신청자 성명 *
                  </label>
                  <input
                    id="app-name"
                    type="text"
                    value={applicantName}
                    onChange={(e) => setApplicantName(e.target.value)}
                    placeholder="예: 김담당"
                    required
                    style={{
                      width: "100%",
                      padding: "10px 12px",
                      borderRadius: "10px",
                      border: "1.5px solid var(--color-border)",
                      backgroundColor: "var(--bg-color-main)",
                      color: "var(--color-text-main)",
                      fontSize: "0.9rem",
                    }}
                  />
                </div>
                <div>
                  <label
                    htmlFor="app-role"
                    style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "5px" }}
                  >
                    직책 / 소속 부서 *
                  </label>
                  <input
                    id="app-role"
                    type="text"
                    value={applicantRole}
                    onChange={(e) => setApplicantRole(e.target.value)}
                    placeholder="예: 대표이사 / 인사팀 매니저"
                    required
                    style={{
                      width: "100%",
                      padding: "10px 12px",
                      borderRadius: "10px",
                      border: "1.5px solid var(--color-border)",
                      backgroundColor: "var(--bg-color-main)",
                      color: "var(--color-text-main)",
                      fontSize: "0.9rem",
                    }}
                  />
                </div>
                <div>
                  <label
                    htmlFor="app-phone"
                    style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "5px" }}
                  >
                    담당자 연락처 *
                  </label>
                  <input
                    id="app-phone"
                    type="tel"
                    value={applicantPhone}
                    onChange={(e) => setApplicantPhone(e.target.value)}
                    placeholder="예: 010-1234-5678"
                    required
                    style={{
                      width: "100%",
                      padding: "10px 12px",
                      borderRadius: "10px",
                      border: "1.5px solid var(--color-border)",
                      backgroundColor: "var(--bg-color-main)",
                      color: "var(--color-text-main)",
                      fontSize: "0.9rem",
                    }}
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="proof-file"
                  style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "5px" }}
                >
                  증빙 서류 첨부 (사업자등록증 사본 또는 재직증명서 · 자동 경량화 후 암호화 안전 보관)
                </label>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    flexWrap: "wrap",
                    padding: "12px",
                    borderRadius: "10px",
                    border: "1px dashed var(--color-border)",
                    backgroundColor: "var(--bg-color-main)",
                  }}
                >
                  <input
                    id="proof-file"
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/avif,application/pdf"
                    onChange={handleProofFileChange}
                    style={{ fontSize: "0.84rem" }}
                  />
                  {proofFile && (
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", fontSize: "0.8rem" }}>
                      <span>
                        📎 {proofFile.name} ({Math.round(proofFile.size / 1024)}KB)
                      </span>
                      {proofOptimizeInfo && (
                        <span
                          style={{
                            padding: "2px 7px",
                            borderRadius: "6px",
                            backgroundColor: "var(--color-success-bg)",
                            color: "var(--color-success-text)",
                            fontSize: "0.73rem",
                            fontWeight: 700,
                          }}
                        >
                          {proofOptimizeInfo}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setProofFile(null);
                          setProofOptimizeInfo("");
                        }}
                        style={{
                          padding: "3px 8px",
                          borderRadius: "6px",
                          border: "1px solid var(--color-border)",
                          backgroundColor: "var(--bg-color-card)",
                          fontSize: "0.75rem",
                          cursor: "pointer",
                        }}
                      >
                        제거
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="verify-note"
                  style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "5px" }}
                >
                  전달 메모 (선택 · 공동대표/지점 등 참고사항)
                </label>
                <textarea
                  id="verify-note"
                  value={verifyNote}
                  onChange={(e) => setVerifyNote(e.target.value)}
                  rows={2}
                  maxLength={500}
                  placeholder="심사 담당자에게 전달할 내용이 있다면 간단히 적어 주세요."
                  style={{
                    width: "100%",
                    padding: "10px 12px",
                    borderRadius: "10px",
                    border: "1.5px solid var(--color-border)",
                    backgroundColor: "var(--bg-color-main)",
                    color: "var(--color-text-main)",
                    fontSize: "0.9rem",
                    resize: "vertical",
                  }}
                />
              </div>

              {verifyError && (
                <div
                  style={{
                    padding: "12px 14px",
                    borderRadius: "10px",
                    backgroundColor: "var(--color-danger-bg)",
                    border: "1px solid var(--color-danger-border)",
                    color: "var(--color-danger-text)",
                    fontSize: "0.84rem",
                    fontWeight: 600,
                  }}
                >
                  ⚠️ {verifyError}
                </div>
              )}

              {verifySuccessMsg && (
                <div
                  style={{
                    padding: "12px 14px",
                    borderRadius: "10px",
                    backgroundColor: "var(--color-success-bg)",
                    border: "1px solid var(--color-success-border)",
                    color: "var(--color-success-text)",
                    fontSize: "0.84rem",
                    fontWeight: 700,
                  }}
                >
                  ✅ {verifySuccessMsg}
                </div>
              )}

              <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", flexWrap: "wrap" }}>
                <button
                  type="submit"
                  disabled={verifySubmitting}
                  className="btn-primary"
                  style={{
                    padding: "13px 24px",
                    borderRadius: "12px",
                    border: "none",
                    backgroundColor: "var(--color-primary)",
                    color: "#ffffff",
                    fontWeight: 800,
                    fontSize: "0.95rem",
                    cursor: verifySubmitting ? "wait" : "pointer",
                  }}
                >
                  {verifySubmitting ? "국세청 검증 및 접수 중..." : "공식 인증 신청 제출하기"}
                </button>
              </div>
            </form>
            </div>

            {/* 우측: 빠른 승인 가이드 & 인증 후 혜택 */}
            <aside
              className="card exec-office-sticky"
              style={{
                padding: "24px",
                borderRadius: "20px",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--bg-color-card)",
                display: "flex",
                flexDirection: "column",
                gap: "16px",
              }}
            >
              <div>
                <div style={{ fontSize: "0.73rem", fontWeight: 800, color: "var(--color-primary)" }}>
                  VERIFICATION GUIDE
                </div>
                <h3 style={{ margin: "4px 0 0 0", fontSize: "1.06rem", fontWeight: 850 }}>
                  공식 인증 빠른 승인 팁 & 혜택
                </h3>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "10px", fontSize: "0.82rem", color: "var(--color-text-sub)" }}>
                <div style={{ padding: "12px", borderRadius: "12px", backgroundColor: "var(--bg-color-main)", border: "1px solid var(--color-border)" }}>
                  <strong style={{ color: "var(--color-text-main)", display: "block", marginBottom: "3px" }}>
                    1. 대표자·개업일자 입력 시 자동 일치 확인
                  </strong>
                  사업자등록증에 적힌 대표자 성명과 개업일자 8자리를 입력하면 국세청 진위 API가 실시간 대조 결과를 첨부합니다.
                </div>
                <div style={{ padding: "12px", borderRadius: "12px", backgroundColor: "var(--bg-color-main)", border: "1px solid var(--color-border)" }}>
                  <strong style={{ color: "var(--color-text-main)", display: "block", marginBottom: "3px" }}>
                    2. 증빙 서류 자동 WebP 경량화 보관
                  </strong>
                  사업자등록증 사본 또는 재직증명서를 첨부하면 브라우저에서 즉시 경량화되어 암호화 저장소에 안전하게 보관됩니다.
                </div>
                <div style={{ padding: "12px", borderRadius: "12px", backgroundColor: "var(--bg-color-main)", border: "1px solid var(--color-border)" }}>
                  <strong style={{ color: "var(--color-text-main)", display: "block", marginBottom: "3px" }}>
                    3. 인증 완료 즉시 열리는 임원실 기능
                  </strong>
                  공식 인증 배지, 5가지 브랜드 커버 테마, 로고·채용 공고 배너, 급여·재무·시가총액 비공개 컨트롤이 활성화됩니다.
                </div>
              </div>
            </aside>
          </div>
        )}

        {/* TAB 3: 기업 프로필 꾸미기 & 재무 비공개 스튜디오 */}
        {activeTab === "studio" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
            {ownedBusinesses.length === 0 ? (
              <div
                className="card"
                style={{
                  padding: "46px 24px",
                  borderRadius: "18px",
                  border: "1px dashed var(--color-border)",
                  backgroundColor: "var(--bg-color-card)",
                  textAlign: "center",
                }}
              >
                <div style={{ fontSize: "2.2rem", marginBottom: "10px" }}>🎨</div>
                <h2 style={{ margin: "0 0 8px 0", fontSize: "1.15rem", fontWeight: 800 }}>
                  관리 가능한 공식 인증 기업이 없습니다
                </h2>
                <p style={{ margin: "0 0 18px 0", fontSize: "0.88rem", color: "var(--color-text-sub)" }}>
                  기업 공식 인증을 완료하면 이곳에서 브랜드 꾸미기와 급여·재무 지표 비공개 설정을 바로 적용할 수 있습니다.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("verify")}
                  style={{
                    padding: "11px 22px",
                    borderRadius: "12px",
                    border: "none",
                    backgroundColor: "var(--color-primary)",
                    color: "#ffffff",
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >
                  기업 공식 인증 신청하기 ➔
                </button>
              </div>
            ) : (
              <>
                {/* 보유 기업 선택 바 */}
                <div
                  className="card"
                  style={{
                    padding: "16px 20px",
                    borderRadius: "16px",
                    border: "1px solid var(--color-border)",
                    backgroundColor: "var(--bg-color-card)",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "12px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                    <label htmlFor="studio-company-select" style={{ fontWeight: 800, fontSize: "0.9rem" }}>
                      편집 중인 기업:
                    </label>
                    <select
                      id="studio-company-select"
                      value={selectedBNo}
                      onChange={(e) => setSelectedBNo(e.target.value)}
                      style={{
                        padding: "8px 12px",
                        borderRadius: "10px",
                        border: "1.5px solid var(--color-border)",
                        backgroundColor: "var(--bg-color-main)",
                        color: "var(--color-text-main)",
                        fontWeight: 700,
                        fontSize: "0.9rem",
                      }}
                    >
                      {ownedBusinesses.map((b) => (
                        <option key={b.bNo} value={b.bNo}>
                          {b.companyName} ({formatBNoDisplay(b.bNo)})
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedBNo && (
                    <Link
                      href={`/biz/${selectedBNo}`}
                      prefetch={false}
                      style={{
                        padding: "8px 14px",
                        borderRadius: "10px",
                        border: "1px solid var(--color-primary)",
                        backgroundColor: "var(--color-primary-light)",
                        color: "var(--color-primary)",
                        fontWeight: 800,
                        fontSize: "0.84rem",
                      }}
                    >
                      실제 기업 페이지에서 확인하기 ➔
                    </Link>
                  )}
                </div>

                {/* 공공데이터 무결성 원칙 배너 */}
                <div
                  style={{
                    padding: "14px 18px",
                    borderRadius: "14px",
                    backgroundColor: "var(--color-info-bg)",
                    border: "1px solid var(--color-info-border)",
                    color: "var(--color-info-text)",
                    fontSize: "0.86rem",
                    fontWeight: 700,
                    lineHeight: 1.55,
                  }}
                >
                  🛡️ 공공데이터 무결성 원칙: 국세청 납세상태·설립일·결산 매출 원천 수치는 임의 수정이나 허위 기재가 불가능하며, 공식 브랜드 꾸미기 및 민감 금액 지표 비공개 설정만 제공됩니다.
                </div>

                {studioLoading ? (
                  <div
                    className="card"
                    style={{
                      padding: "48px 20px",
                      borderRadius: "18px",
                      textAlign: "center",
                      color: "var(--color-text-desc)",
                    }}
                  >
                    기업 스튜디오 데이터를 불러오는 중입니다...
                  </div>
                ) : (
                  <form
                    id="workspace-studio-form"
                    onSubmit={handleSaveStudio}
                    className="exec-office-studio-grid"
                  >
                    <div style={{ display: "flex", flexDirection: "column", gap: "20px", minWidth: 0 }}>
                    {/* 읽기 전용 공식 등기/국세청 원천 요약 */}
                    {officialInfo && (
                      <div
                        className="card"
                        style={{
                          padding: "16px 20px",
                          borderRadius: "16px",
                          border: "1px solid var(--color-border)",
                          backgroundColor: "var(--bg-color-card)",
                        }}
                      >
                        <div style={{ fontSize: "0.78rem", fontWeight: 800, color: "var(--color-text-desc)", marginBottom: "8px" }}>
                          정부·공공기관 원천 데이터 (수정 불가 · 자동 동기화)
                        </div>
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
                            gap: "10px",
                            fontSize: "0.84rem",
                          }}
                        >
                          <div>
                            <span style={{ color: "var(--color-text-desc)" }}>상호: </span>
                            <strong>{officialInfo.companyName || "-"}</strong>
                          </div>
                          <div>
                            <span style={{ color: "var(--color-text-desc)" }}>대표자: </span>
                            <strong>{officialInfo.ceoName || "-"}</strong>
                          </div>
                          <div>
                            <span style={{ color: "var(--color-text-desc)" }}>개업일: </span>
                            <strong>{officialInfo.startDt || "-"}</strong>
                          </div>
                          <div>
                            <span style={{ color: "var(--color-text-desc)" }}>납세상태: </span>
                            <strong>{officialInfo.bStt || "계속사업자"}</strong>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* 브랜드 커버 테마 & 로고 미리보기 */}
                    <div
                      className="card"
                      style={{
                        padding: "24px",
                        borderRadius: "18px",
                        border: "1px solid var(--color-border)",
                        backgroundColor: "var(--bg-color-card)",
                        display: "flex",
                        flexDirection: "column",
                        gap: "18px",
                      }}
                    >
                      <h3 style={{ margin: 0, fontSize: "1.06rem", fontWeight: 800 }}>
                        1. 커버 테마 및 공식 로고
                      </h3>

                      {/* 실시간 배너 프리뷰 */}
                      <div
                        style={{
                          borderRadius: "16px",
                          padding: "22px",
                          background: activeThemeObj.gradient,
                          color: "#ffffff",
                          display: "flex",
                          alignItems: "center",
                          gap: "16px",
                          flexWrap: "wrap",
                        }}
                      >
                        <div
                          style={{
                            width: "64px",
                            height: "64px",
                            borderRadius: "16px",
                            backgroundColor: "rgba(255,255,255,0.95)",
                            color: "#0f172a",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            overflow: "hidden",
                            flexShrink: 0,
                            fontWeight: 900,
                            fontSize: "1.4rem",
                          }}
                        >
                          {logoDataUrl ? (
                            <img
                              src={logoDataUrl}
                              alt="기업 로고 미리보기"
                              style={{ width: "100%", height: "100%", objectFit: "contain" }}
                            />
                          ) : (
                            (officialInfo?.companyName || "기업").slice(0, 1)
                          )}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: "0.74rem", opacity: 0.85, fontWeight: 700 }}>
                            ✓ 공식 인증 기업 · 미리보기
                          </div>
                          <div style={{ fontSize: "1.2rem", fontWeight: 800, marginTop: "2px" }}>
                            {officialInfo?.companyName || formatBNoDisplay(selectedBNo)}
                          </div>
                          {tagline && (
                            <div style={{ fontSize: "0.86rem", opacity: 0.9, marginTop: "4px" }}>
                              {tagline}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* 5개 테마 선택기 */}
                      <div>
                        <div style={{ fontSize: "0.82rem", fontWeight: 700, marginBottom: "8px" }}>
                          이그제큐티브 커버 테마 선택
                        </div>
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                            gap: "10px",
                          }}
                        >
                          {COVER_THEMES.map((theme) => {
                            const selected = coverTheme === theme.id;
                            return (
                              <button
                                key={theme.id}
                                type="button"
                                onClick={() => setCoverTheme(theme.id)}
                                style={{
                                  padding: "10px 12px",
                                  borderRadius: "12px",
                                  border: selected
                                    ? "2px solid var(--color-primary)"
                                    : "1px solid var(--color-border)",
                                  backgroundColor: "var(--bg-color-main)",
                                  textAlign: "left",
                                  cursor: "pointer",
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "10px",
                                }}
                              >
                                <span
                                  style={{
                                    width: "24px",
                                    height: "24px",
                                    borderRadius: "8px",
                                    background: theme.gradient,
                                    flexShrink: 0,
                                  }}
                                />
                                <div>
                                  <div style={{ fontSize: "0.8rem", fontWeight: 800 }}>{theme.label}</div>
                                  <div style={{ fontSize: "0.7rem", color: "var(--color-text-desc)" }}>
                                    {theme.desc}
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* 로고 업로드 */}
                      <div>
                        <div style={{ fontSize: "0.82rem", fontWeight: 700, marginBottom: "6px" }}>
                          공식 로고 업로드 (자동 256px 리사이징 · PNG/JPEG/WEBP, 250KB 이하)
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={handleLogoUpload}
                            style={{ fontSize: "0.84rem" }}
                          />
                          {logoDataUrl && (
                            <button
                              type="button"
                              onClick={() => setLogoDataUrl(null)}
                              style={{
                                padding: "6px 12px",
                                borderRadius: "8px",
                                border: "1px solid var(--color-danger-border)",
                                backgroundColor: "transparent",
                                color: "var(--color-danger-text)",
                                fontSize: "0.78rem",
                                fontWeight: 700,
                                cursor: "pointer",
                              }}
                            >
                              로고 삭제
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* 기업 소개 · 문화 태그 · 연락처 */}
                    <div
                      className="card"
                      style={{
                        padding: "24px",
                        borderRadius: "18px",
                        border: "1px solid var(--color-border)",
                        backgroundColor: "var(--bg-color-card)",
                        display: "flex",
                        flexDirection: "column",
                        gap: "16px",
                      }}
                    >
                      <h3 style={{ margin: 0, fontSize: "1.06rem", fontWeight: 800 }}>
                        2. 공식 소개 · 조직 문화 태그 · 대표 연락처
                      </h3>

                      <div>
                        <label
                          htmlFor="studio-tagline"
                          style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "5px" }}
                        >
                          한 줄 슬로건 (최대 120자)
                        </label>
                        <input
                          id="studio-tagline"
                          type="text"
                          value={tagline}
                          onChange={(e) => setTagline(e.target.value)}
                          maxLength={120}
                          placeholder="예: 데이터로 기업의 투명한 의사결정을 돕는 B2B SaaS 기업"
                          style={{
                            width: "100%",
                            padding: "10px 12px",
                            borderRadius: "10px",
                            border: "1.5px solid var(--color-border)",
                            backgroundColor: "var(--bg-color-main)",
                            color: "var(--color-text-main)",
                            fontSize: "0.92rem",
                          }}
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="studio-intro"
                          style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "5px" }}
                        >
                          공식 기업 소개 (최대 2,000자)
                        </label>
                        <textarea
                          id="studio-intro"
                          value={customIntro}
                          onChange={(e) => setCustomIntro(e.target.value)}
                          rows={5}
                          maxLength={2000}
                          placeholder="주요 사업 영역, 핵심 제품·서비스, 파트너십 안내 등을 작성해 주세요."
                          style={{
                            width: "100%",
                            padding: "10px 12px",
                            borderRadius: "10px",
                            border: "1.5px solid var(--color-border)",
                            backgroundColor: "var(--bg-color-main)",
                            color: "var(--color-text-main)",
                            fontSize: "0.9rem",
                            resize: "vertical",
                          }}
                        />
                      </div>

                      {/* 문화·복지 태그 */}
                      <div>
                        <div style={{ fontSize: "0.8rem", fontWeight: 700, marginBottom: "6px" }}>
                          조직 문화 · 복지 태그 ({cultureTags.length}/8)
                        </div>
                        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "10px" }}>
                          {cultureTags.map((tag) => (
                            <span
                              key={tag}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "6px",
                                padding: "5px 10px",
                                borderRadius: "999px",
                                backgroundColor: "var(--color-primary-light)",
                                color: "var(--color-primary)",
                                fontSize: "0.8rem",
                                fontWeight: 700,
                              }}
                            >
                              #{tag}
                              <button
                                type="button"
                                onClick={() => handleRemoveCultureTag(tag)}
                                aria-label={`${tag} 태그 삭제`}
                                style={{
                                  border: "none",
                                  background: "none",
                                  color: "inherit",
                                  cursor: "pointer",
                                  fontWeight: 900,
                                  padding: 0,
                                }}
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>

                        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "8px" }}>
                          <input
                            type="text"
                            value={newTagInput}
                            onChange={(e) => setNewTagInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleAddCultureTag();
                              }
                            }}
                            maxLength={24}
                            placeholder="직접 입력 후 추가 (예: 자율출퇴근)"
                            style={{
                              flex: 1,
                              minWidth: "200px",
                              padding: "9px 12px",
                              borderRadius: "10px",
                              border: "1.5px solid var(--color-border)",
                              backgroundColor: "var(--bg-color-main)",
                              color: "var(--color-text-main)",
                              fontSize: "0.86rem",
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => handleAddCultureTag()}
                            style={{
                              padding: "9px 16px",
                              borderRadius: "10px",
                              border: "1px solid var(--color-border)",
                              backgroundColor: "var(--bg-color-main)",
                              fontWeight: 700,
                              fontSize: "0.84rem",
                              cursor: "pointer",
                            }}
                          >
                            + 태그 추가
                          </button>
                        </div>

                        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                          {PRESET_CULTURE_TAGS.filter((t) => !cultureTags.includes(t)).map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => handleAddCultureTag(preset)}
                              style={{
                                padding: "4px 9px",
                                borderRadius: "999px",
                                border: "1px dashed var(--color-border)",
                                backgroundColor: "transparent",
                                color: "var(--color-text-sub)",
                                fontSize: "0.75rem",
                                cursor: "pointer",
                              }}
                            >
                              + {preset}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px" }}>
                        <div>
                          <label
                            htmlFor="studio-phone"
                            style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "5px" }}
                          >
                            공식 대표 전화번호
                          </label>
                          <input
                            id="studio-phone"
                            type="text"
                            value={officialPhone}
                            onChange={(e) => setOfficialPhone(e.target.value)}
                            placeholder="예: 02-1234-5678"
                            style={{
                              width: "100%",
                              padding: "10px 12px",
                              borderRadius: "10px",
                              border: "1.5px solid var(--color-border)",
                              backgroundColor: "var(--bg-color-main)",
                              color: "var(--color-text-main)",
                              fontSize: "0.9rem",
                            }}
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="studio-website"
                            style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "5px" }}
                          >
                            공식 홈페이지 URL
                          </label>
                          <input
                            id="studio-website"
                            type="text"
                            value={officialWebsite}
                            onChange={(e) => setOfficialWebsite(e.target.value)}
                            placeholder="예: https://www.company.co.kr"
                            style={{
                              width: "100%",
                              padding: "10px 12px",
                              borderRadius: "10px",
                              border: "1.5px solid var(--color-border)",
                              backgroundColor: "var(--bg-color-main)",
                              color: "var(--color-text-main)",
                              fontSize: "0.9rem",
                            }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* 고용·채용 연계 모듈 */}
                    <div
                      className="card"
                      style={{
                        padding: "24px",
                        borderRadius: "18px",
                        border: "1px solid var(--color-border)",
                        backgroundColor: "var(--bg-color-card)",
                        display: "flex",
                        flexDirection: "column",
                        gap: "14px",
                      }}
                    >
                      <h3 style={{ margin: 0, fontSize: "1.06rem", fontWeight: 800 }}>
                        3. 고용 · 채용 연계 배너 설정
                      </h3>

                      <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                        {[
                          { id: "NONE" as const, label: "채용 배너 미노출" },
                          { id: "HIRING" as const, label: "🔥 적극 채용 중" },
                          { id: "ALWAYS" as const, label: "✨ 상시 인재 영입" },
                        ].map((opt) => {
                          const active = hiringStatus === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setHiringStatus(opt.id)}
                              style={{
                                padding: "9px 14px",
                                borderRadius: "10px",
                                border: active
                                  ? "1.5px solid var(--color-primary)"
                                  : "1px solid var(--color-border)",
                                backgroundColor: active
                                  ? "var(--color-primary-light)"
                                  : "var(--bg-color-main)",
                                color: active ? "var(--color-primary)" : "var(--color-text-main)",
                                fontWeight: 700,
                                fontSize: "0.84rem",
                                cursor: "pointer",
                              }}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>

                      {hiringStatus !== "NONE" && (
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px" }}>
                          <div>
                            <label
                              htmlFor="hiring-headline"
                              style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "5px" }}
                            >
                              채용 배너 문구 (최대 140자)
                            </label>
                            <input
                              id="hiring-headline"
                              type="text"
                              value={hiringHeadline}
                              onChange={(e) => setHiringHeadline(e.target.value)}
                              maxLength={140}
                              placeholder="예: 백엔드·프로덕트 디자이너 포지션 채용 중"
                              style={{
                                width: "100%",
                                padding: "10px 12px",
                                borderRadius: "10px",
                                border: "1.5px solid var(--color-border)",
                                backgroundColor: "var(--bg-color-main)",
                                color: "var(--color-text-main)",
                                fontSize: "0.9rem",
                              }}
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="hiring-url"
                              style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, marginBottom: "5px" }}
                            >
                              채용 페이지 / 공고 URL
                            </label>
                            <input
                              id="hiring-url"
                              type="text"
                              value={hiringUrl}
                              onChange={(e) => setHiringUrl(e.target.value)}
                              placeholder="예: https://company.co.kr/careers"
                              style={{
                                width: "100%",
                                padding: "10px 12px",
                                borderRadius: "10px",
                                border: "1.5px solid var(--color-border)",
                                backgroundColor: "var(--bg-color-main)",
                                color: "var(--color-text-main)",
                                fontSize: "0.9rem",
                              }}
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* 돈(급여·재무·밸류에이션) 비공개 컨트롤 */}
                    <div
                      className="card"
                      style={{
                        padding: "24px",
                        borderRadius: "18px",
                        border: "1px solid var(--color-border)",
                        backgroundColor: "var(--bg-color-card)",
                        display: "flex",
                        flexDirection: "column",
                        gap: "14px",
                      }}
                    >
                      <div>
                        <h3 style={{ margin: "0 0 4px 0", fontSize: "1.06rem", fontWeight: 800 }}>
                          4. 급여 · 재무 · 밸류에이션 비공개 컨트롤
                        </h3>
                        <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--color-text-sub)" }}>
                          비공개를 활성화하면 기업 상세페이지에서 해당 금액 수치·차트 대신 공식 관리자 요청에 따른 비공개 안내가 표시됩니다.
                        </p>
                      </div>

                      {[
                        {
                          id: "hide-salary",
                          title: "추정 평균연봉 · 국민연금 급여 비공개",
                          desc: "국민연금 고지금액 기반 추정 월급여·평균연봉 및 동종업종 연봉 비교 수치를 가립니다.",
                          checked: hideSalary,
                          onChange: setHideSalary,
                        },
                        {
                          id: "hide-financials",
                          title: "3개년 결산 매출 · 영업이익 · DART 재무 수치 비공개",
                          desc: "결산 매출액, 영업이익, 당기순이익, 자산·자본 재무 차트와 주요 지표를 가립니다.",
                          checked: hideFinancials,
                          onChange: setHideFinancials,
                        },
                        {
                          id: "hide-valuation",
                          title: "상장 시가총액 · 주가 밸류에이션 비공개",
                          desc: "상장 기업의 실시간 시가총액, 주가 및 상장 밸류에이션 카드를 가립니다.",
                          checked: hideValuation,
                          onChange: setHideValuation,
                        },
                      ].map((item) => (
                        <label
                          key={item.id}
                          htmlFor={item.id}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: "16px",
                            padding: "14px 16px",
                            borderRadius: "12px",
                            border: item.checked
                              ? "1.5px solid var(--color-primary)"
                              : "1px solid var(--color-border)",
                            backgroundColor: "var(--bg-color-main)",
                            cursor: "pointer",
                          }}
                        >
                          <div>
                            <div style={{ fontSize: "0.92rem", fontWeight: 800 }}>
                              {item.checked ? "🔒 " : "👁️ "}
                              {item.title}
                            </div>
                            <div style={{ fontSize: "0.78rem", color: "var(--color-text-sub)", marginTop: "3px" }}>
                              {item.desc}
                            </div>
                          </div>

                          <input
                            id={item.id}
                            type="checkbox"
                            checked={item.checked}
                            onChange={(e) => item.onChange(e.target.checked)}
                            style={{
                              width: "22px",
                              height: "22px",
                              accentColor: "var(--color-primary)",
                              flexShrink: 0,
                              cursor: "pointer",
                            }}
                          />
                        </label>
                      ))}
                    </div>

                    {studioError && (
                      <div
                        style={{
                          padding: "12px 14px",
                          borderRadius: "10px",
                          backgroundColor: "var(--color-danger-bg)",
                          border: "1px solid var(--color-danger-border)",
                          color: "var(--color-danger-text)",
                          fontSize: "0.84rem",
                          fontWeight: 600,
                        }}
                      >
                        ⚠️ {studioError}
                      </div>
                    )}

                    {studioSavedMsg && (
                      <div
                        style={{
                          padding: "12px 14px",
                          borderRadius: "10px",
                          backgroundColor: "var(--color-success-bg)",
                          border: "1px solid var(--color-success-border)",
                          color: "var(--color-success-text)",
                          fontSize: "0.86rem",
                          fontWeight: 700,
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: "10px",
                        }}
                      >
                        <span>✅ {studioSavedMsg}</span>
                        <Link
                          href={`/biz/${selectedBNo}`}
                          prefetch={false}
                          style={{
                            textDecoration: "underline",
                            fontWeight: 800,
                            color: "inherit",
                          }}
                        >
                          /biz/{selectedBNo} 바로 보기 ➔
                        </Link>
                      </div>
                    )}

                    <div style={{ display: "flex", justifyContent: "flex-end", gap: "12px", flexWrap: "wrap" }}>
                      <Link
                        href={`/biz/${selectedBNo}`}
                        prefetch={false}
                        style={{
                          padding: "13px 20px",
                          borderRadius: "12px",
                          border: "1px solid var(--color-border)",
                          backgroundColor: "var(--bg-color-card)",
                          color: "var(--color-text-main)",
                          fontWeight: 700,
                          fontSize: "0.92rem",
                        }}
                      >
                        상세페이지 열기
                      </Link>
                      <button
                        type="submit"
                        disabled={studioSaving}
                        className="btn-primary"
                        style={{
                          padding: "13px 28px",
                          borderRadius: "12px",
                          border: "none",
                          backgroundColor: "var(--color-primary)",
                          color: "#ffffff",
                          fontWeight: 800,
                          fontSize: "0.95rem",
                          cursor: studioSaving ? "wait" : "pointer",
                        }}
                      >
                        {studioSaving ? "저장 및 반영 중..." : "공식 프로필 저장하기"}
                      </button>
                    </div>
                    </div>

                    {/* 오른쪽 Sticky 실시간 기업 상세페이지 미리보기 */}
                    <aside className="exec-office-sticky" style={{ display: "flex", flexDirection: "column", gap: "16px", minWidth: 0 }}>
                      <div
                        className="card"
                        style={{
                          borderRadius: "20px",
                          border: "1px solid var(--color-border)",
                          backgroundColor: "var(--bg-color-card)",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            padding: "12px 18px",
                            borderBottom: "1px solid var(--color-border)",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: "8px",
                          }}
                        >
                          <span style={{ fontSize: "0.78rem", fontWeight: 800, color: "var(--color-primary)" }}>
                            👁️ 실시간 기업 상세페이지 미리보기
                          </span>
                          <button
                            type="submit"
                            form="workspace-studio-form"
                            disabled={studioSaving}
                            style={{
                              padding: "6px 12px",
                              borderRadius: "8px",
                              border: "none",
                              backgroundColor: "var(--color-primary)",
                              color: "#ffffff",
                              fontSize: "0.76rem",
                              fontWeight: 800,
                              cursor: studioSaving ? "wait" : "pointer",
                            }}
                          >
                            {studioSaving ? "저장 중..." : "즉시 저장"}
                          </button>
                        </div>

                        {/* 커버 배너 */}
                        <div
                          style={{
                            padding: "20px",
                            background: activeThemeObj.gradient,
                            color: "#ffffff",
                            display: "flex",
                            alignItems: "center",
                            gap: "14px",
                          }}
                        >
                          <div
                            style={{
                              width: "56px",
                              height: "56px",
                              borderRadius: "14px",
                              backgroundColor: "rgba(255,255,255,0.95)",
                              color: "#0f172a",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              overflow: "hidden",
                              flexShrink: 0,
                              fontWeight: 900,
                              fontSize: "1.25rem",
                            }}
                          >
                            {logoDataUrl ? (
                              <img
                                src={logoDataUrl}
                                alt="로고 실시간 미리보기"
                                style={{ width: "100%", height: "100%", objectFit: "contain" }}
                              />
                            ) : (
                              (officialInfo?.companyName || "기").slice(0, 1)
                            )}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: "0.72rem", opacity: 0.9, fontWeight: 700 }}>
                              ✓ 공식 관리자 인증 기업
                            </div>
                            <div style={{ fontSize: "1.12rem", fontWeight: 850 }}>
                              {officialInfo?.companyName || formatBNoDisplay(selectedBNo)}
                            </div>
                            {tagline && (
                              <div style={{ fontSize: "0.8rem", opacity: 0.9, marginTop: "3px" }}>
                                {tagline}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* 본문 미리보기 */}
                        <div style={{ padding: "18px", display: "flex", flexDirection: "column", gap: "12px" }}>
                          {customIntro ? (
                            <p
                              style={{
                                margin: 0,
                                fontSize: "0.82rem",
                                color: "var(--color-text-sub)",
                                lineHeight: 1.55,
                                whiteSpace: "pre-line",
                                maxHeight: "120px",
                                overflow: "hidden",
                              }}
                            >
                              {customIntro}
                            </p>
                          ) : (
                            <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--color-text-desc)" }}>
                              왼쪽에서 공식 기업 소개를 입력하면 이곳에 반영됩니다.
                            </p>
                          )}

                          {cultureTags.length > 0 && (
                            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                              {cultureTags.map((tag) => (
                                <span
                                  key={tag}
                                  style={{
                                    padding: "3px 9px",
                                    borderRadius: "999px",
                                    backgroundColor: "var(--color-primary-light)",
                                    color: "var(--color-primary)",
                                    fontSize: "0.74rem",
                                    fontWeight: 700,
                                  }}
                                >
                                  #{tag}
                                </span>
                              ))}
                            </div>
                          )}

                          {(officialPhone || officialWebsite) && (
                            <div
                              style={{
                                padding: "10px 12px",
                                borderRadius: "10px",
                                backgroundColor: "var(--bg-color-main)",
                                border: "1px solid var(--color-border)",
                                fontSize: "0.78rem",
                                display: "flex",
                                flexDirection: "column",
                                gap: "4px",
                              }}
                            >
                              {officialPhone && <div>📞 대표번호: {officialPhone}</div>}
                              {officialWebsite && <div>🌐 홈페이지: {officialWebsite}</div>}
                            </div>
                          )}

                          {hiringStatus !== "NONE" && (
                            <div
                              style={{
                                padding: "10px 12px",
                                borderRadius: "10px",
                                backgroundColor: "var(--color-success-bg)",
                                border: "1px solid var(--color-success-border)",
                                color: "var(--color-success-text)",
                                fontSize: "0.79rem",
                                fontWeight: 800,
                              }}
                            >
                              {hiringStatus === "HIRING" ? "🔥 적극 채용 중" : "✨ 상시 인재 영입"}
                              {hiringHeadline ? ` · ${hiringHeadline}` : ""}
                            </div>
                          )}

                          <div
                            style={{
                              padding: "10px 12px",
                              borderRadius: "10px",
                              backgroundColor: "var(--bg-color-main)",
                              border: "1px solid var(--color-border)",
                              fontSize: "0.76rem",
                              display: "flex",
                              flexDirection: "column",
                              gap: "4px",
                            }}
                          >
                            <div style={{ fontWeight: 800, color: "var(--color-text-main)" }}>
                              민감 금액 노출 상태
                            </div>
                            <div style={{ color: "var(--color-text-sub)" }}>
                              {hideSalary ? "🔒 평균연봉·급여 비공개" : "👁️ 평균연봉·급여 공개"}
                            </div>
                            <div style={{ color: "var(--color-text-sub)" }}>
                              {hideFinancials ? "🔒 결산 재무 수치 비공개" : "👁️ 결산 재무 수치 공개"}
                            </div>
                            <div style={{ color: "var(--color-text-sub)" }}>
                              {hideValuation ? "🔒 시가총액·주가 비공개" : "👁️ 시가총액·주가 공개"}
                            </div>
                          </div>
                        </div>
                      </div>
                    </aside>
                  </form>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
