"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { vibrateDevice, useAppModalBack } from "@/lib/appBridge";
import {
  loadMyCompanyProfile,
  saveMyCompanyProfile,
  formatBizNoDash,
  type MyCompanyProfile,
} from "@/lib/myCompanyProfile";

interface QuickContractModalProps {
  business: {
    b_no: string;
    b_nm: string;
    b_owner?: string;
    b_adr?: string;
    b_sector?: string;
  };
  bStt?: string | null;
  bSttCd?: string | null;
  closeDate?: string | null;
  isClosedOrSuspended?: boolean;
  replacementHref?: string;
  alternativeCompanies?: Array<{ bNo: string; name: string; sector?: string }>;
}

type OptionTone = "info" | "success" | "warning" | "danger" | "accent";

const TONE_TOKENS: Record<OptionTone, { text: string; bg: string; border: string }> = {
  info: {
    text: "var(--color-info-text)",
    bg: "var(--color-info-bg)",
    border: "var(--color-info-border)",
  },
  success: {
    text: "var(--color-success-text)",
    bg: "var(--color-success-bg)",
    border: "var(--color-success-border)",
  },
  warning: {
    text: "var(--color-warning-text)",
    bg: "var(--color-warning-bg)",
    border: "var(--color-warning-border)",
  },
  danger: {
    text: "var(--color-danger-text)",
    bg: "var(--color-danger-bg)",
    border: "var(--color-danger-border)",
  },
  accent: {
    text: "var(--color-accent-text)",
    bg: "var(--color-accent-bg)",
    border: "var(--color-accent-border)",
  },
};

const TEMPLATE_OPTIONS: Array<{
  id: string;
  title: string;
  badge: string;
  desc: string;
  icon: string;
  tone: OptionTone;
}> = [
  {
    id: "generic_partnership",
    title: "용역 표준계약서",
    badge: "가장 인기",
    desc: "외주 용역, 개발, 디자인, 컨설팅 계약 시 상대방 기업 정보 자동 매핑",
    icon: "📝",
    tone: "info",
  },
  {
    id: "estimate",
    title: "표준 견적서",
    badge: "영업 필수",
    desc: "공급받는 자(수신처)에 해당 기업 정보를 자동 입력하여 바로 견적서 발송",
    icon: "💼",
    tone: "success",
  },
  {
    id: "order",
    title: "표준 발주서",
    badge: "구매/자재",
    desc: "공급처 기업 정보가 자동 반영된 정식 발주서 생성",
    icon: "📦",
    tone: "warning",
  },
  {
    id: "generic_gov_transaction_statement",
    title: "거래명세서",
    badge: "세무/정산",
    desc: "물품 납품 및 서비스 제공 후 즉시 청구 가능한 거래명세서",
    icon: "🧾",
    tone: "accent",
  },
  {
    id: "generic_nda",
    title: "비밀유지계약서 (NDA)",
    badge: "보안/미팅",
    desc: "기술 미팅이나 프로젝트 사전 제휴 시 필수인 법적 기밀유지 서약",
    icon: "🔒",
    tone: "danger",
  },
  {
    id: "generic_gov_mou",
    title: "업무제휴 협약서 (MOU)",
    badge: "신규 제휴",
    desc: "기업 간 전략적 제휴 및 상호 협력을 위한 기본 양해각서",
    icon: "🤝",
    tone: "accent",
  },
  {
    id: "power_of_attorney",
    title: "위임장",
    badge: "대리 행정",
    desc: "업무 대리인 선임 및 권한 위임 공문서",
    icon: "📜",
    tone: "info",
  },
  {
    id: "generic_gov_demand_letter",
    title: "최고장 (대금 독촉장)",
    badge: "미수금 회수",
    desc: "미지급 대금 청구 및 법적 조치 예고를 위한 표준 최고장",
    icon: "📬",
    tone: "danger",
  },
  {
    id: "contract",
    title: "표준 근로계약서",
    badge: "인사/노무",
    desc: "고용노동부 표준 양식에 해당 사업장 정보(상호·주소·대표자) 자동 입력",
    icon: "📋",
    tone: "info",
  },
  {
    id: "employment_certificate",
    title: "재직증명서",
    badge: "인사 발급",
    desc: "금융기관·관공서 제출용 표준 재직증명서에 회사 정보 자동 반영",
    icon: "🪪",
    tone: "success",
  },
  {
    id: "resignation",
    title: "표준 사직서",
    badge: "퇴직/인사",
    desc: "결재란·인수인계 조항이 포함된 표준 사직서에 소속 회사 정보 자동 매핑",
    icon: "📄",
    tone: "accent",
  },
];

