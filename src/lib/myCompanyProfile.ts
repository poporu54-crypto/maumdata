export interface MyCompanyProfile {
  companyName: string;
  bizNo: string;
  ownerName: string;
  address: string;
  phone: string;
  sector: string;
  updatedAt: string;
}

const STORAGE_KEY = "maumdata_my_company_profile_v1";

export function formatBizNoDash(raw: string): string {
  const digits = String(raw || "").replace(/[^0-9]/g, "").slice(0, 10);
  if (digits.length === 10) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`;
  }
  return raw;
}

export function loadMyCompanyProfile(): MyCompanyProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MyCompanyProfile>;
    if (!parsed || typeof parsed !== "object") return null;
    const companyName = String(parsed.companyName || "").trim();
    const bizNo = String(parsed.bizNo || "").trim();
    if (!companyName && !bizNo) return null;
    return {
      companyName,
      bizNo: formatBizNoDash(bizNo),
      ownerName: String(parsed.ownerName || "").trim(),
      address: String(parsed.address || "").trim(),
      phone: String(parsed.phone || "").trim(),
      sector: String(parsed.sector || "").trim(),
      updatedAt: String(parsed.updatedAt || new Date().toISOString()),
    };
  } catch {
    return null;
  }
}

export function saveMyCompanyProfile(profile: Omit<MyCompanyProfile, "updatedAt">): MyCompanyProfile | null {
  if (typeof window === "undefined") return null;
  const saved: MyCompanyProfile = {
    companyName: String(profile.companyName || "").trim(),
    bizNo: formatBizNoDash(profile.bizNo || ""),
    ownerName: String(profile.ownerName || "").trim(),
    address: String(profile.address || "").trim(),
    phone: String(profile.phone || "").trim(),
    sector: String(profile.sector || "").trim(),
    updatedAt: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch {
    return null;
  }
  return saved;
}

export function clearMyCompanyProfile(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
