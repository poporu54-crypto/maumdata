import type {
  BusinessCustomProfile,
  CoverThemeId,
} from "@/lib/businessOwnerDb";

export interface WorkspaceContractSummary {
  total: number;
  completed: number;
  pending: number;
  recent: Array<{
    id: string;
    title: string;
    status: string;
    counterparty: string;
    createdAt: string;
  }>;
}

export interface CoverThemeMeta {
  id: CoverThemeId;
  label: string;
  desc: string;
  gradient: string;
  swatch: string;
}

export const COVER_THEMES: CoverThemeMeta[] = [
  {
    id: "executive-navy",
    label: "이그제큐티브 네이비",
    desc: "신뢰감 있는 딥 네이비",
    gradient: "linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)",
    swatch: "#1e3a8a",
  },
  {
    id: "slate-platinum",
    label: "슬레이트 플래티넘",
    desc: "모던 메탈릭 그레이",
    gradient: "linear-gradient(135deg, #1e293b 0%, #475569 100%)",
    swatch: "#475569",
  },
  {
    id: "emerald-growth",
    label: "에메랄드 그로스",
    desc: "친환경·성장 기업 톤",
    gradient: "linear-gradient(135deg, #064e3b 0%, #047857 100%)",
    swatch: "#047857",
  },
  {
    id: "royal-indigo",
    label: "로얄 인디고",
    desc: "테크·혁신 브랜드 톤",
    gradient: "linear-gradient(135deg, #312e81 0%, #4338ca 100%)",
    swatch: "#4338ca",
  },
  {
    id: "warm-obsidian",
    label: "웜 옵시디언",
    desc: "프리미엄 블랙·차콜",
    gradient: "linear-gradient(135deg, #18181b 0%, #3f3f46 100%)",
    swatch: "#27272a",
  },
];

export const PRESET_CULTURE_TAGS = [
  "주4.5일제",
  "유연근무제",
  "재택근무",
  "성과급",
  "스톡옵션",
  "복지포인트",
  "중식지원",
  "직무교육비",
];

export function formatBNoDisplay(bNo: string): string {
  const digits = bNo.replace(/[^0-9]/g, "");
  if (digits.length !== 10) return bNo;
  return `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`;
}

export interface ProfileChecklistResult {
  items: Array<{ key: string; label: string; done: boolean }>;
  completedCount: number;
  totalCount: number;
  percent: number;
}

export function computeProfileChecklist(
  profile: BusinessCustomProfile | null | undefined
): ProfileChecklistResult {
  const items = [
    { key: "logo", label: "공식 기업 로고 등록", done: Boolean(profile?.logoDataUrl) },
    {
      key: "tagline",
      label: "대표 한 줄 슬로건 작성",
      done: Boolean(profile?.tagline && profile.tagline.trim().length > 0),
    },
    {
      key: "customIntro",
      label: "공식 사업·제품 소개 입력",
      done: Boolean(profile?.customIntro && profile.customIntro.trim().length > 0),
    },
    {
      key: "cultureTags",
      label: "조직 문화·복지 태그 설정",
      done: Boolean(profile?.cultureTags && profile.cultureTags.length > 0),
    },
    {
      key: "officialPhone",
      label: "공식 대표 전화번호 검수",
      done: Boolean(profile?.officialPhone && profile.officialPhone.trim().length > 0),
    },
    {
      key: "officialWebsite",
      label: "공식 홈페이지 URL 연결",
      done: Boolean(profile?.officialWebsite && profile.officialWebsite.trim().length > 0),
    },
    {
      key: "hiring",
      label: "채용 연계 배너 설정",
      done: Boolean(profile?.hiringStatus && profile.hiringStatus !== "NONE"),
    },
  ];
  const completedCount = items.filter((item) => item.done).length;
  const totalCount = items.length;
  const percent = Math.round((completedCount / totalCount) * 100);
  return { items, completedCount, totalCount, percent };
}