const INLINE_QUICK_LINKS = [
  { id: "generic_partnership", label: "용역계약서" },
  { id: "estimate", label: "표준견적서" },
  { id: "order", label: "표준발주서" },
  { id: "generic_nda", label: "비밀유지계약서(NDA)" },
  { id: "contract", label: "근로계약서" },
];

export default function QuickContractModal({
  business,
  bStt,
  bSttCd,
  closeDate,
  isClosedOrSuspended = false,
  replacementHref = "/directory",
  alternativeCompanies = [],
}: QuickContractModalProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [direction, setDirection] = useState<"me_to_them" | "them_to_me">("me_to_them");
  const [myCompany, setMyCompany] = useState<MyCompanyProfile | null>(null);
  const [editingMyCompany, setEditingMyCompany] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftBizNo, setDraftBizNo] = useState("");
  const [draftOwner, setDraftOwner] = useState("");
  const [draftAddress, setDraftAddress] = useState("");
  const [draftPhone, setDraftPhone] = useState("");

  useAppModalBack(isOpen, () => setIsOpen(false));

  useEffect(() => {
    if (!isOpen) return;
    const saved = loadMyCompanyProfile();
    setMyCompany(saved);
    if (saved) {
      setDraftName(saved.companyName);
      setDraftBizNo(saved.bizNo);
      setDraftOwner(saved.ownerName);
      setDraftAddress(saved.address);
      setDraftPhone(saved.phone);
    }
  }, [isOpen]);

  const handleOpen = () => {
    vibrateDevice(30);
    setIsOpen(true);
  };

  const handleSaveMyCompany = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftName.trim() && !draftBizNo.trim()) return;
    const saved = saveMyCompanyProfile({
      companyName: draftName.trim(),
      bizNo: formatBizNoDash(draftBizNo),
      ownerName: draftOwner.trim(),
      address: draftAddress.trim(),
      phone: draftPhone.trim(),
      sector: myCompany?.sector || "",
    });
    if (saved) {
      setMyCompany(saved);
      setEditingMyCompany(false);
      vibrateDevice(25);
    }
  };

  /**
   * 표준 <a href="/form/[id]"> 정규 URL 구조를 그대로 유지하여 크롤링 효율을 극대화하면서,
   * 실제 사용자 클릭 시에는 sessionStorage를 통해 거래처(+ 내 회사) 양방향 자동 바인딩을 수행합니다.
   */
  const handlePreparePrefill = () => {
    vibrateDevice(40);
    try {
      const cleanBNo = business.b_no.replace(/[^0-9]/g, "");
      const formattedBNo = cleanBNo.replace(/(\d{3})(\d{2})(\d{5})/, "$1-$2-$3");
      const activeMyCompany = myCompany || loadMyCompanyProfile();
      window.sessionStorage.setItem(
        "maumdata_prefill_partyB",
        JSON.stringify({
          partyB_name: business.b_nm || "",
          partyB_bno: formattedBNo,
          partyB_owner: business.b_owner || "",
          partyB_address: business.b_adr || "",
          partyB_sector: business.b_sector || "",
          direction,
          myCompany: activeMyCompany
            ? {
                name: activeMyCompany.companyName,
                bno: activeMyCompany.bizNo,
                ceo: activeMyCompany.ownerName,
                address: activeMyCompany.address,
                phone: activeMyCompany.phone,
              }
            : null,
          ts: Date.now(),
        })
      );
    } catch {}
  };

  if (isClosedOrSuspended) {
    const statusLabel =
      bSttCd === "03" || Boolean(bStt?.includes("폐업"))
        ? "폐업"
        : bSttCd === "02" || Boolean(bStt?.includes("휴업"))
          ? "휴업"
          : "폐업·파산";

    return (
      <div
        role="alert"
        style={{
          background: "linear-gradient(135deg, rgba(220, 38, 38, 0.08) 0%, rgba(239, 68, 68, 0.03) 100%)",
          border: "1.5px solid var(--color-danger-border)",
          borderRadius: "16px",
          padding: "20px",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", gap: "12px" }}>
          <div
            aria-hidden="true"
            style={{
              width: "42px",
              height: "42px",
              borderRadius: "12px",
              backgroundColor: "var(--color-danger-bg)",
              border: "1px solid var(--color-danger-border)",
              color: "var(--color-danger-text)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "1.25rem",
              flexShrink: 0,
            }}
          >
            🔒
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
              <span style={{ fontSize: "1.02rem", fontWeight: 850, color: "var(--color-danger-text)" }}>
                신규 거래 서식 1초 생성 잠금 ({statusLabel} 거래처)
              </span>
              {closeDate && (
                <span
                  style={{
                    fontSize: "0.72rem",
                    fontWeight: 700,
                    padding: "2px 8px",
                    borderRadius: "999px",
                    backgroundColor: "var(--color-danger-bg)",
                    border: "1px solid var(--color-danger-border)",
                    color: "var(--color-danger-text)",
                  }}
                >
                  폐업·종료 기준 {closeDate}
                </span>
              )}
            </div>
            <p
              style={{
                margin: "6px 0 0 0",
                fontSize: "0.84rem",
                color: "var(--color-text-sub)",
                lineHeight: 1.55,
                wordBreak: "keep-all",
              }}
            >
              <strong>{business.b_nm}</strong>은(는) 현재 <strong>{statusLabel}·파산 관련 상태</strong>로 확인되어 신규 용역계약서·견적서·발주서 1초 자동 생성을 차단했습니다. 매입세액 불공제 및 미수금 사고 예방을 위해 정상 계속사업자 여부를 확인하세요.
            </p>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "8px",
            alignItems: "center",
            paddingTop: "10px",
            borderTop: "1px dashed var(--color-danger-border)",
          }}
        >
          <Link
            href={replacementHref}
            prefetch={false}
            className="btn-primary"
            style={{
              textDecoration: "none",
              fontSize: "0.83rem",
              fontWeight: 800,
              padding: "9px 14px",
              borderRadius: "10px",
            }}
          >
            동일 업종·지역 정상 기업 더 보기 ➔
          </Link>
          <Link
            href="/form/generic_certification_of_contents"
            prefetch={false}
            onClick={handlePreparePrefill}
            style={{
              textDecoration: "none",
              fontSize: "0.82rem",
              fontWeight: 700,
              padding: "9px 14px",
              borderRadius: "10px",
              border: "1px solid var(--color-danger-border)",
              backgroundColor: "var(--bg-color-card)",
              color: "var(--color-danger-text)",
            }}
          >
            채권 정리용 내용증명 작성 ➔
          </Link>
        </div>

        {alternativeCompanies.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px" }}>
            <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text-desc)" }}>
              대체 추천 계속사업자:
            </span>
            {alternativeCompanies.slice(0, 3).map((alt) => (
              <Link
                key={alt.bNo}
                href={`/biz/${alt.bNo}`}
                prefetch={false}
                style={{
                  fontSize: "0.77rem",
                  fontWeight: 700,
                  padding: "4px 10px",
                  borderRadius: "999px",
                  backgroundColor: "var(--bg-color-card)",
                  border: "1px solid var(--color-border)",
                  color: "var(--color-text-main)",
                  textDecoration: "none",
                }}
              >
                ✓ {alt.name}
              </Link>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      {/* 1. 기업 상세 페이지 내 인터랙티브 배너 (초기 SSR에 표준 <a href> 직링크 포함) */}
      <div
        style={{
          background: "linear-gradient(135deg, rgba(37, 99, 235, 0.08) 0%, rgba(59, 130, 246, 0.03) 100%)",
          border: "1.5px solid rgba(37, 99, 235, 0.2)",
          borderRadius: "16px",
          padding: "18px 20px",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
          boxShadow: "0 4px 12px rgba(37, 99, 235, 0.05)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "14px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div
              style={{
                width: "44px",
                height: "44px",
                borderRadius: "12px",
                background: "linear-gradient(135deg, #2563eb, #3b82f6)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "1.4rem",
                color: "#ffffff",
                boxShadow: "0 4px 10px rgba(37, 99, 235, 0.3)",
                flexShrink: 0,
              }}
            >
              📑
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                <span style={{ fontSize: "1.05rem", fontWeight: 800, color: "var(--color-text-main)" }}>
                  {business.b_nm} 맞춤 서식 1초 생성
                </span>
                <span
                  style={{
                    fontSize: "0.7rem",
                    padding: "2px 6px",
                    borderRadius: "4px",
                    background: "#2563eb",
                    color: "#fff",
                    fontWeight: 700,
                  }}
                >
                  자동 바인딩
                </span>
              </div>
              <p style={{ margin: "2px 0 0 0", fontSize: "0.85rem", color: "var(--color-text-sub)" }}>
                사업자번호, 대표자, 주소가 채워진 <strong>용역계약서·견적서·발주서</strong>를 즉시 작성합니다.
              </p>
            </div>
          </div>

          <button
            onClick={handleOpen}
            type="button"
            style={{
              background: "linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)",
              color: "#ffffff",
              border: "none",
              borderRadius: "10px",
              padding: "10px 18px",
              fontSize: "0.92rem",
              fontWeight: 700,
              cursor: "pointer",
              boxShadow: "0 4px 12px rgba(37, 99, 235, 0.25)",
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              transition: "all 0.2s ease",
            }}
          >
            <span>서식 선택 팝업</span>
            <span style={{ fontSize: "1.1rem" }}>➔</span>
          </button>
        </div>

        {/* 크롤러 및 원클릭 사용자를 위한 표준 <a href> 바로가기 알약 링크 */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "6px",
            paddingTop: "8px",
            borderTop: "1px dashed rgba(37, 99, 235, 0.2)",
          }}
        >
          <span style={{ fontSize: "0.76rem", fontWeight: 700, color: "var(--color-text-desc)", marginRight: "2px" }}>
            빠른 작성:
          </span>
          {INLINE_QUICK_LINKS.map((q) => (
            <Link
              key={q.id}
              href={`/form/${q.id}`}
              prefetch={false}
              onClick={handlePreparePrefill}
              style={{
                fontSize: "0.78rem",
                fontWeight: 700,
                color: "var(--color-info-text)",
                backgroundColor: "var(--color-info-bg)",
                border: "1px solid var(--color-info-border)",
                borderRadius: "20px",
                padding: "3px 10px",
                textDecoration: "none",
              }}
            >
              {q.label}
            </Link>
          ))}
          <Link
            href="/form"
            prefetch={false}
            style={{
              fontSize: "0.78rem",
              fontWeight: 700,
              color: "var(--color-text-sub)",
              marginLeft: "auto",
              textDecoration: "none",
            }}
          >
            전체 무료서식 ➔
          </Link>
        </div>
      </div>

      {/* 2. 팝업 모달 (내부 항목도 모두 표준 <Link href> 구조로 구현) */}
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setIsOpen(false)}
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(6px)",
            zIndex: 9999,
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center",
            padding: "0",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: "var(--color-card)",
              width: "100%",
              maxWidth: "600px",
              borderTopLeftRadius: "24px",
              borderTopRightRadius: "24px",
              padding: "24px 20px 32px 20px",
              maxHeight: "85vh",
              overflowY: "auto",
              boxShadow: "0 -10px 30px rgba(0,0,0,0.2)",
              animation: "slideUp 0.25s cubic-bezier(0.16, 1, 0.3, 1)",
            }}
          >
            <div className="modal-drag-handle" style={{ display: "flex", justifyContent: "center", marginBottom: "12px" }}>
              <div style={{ width: "40px", height: "4px", borderRadius: "2px", backgroundColor: "var(--color-border)" }} />
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "14px" }}>
              <div>
                <span style={{ fontSize: "0.8rem", color: "var(--color-info-text)", fontWeight: 700, letterSpacing: "0.5px" }}>
                  SMART DOCUMENT AUTOMATION
                </span>
                <h3 style={{ margin: "4px 0 0 0", fontSize: "1.25rem", fontWeight: 800, color: "var(--color-text-main)" }}>
                  {business.b_nm} 관련 서식 선택
                </h3>
                <p style={{ margin: "4px 0 0 0", fontSize: "0.85rem", color: "var(--color-text-sub)" }}>
                  내 회사(공급자)와 거래처(수신처) 정보를 서식에 양방향으로 1초 자동 입력합니다.
                </p>
              </div>
              <button
                onClick={() => setIsOpen(false)}
                type="button"
                aria-label="모달 닫기"
                style={{
                  background: "none",
                  border: "none",
                  fontSize: "1.5rem",
                  color: "var(--color-text-desc)",
                  cursor: "pointer",
                  padding: "4px 8px",
                }}
              >
                ✕
              </button>
            </div>

            {/* 양방향 자동 채움 (우리 회사 ↔ 거래처) 컨트롤 바 */}
            <div
              style={{
                marginBottom: "16px",
                padding: "13px 14px",
                borderRadius: "14px",
                backgroundColor: "var(--bg-color-main)",
                border: "1px solid var(--color-border)",
                display: "flex",
                flexDirection: "column",
                gap: "10px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
                <span style={{ fontSize: "0.82rem", fontWeight: 800, color: "var(--color-text-main)" }}>
                  ⚡ 양방향 자동 채움 방향
                </span>
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={() => setDirection("me_to_them")}
                    style={{
                      padding: "5px 10px",
                      borderRadius: "8px",
                      fontSize: "0.75rem",
                      fontWeight: 700,
                      cursor: "pointer",
                      border: direction === "me_to_them" ? "1px solid var(--color-primary)" : "1px solid var(--color-border)",
                      backgroundColor: direction === "me_to_them" ? "var(--color-primary)" : "var(--bg-color-card)",
                      color: direction === "me_to_them" ? "#ffffff" : "var(--color-text-sub)",
                    }}
                  >
                    우리 회사 → 거래처(수신)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDirection("them_to_me")}
                    style={{
                      padding: "5px 10px",
                      borderRadius: "8px",
                      fontSize: "0.75rem",
                      fontWeight: 700,
                      cursor: "pointer",
                      border: direction === "them_to_me" ? "1px solid var(--color-primary)" : "1px solid var(--color-border)",
                      backgroundColor: direction === "them_to_me" ? "var(--color-primary)" : "var(--bg-color-card)",
                      color: direction === "them_to_me" ? "#ffffff" : "var(--color-text-sub)",
                    }}
                  >
                    거래처(공급) → 우리 회사
                  </button>
                </div>
              </div>

              {!editingMyCompany ? (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", fontSize: "0.8rem" }}>
                  <div style={{ color: "var(--color-text-sub)", minWidth: 0 }}>
                    {myCompany ? (
                      <>
                        🏢 내 회사:{" "}
                        <strong style={{ color: "var(--color-text-main)" }}>
                          {myCompany.companyName}
                        </strong>
                        {myCompany.bizNo ? ` (${myCompany.bizNo})` : ""}
                      </>
                    ) : (
                      <span>내 회사 기본 정보를 1회 저장하면 견적서·계약서가 3초 만에 완성됩니다.</span>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                    <button
                      type="button"
                      onClick={() => setEditingMyCompany(true)}
                      style={{
                        padding: "5px 10px",
                        borderRadius: "8px",
                        border: "1px solid var(--color-border)",
                        backgroundColor: "var(--bg-color-card)",
                        color: "var(--color-primary)",
                        fontSize: "0.76rem",
                        fontWeight: 700,
                        cursor: "pointer",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {myCompany ? "수정" : "+ 내 회사 등록"}
                    </button>
                    <Link
                      href="/workspace"
                      prefetch={false}
                      style={{
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        color: "var(--color-text-desc)",
                        textDecoration: "underline",
                        whiteSpace: "nowrap",
                      }}
                    >
                      공식 인증
                    </Link>
                  </div>
                </div>
              ) : (
                <form
                  onSubmit={handleSaveMyCompany}
                  style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "7px" }}
                >
                  <input
                    type="text"
                    placeholder="우리 회사명"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    style={{
                      padding: "7px 10px",
                      borderRadius: "8px",
                      border: "1px solid var(--color-border)",
                      backgroundColor: "var(--bg-color-card)",
                      color: "var(--color-text-main)",
                      fontSize: "0.8rem",
                    }}
                  />
                  <input
                    type="text"
                    placeholder="사업자번호"
                    value={draftBizNo}
                    onChange={(e) => setDraftBizNo(e.target.value)}
                    style={{
                      padding: "7px 10px",
                      borderRadius: "8px",
                      border: "1px solid var(--color-border)",
                      backgroundColor: "var(--bg-color-card)",
                      color: "var(--color-text-main)",
                      fontSize: "0.8rem",
                    }}
                  />
                  <input
                    type="text"
                    placeholder="대표자명"
                    value={draftOwner}
                    onChange={(e) => setDraftOwner(e.target.value)}
                    style={{
                      padding: "7px 10px",
                      borderRadius: "8px",
                      border: "1px solid var(--color-border)",
                      backgroundColor: "var(--bg-color-card)",
                      color: "var(--color-text-main)",
                      fontSize: "0.8rem",
                    }}
                  />
                  <input
                    type="text"
                    placeholder="연락처"
                    value={draftPhone}
                    onChange={(e) => setDraftPhone(e.target.value)}
                    style={{
                      padding: "7px 10px",
                      borderRadius: "8px",
                      border: "1px solid var(--color-border)",
                      backgroundColor: "var(--bg-color-card)",
                      color: "var(--color-text-main)",
                      fontSize: "0.8rem",
                    }}
                  />
                  <input
                    type="text"
                    placeholder="사업장 주소"
                    value={draftAddress}
                    onChange={(e) => setDraftAddress(e.target.value)}
                    style={{
                      gridColumn: "1 / -1",
                      padding: "7px 10px",
                      borderRadius: "8px",
                      border: "1px solid var(--color-border)",
                      backgroundColor: "var(--bg-color-card)",
                      color: "var(--color-text-main)",
                      fontSize: "0.8rem",
                    }}
                  />
                  <div style={{ gridColumn: "1 / -1", display: "flex", justifyContent: "flex-end", gap: "6px" }}>
                    <button
                      type="button"
                      onClick={() => setEditingMyCompany(false)}
                      style={{
                        padding: "6px 12px",
                        borderRadius: "8px",
                        border: "1px solid var(--color-border)",
                        backgroundColor: "var(--bg-color-card)",
                        color: "var(--color-text-sub)",
                        fontSize: "0.78rem",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      취소
                    </button>
                    <button
                      type="submit"
                      style={{
                        padding: "6px 12px",
                        borderRadius: "8px",
                        border: "none",
                        backgroundColor: "var(--color-primary)",
                        color: "#ffffff",
                        fontSize: "0.78rem",
                        fontWeight: 800,
                        cursor: "pointer",
                      }}
                    >
                      저장
                    </button>
                  </div>
                </form>
              )}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {TEMPLATE_OPTIONS.map((item) => {
                const tone = TONE_TOKENS[item.tone];
                return (
                <Link
                  key={item.id}
                  href={`/form/${item.id}`}
                  prefetch={false}
                  onClick={handlePreparePrefill}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "14px",
                    padding: "14px 16px",
                    borderRadius: "14px",
                    border: "1px solid var(--color-border)",
                    backgroundColor: "var(--bg-color-main)",
                    cursor: "pointer",
                    textDecoration: "none",
                    color: "inherit",
                    transition: "all 0.15s ease",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = tone.border;
                    e.currentTarget.style.transform = "translateY(-1px)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = "var(--color-border)";
                    e.currentTarget.style.transform = "none";
                  }}
                >
                  <div
                    style={{
                      width: "42px",
                      height: "42px",
                      borderRadius: "10px",
                      backgroundColor: tone.bg,
                      color: tone.text,
                      border: `1px solid ${tone.border}`,
                      fontSize: "1.3rem",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    {item.icon}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "2px", flexWrap: "wrap" }}>
                      <span style={{ fontWeight: 700, fontSize: "0.95rem", color: "var(--color-text-main)" }}>
                        {item.title}
                      </span>
                      <span
                        style={{
                          fontSize: "0.68rem",
                          padding: "1px 6px",
                          borderRadius: "4px",
                          backgroundColor: tone.bg,
                          color: tone.text,
                          border: `1px solid ${tone.border}`,
                          fontWeight: 700,
                        }}
                      >
                        {item.badge}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: "0.8rem",
                        color: "var(--color-text-sub)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {item.desc}
                    </div>
                  </div>
                  <span style={{ color: "var(--color-text-desc)", fontSize: "1.1rem" }}>➔</span>
                </Link>
                );
              })}
            </div>

            <div style={{ marginTop: "16px", textAlign: "center" }}>
              <Link
                href="/form"
                prefetch={false}
                onClick={() => vibrateDevice(20)}
                style={{
                  color: "var(--color-info-text)",
                  fontSize: "0.85rem",
                  fontWeight: 600,
                  textDecoration: "underline",
                }}
              >
                전체 480여 개 서식 보러가기
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
