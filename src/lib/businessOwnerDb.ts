import { pool } from "@/lib/db";

export type CoverThemeId =
  | "executive-navy"
  | "slate-platinum"
  | "emerald-growth"
  | "royal-indigo"
  | "warm-obsidian";

export type HiringStatus = "NONE" | "HIRING" | "ALWAYS";

export interface BusinessCustomProfile {
  bNo: string;
  isOfficialVerified: boolean;
  tagline: string | null;
  customIntro: string | null;
  logoDataUrl: string | null;
  coverTheme: CoverThemeId;
  cultureTags: string[];
  officialPhone: string | null;
  officialWebsite: string | null;
  hiringStatus: HiringStatus;
  hiringHeadline: string | null;
  hiringUrl: string | null;
  hideSalary: boolean;
  hideFinancials: boolean;
  hideValuation: boolean;
  updatedBy: string | null;
  updatedAt: string | null;
}

export interface BusinessVerificationRequest {
  id: number;
  bNo: string;
  companyName?: string | null;
  userId: string;
  userEmail: string;
  applicantName: string;
  applicantRole: string;
  applicantPhone: string;
  submittedCeoName: string;
  submittedStartDt: string;
  ntsValidateCode: string | null;
  emailDomainMatched: boolean;
  proofR2Key: string | null;
  proofFilename: string | null;
  note: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED";
  reviewerNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface OwnedBusinessSummary {
  bNo: string;
  companyName: string;
  bStt: string | null;
  bSttCd: string | null;
  ceoName: string | null;
  sector: string | null;
  address: string | null;
  startDt: string | null;
  viewCount: number;
  npsEmployees: number;
  listingStatus: string | null;
  role: string;
  verifiedMethod: string;
  verifiedAt: string;
  profile: BusinessCustomProfile | null;
}

const VALID_COVER_THEMES = new Set<CoverThemeId>([
  "executive-navy",
  "slate-platinum",
  "emerald-growth",
  "royal-indigo",
  "warm-obsidian",
]);

const VALID_HIRING_STATUSES = new Set<HiringStatus>(["NONE", "HIRING", "ALWAYS"]);

const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "naver.com",
  "daum.net",
  "hanmail.net",
  "kakao.com",
  "nate.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "yahoo.com",
  "yahoo.co.kr",
  "icloud.com",
  "me.com",
  "proton.me",
  "protonmail.com",
  "korea.com",
  "chol.com",
]);

export function normalizeCoverTheme(raw?: string | null): CoverThemeId {
  const s = String(raw || "").trim() as CoverThemeId;
  return VALID_COVER_THEMES.has(s) ? s : "executive-navy";
}

export function normalizeHiringStatus(raw?: string | null): HiringStatus {
  const s = String(raw || "").trim().toUpperCase() as HiringStatus;
  return VALID_HIRING_STATUSES.has(s) ? s : "NONE";
}

/**
 * 이메일 도메인이 기업 공식 홈페이지 도메인과 일치하는지 확인합니다.
 * 무료 웹메일(gmail, naver, daum 등) 및 특수 도메인(@maumdata.user 등)은 false를 반환합니다.
 */
export function checkEmailDomainMatch(
  userEmail: string | null | undefined,
  companyHomepage?: string | null
): boolean {
  const email = String(userEmail || "").trim().toLowerCase();
  const homepage = String(companyHomepage || "").trim();
  const atIdx = email.indexOf("@");
  if (atIdx <= 0) return false;
  const emailDomain = email.slice(atIdx + 1).replace(/^www\./, "");
  if (!emailDomain || emailDomain.endsWith(".user") || FREE_EMAIL_DOMAINS.has(emailDomain)) {
    return false;
  }

  for (const token of homepage.split(",")) {
    const raw = token.trim();
    if (!raw || raw === "-" || raw === "없음") continue;
    const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try {
      const host = new URL(candidate).hostname.toLowerCase().replace(/^www\./, "");
      if (!host || !host.includes(".")) continue;
      if (host === emailDomain || emailDomain.endsWith(`.${host}`) || host.endsWith(`.${emailDomain}`)) {
        return true;
      }
    } catch {
      continue;
    }
  }
  return false;
}

/**
 * 기업 로고 Data URL 화이트리스트 검증 (PNG/JPEG/WEBP base64, 최대 ~250KB)
 */
export function sanitizeLogoDataUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > 340_000) return null;
  if (!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function sanitizeExternalHttpUrl(raw?: string | null, maxLen = 240): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "-") return null;
  if (/^(?:javascript|data|vbscript):/i.test(trimmed)) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (!parsed.hostname || !parsed.hostname.includes(".")) return null;
    return parsed.toString().slice(0, maxLen);
  } catch {
    return null;
  }
}

function mapCustomProfileRow(row: any): BusinessCustomProfile {
  let tags: string[] = [];
  if (Array.isArray(row.culture_tags)) {
    tags = row.culture_tags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 8);
  } else if (typeof row.culture_tags === "string") {
    try {
      const parsed = JSON.parse(row.culture_tags);
      if (Array.isArray(parsed)) {
        tags = parsed.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 8);
      }
    } catch {
      tags = [];
    }
  }

  return {
    bNo: String(row.b_no),
    isOfficialVerified: Boolean(row.is_official_verified),
    tagline: row.tagline ? String(row.tagline) : null,
    customIntro: row.custom_intro ? String(row.custom_intro) : null,
    logoDataUrl: row.logo_data_url ? String(row.logo_data_url) : null,
    coverTheme: normalizeCoverTheme(row.cover_theme),
    cultureTags: tags,
    officialPhone: row.official_phone ? String(row.official_phone) : null,
    officialWebsite: row.official_website ? String(row.official_website) : null,
    hiringStatus: normalizeHiringStatus(row.hiring_status),
    hiringHeadline: row.hiring_headline ? String(row.hiring_headline) : null,
    hiringUrl: row.hiring_url ? String(row.hiring_url) : null,
    hideSalary: Boolean(row.hide_salary),
    hideFinancials: Boolean(row.hide_financials),
    hideValuation: Boolean(row.hide_valuation),
    updatedBy: row.updated_by ? String(row.updated_by) : null,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  };
}

function mapVerificationRow(row: any): BusinessVerificationRequest {
  const statusRaw = String(row.status || "PENDING").toUpperCase();
  const status: "PENDING" | "APPROVED" | "REJECTED" =
    statusRaw === "APPROVED" ? "APPROVED" : statusRaw === "REJECTED" ? "REJECTED" : "PENDING";

  return {
    id: Number(row.id),
    bNo: String(row.b_no),
    companyName: row.company_name ? String(row.company_name) : null,
    userId: String(row.user_id),
    userEmail: String(row.user_email),
    applicantName: String(row.applicant_name),
    applicantRole: String(row.applicant_role),
    applicantPhone: String(row.applicant_phone),
    submittedCeoName: String(row.submitted_ceo_name),
    submittedStartDt: String(row.submitted_start_dt),
    ntsValidateCode: row.nts_validate_code ? String(row.nts_validate_code) : null,
    emailDomainMatched: Boolean(row.email_domain_matched),
    proofR2Key: row.proof_r2_key ? String(row.proof_r2_key) : null,
    proofFilename: row.proof_filename ? String(row.proof_filename) : null,
    note: row.note ? String(row.note) : null,
    status,
    reviewerNote: row.reviewer_note ? String(row.reviewer_note) : null,
    reviewedAt: row.reviewed_at ? new Date(row.reviewed_at).toISOString() : null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
  };
}

/**
 * 기업 상세페이지에서 해당 기업의 공식 커스텀 프로필 및 비공개 설정을 단건 PK 조회합니다.
 */
export async function getBusinessCustomProfile(
  bNo: string
): Promise<BusinessCustomProfile | null> {
  const cleanBNo = String(bNo || "").replace(/[^0-9]/g, "");
  if (cleanBNo.length !== 10) return null;

  try {
    const res = await pool.query(
      `SELECT
         b_no, is_official_verified, tagline, custom_intro, logo_data_url,
         cover_theme, culture_tags, official_phone, official_website,
         hiring_status, hiring_headline, hiring_url,
         hide_salary, hide_financials, hide_valuation,
         updated_by, updated_at
       FROM public.business_custom_profiles
       WHERE b_no = $1
       LIMIT 1`,
      [cleanBNo]
    );
    if (res.rows.length === 0) return null;
    return mapCustomProfileRow(res.rows[0]);
  } catch (err) {
    console.warn("[businessOwnerDb] getBusinessCustomProfile skipped:", err);
    return null;
  }
}

export async function isBusinessOwner(userId: string, bNo: string): Promise<boolean> {
  const cleanUserId = String(userId || "").trim();
  const cleanBNo = String(bNo || "").replace(/[^0-9]/g, "");
  if (!cleanUserId || cleanBNo.length !== 10) return false;

  const res = await pool.query(
    `SELECT 1 FROM public.business_owners
     WHERE b_no = $1 AND user_id = $2
     LIMIT 1`,
    [cleanBNo, cleanUserId]
  );
  return res.rows.length > 0;
}

export async function getUserOwnedBusinesses(
  userId: string
): Promise<OwnedBusinessSummary[]> {
  const cleanUserId = String(userId || "").trim();
  if (!cleanUserId) return [];

  const res = await pool.query(
    `SELECT
       o.b_no,
       o.role,
       o.verified_method,
       o.verified_at,
       b.b_nm,
       b.b_stt,
       b.b_stt_cd,
       b.p_nm,
       b.b_sector,
       b.b_adr,
       b.start_dt,
       COALESCE(b.view_count, 0)::int AS view_count,
       COALESCE(b.nps_sbscrb_nmps, 0)::int AS nps_employees,
       b.listing_status,
       cp.is_official_verified,
       cp.tagline,
       cp.custom_intro,
       cp.logo_data_url,
       cp.cover_theme,
       cp.culture_tags,
       cp.official_phone,
       cp.official_website,
       cp.hiring_status,
       cp.hiring_headline,
       cp.hiring_url,
       cp.hide_salary,
       cp.hide_financials,
       cp.hide_valuation,
       cp.updated_by,
       cp.updated_at
     FROM public.business_owners o
     LEFT JOIN public.businesses b ON b.b_no = o.b_no
     LEFT JOIN public.business_custom_profiles cp ON cp.b_no = o.b_no
     WHERE o.user_id = $1
     ORDER BY o.verified_at DESC
     LIMIT 20`,
    [cleanUserId]
  );

  return res.rows.map((row: any) => ({
    bNo: String(row.b_no),
    companyName: row.b_nm ? String(row.b_nm) : String(row.b_no),
    bStt: row.b_stt ? String(row.b_stt) : null,
    bSttCd: row.b_stt_cd ? String(row.b_stt_cd) : null,
    ceoName: row.p_nm ? String(row.p_nm) : null,
    sector: row.b_sector ? String(row.b_sector) : null,
    address: row.b_adr ? String(row.b_adr) : null,
    startDt: row.start_dt ? String(row.start_dt) : null,
    viewCount: Number(row.view_count) || 0,
    npsEmployees: Number(row.nps_employees) || 0,
    listingStatus: row.listing_status ? String(row.listing_status) : null,
    role: String(row.role || "기업 관리자"),
    verifiedMethod: String(row.verified_method || "NTS_AND_ADMIN"),
    verifiedAt: row.verified_at
      ? new Date(row.verified_at).toISOString()
      : new Date().toISOString(),
    profile:
      row.is_official_verified !== null && row.is_official_verified !== undefined
        ? mapCustomProfileRow(row)
        : null,
  }));
}

export async function getUserVerificationRequests(
  userId: string
): Promise<BusinessVerificationRequest[]> {
  const cleanUserId = String(userId || "").trim();
  if (!cleanUserId) return [];

  const res = await pool.query(
    `SELECT
       r.id, r.b_no, b.b_nm AS company_name, r.user_id, r.user_email,
       r.applicant_name, r.applicant_role, r.applicant_phone,
       r.submitted_ceo_name, r.submitted_start_dt, r.nts_validate_code,
       r.email_domain_matched, r.proof_r2_key, r.proof_filename,
       r.note, r.status, r.reviewer_note, r.reviewed_at, r.created_at
     FROM public.business_verification_requests r
     LEFT JOIN public.businesses b ON b.b_no = r.b_no
     WHERE r.user_id = $1
     ORDER BY r.created_at DESC
     LIMIT 20`,
    [cleanUserId]
  );

  return res.rows.map(mapVerificationRow);
}

export async function createVerificationRequest(input: {
  bNo: string;
  userId: string;
  userEmail: string;
  applicantName: string;
  applicantRole: string;
  applicantPhone: string;
  submittedCeoName: string;
  submittedStartDt: string;
  ntsValidateCode?: string | null;
  emailDomainMatched: boolean;
  proofR2Key?: string | null;
  proofFilename?: string | null;
  note?: string | null;
}): Promise<BusinessVerificationRequest> {
  const res = await pool.query(
    `INSERT INTO public.business_verification_requests (
       b_no, user_id, user_email, applicant_name, applicant_role, applicant_phone,
       submitted_ceo_name, submitted_start_dt, nts_validate_code,
       email_domain_matched, proof_r2_key, proof_filename, note, status
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'PENDING')
     RETURNING *`,
    [
      input.bNo,
      input.userId,
      input.userEmail,
      input.applicantName,
      input.applicantRole,
      input.applicantPhone,
      input.submittedCeoName,
      input.submittedStartDt,
      input.ntsValidateCode || null,
      Boolean(input.emailDomainMatched),
      input.proofR2Key || null,
      input.proofFilename || null,
      input.note || null,
    ]
  );

  return mapVerificationRow(res.rows[0]);
}

export async function upsertBusinessCustomProfile(
  bNo: string,
  userId: string,
  input: {
    tagline?: string | null;
    customIntro?: string | null;
    logoDataUrl?: string | null;
    coverTheme?: CoverThemeId;
    cultureTags?: string[];
    officialPhone?: string | null;
    officialWebsite?: string | null;
    hiringStatus?: HiringStatus;
    hiringHeadline?: string | null;
    hiringUrl?: string | null;
    hideSalary?: boolean;
    hideFinancials?: boolean;
    hideValuation?: boolean;
  }
): Promise<BusinessCustomProfile> {
  const cleanBNo = String(bNo || "").replace(/[^0-9]/g, "");
  const cleanTags = Array.isArray(input.cultureTags)
    ? Array.from(
        new Set(
          input.cultureTags
            .map((t) => String(t || "").trim().slice(0, 24))
            .filter(Boolean)
        )
      ).slice(0, 8)
    : [];

  const cleanPhone = input.officialPhone
    ? String(input.officialPhone).replace(/[^0-9+\-\s()]/g, "").trim().slice(0, 40) || null
    : null;
  const cleanWebsite = sanitizeExternalHttpUrl(input.officialWebsite, 240);
  const cleanHiringUrl = sanitizeExternalHttpUrl(input.hiringUrl, 300);
  const cleanLogo = sanitizeLogoDataUrl(input.logoDataUrl);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const res = await client.query(
      `INSERT INTO public.business_custom_profiles (
         b_no, is_official_verified, tagline, custom_intro, logo_data_url,
         cover_theme, culture_tags, official_phone, official_website,
         hiring_status, hiring_headline, hiring_url,
         hide_salary, hide_financials, hide_valuation,
         updated_by, updated_at
       ) VALUES (
         $1, true, $2, $3, $4,
         $5, $6::jsonb, $7, $8,
         $9, $10, $11,
         $12, $13, $14,
         $15, CURRENT_TIMESTAMP
       )
       ON CONFLICT (b_no) DO UPDATE SET
         is_official_verified = true,
         tagline = EXCLUDED.tagline,
         custom_intro = EXCLUDED.custom_intro,
         logo_data_url = EXCLUDED.logo_data_url,
         cover_theme = EXCLUDED.cover_theme,
         culture_tags = EXCLUDED.culture_tags,
         official_phone = EXCLUDED.official_phone,
         official_website = EXCLUDED.official_website,
         hiring_status = EXCLUDED.hiring_status,
         hiring_headline = EXCLUDED.hiring_headline,
         hiring_url = EXCLUDED.hiring_url,
         hide_salary = EXCLUDED.hide_salary,
         hide_financials = EXCLUDED.hide_financials,
         hide_valuation = EXCLUDED.hide_valuation,
         updated_by = EXCLUDED.updated_by,
         updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [
        cleanBNo,
        input.tagline ? String(input.tagline).trim().slice(0, 120) : null,
        input.customIntro ? String(input.customIntro).trim().slice(0, 2000) : null,
        cleanLogo,
        normalizeCoverTheme(input.coverTheme),
        JSON.stringify(cleanTags),
        cleanPhone,
        cleanWebsite,
        normalizeHiringStatus(input.hiringStatus),
        input.hiringHeadline ? String(input.hiringHeadline).trim().slice(0, 140) : null,
        cleanHiringUrl,
        Boolean(input.hideSalary),
        Boolean(input.hideFinancials),
        Boolean(input.hideValuation),
        String(userId || "").slice(0, 120),
      ]
    );

    // 공식 전화번호가 입력되면 public.businesses.phone_override를 영구 보호 동기화
    // (공공데이터 재무·인원·대표자·납세상태 등 정부 원천 정보는 절대 수정하지 않음)
    if (cleanPhone) {
      await client.query(
        `UPDATE public.businesses
         SET phone_override = $1, enp_tlno = $1, tel_no = $1
         WHERE b_no = $2`,
        [cleanPhone, cleanBNo]
      );
    } else if (input.officialPhone !== undefined) {
      await client.query(
        `UPDATE public.businesses
         SET phone_override = NULL
         WHERE b_no = $1`,
        [cleanBNo]
      );
    }

    await client.query("COMMIT");
    return mapCustomProfileRow(res.rows[0]);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function getVerificationRequestById(
  requestId: number
): Promise<BusinessVerificationRequest | null> {
  if (!Number.isFinite(requestId) || requestId <= 0) return null;
  const res = await pool.query(
    `SELECT
       r.id, r.b_no, b.b_nm AS company_name, r.user_id, r.user_email,
       r.applicant_name, r.applicant_role, r.applicant_phone,
       r.submitted_ceo_name, r.submitted_start_dt, r.nts_validate_code,
       r.email_domain_matched, r.proof_r2_key, r.proof_filename,
       r.note, r.status, r.reviewer_note, r.reviewed_at, r.created_at
     FROM public.business_verification_requests r
     LEFT JOIN public.businesses b ON b.b_no = r.b_no
     WHERE r.id = $1
     LIMIT 1`,
    [requestId]
  );
  if (res.rows.length === 0) return null;
  return mapVerificationRow(res.rows[0]);
}

export async function listAdminVerificationRequests(
  statusFilter?: string
): Promise<BusinessVerificationRequest[]> {
  const status = String(statusFilter || "").trim().toUpperCase();
  const hasFilter = status === "PENDING" || status === "APPROVED" || status === "REJECTED";

  const res = hasFilter
    ? await pool.query(
        `SELECT
           r.id, r.b_no, b.b_nm AS company_name, r.user_id, r.user_email,
           r.applicant_name, r.applicant_role, r.applicant_phone,
           r.submitted_ceo_name, r.submitted_start_dt, r.nts_validate_code,
           r.email_domain_matched, r.proof_r2_key, r.proof_filename,
           r.note, r.status, r.reviewer_note, r.reviewed_at, r.created_at
         FROM public.business_verification_requests r
         LEFT JOIN public.businesses b ON b.b_no = r.b_no
         WHERE r.status = $1
         ORDER BY r.created_at DESC
         LIMIT 50`,
        [status]
      )
    : await pool.query(
        `SELECT
           r.id, r.b_no, b.b_nm AS company_name, r.user_id, r.user_email,
           r.applicant_name, r.applicant_role, r.applicant_phone,
           r.submitted_ceo_name, r.submitted_start_dt, r.nts_validate_code,
           r.email_domain_matched, r.proof_r2_key, r.proof_filename,
           r.note, r.status, r.reviewer_note, r.reviewed_at, r.created_at
         FROM public.business_verification_requests r
         LEFT JOIN public.businesses b ON b.b_no = r.b_no
         ORDER BY
           CASE WHEN r.status = 'PENDING' THEN 0 ELSE 1 END,
           r.created_at DESC
         LIMIT 50`
      );

  return res.rows.map(mapVerificationRow);
}

export async function reviewVerificationRequest(
  requestId: number,
  decision: "APPROVED" | "REJECTED",
  reviewerNote?: string
): Promise<{ request: BusinessVerificationRequest; bNo: string } | null> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const upd = await client.query(
      `UPDATE public.business_verification_requests
       SET status = $1,
           reviewer_note = $2,
           reviewed_at = CURRENT_TIMESTAMP
       WHERE id = $3
       RETURNING *`,
      [decision, reviewerNote ? reviewerNote.trim().slice(0, 500) : null, requestId]
    );

    if (upd.rows.length === 0) {
      await client.query("ROLLBACK");
      return null;
    }

    const row = upd.rows[0];
    const bNo = String(row.b_no);
    const userId = String(row.user_id);

    if (decision === "APPROVED") {
      const methodParts: string[] = [];
      if (row.nts_validate_code === "01") methodParts.push("NTS_3FACTOR");
      if (row.email_domain_matched) methodParts.push("CORP_EMAIL");
      if (row.proof_r2_key) methodParts.push("PROOF_DOC");
      methodParts.push("ADMIN");
      const method = methodParts.join("+").slice(0, 60);

      await client.query(
        `INSERT INTO public.business_owners (b_no, user_id, role, verified_method, verified_at)
         VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
         ON CONFLICT (b_no, user_id) DO UPDATE SET
           role = EXCLUDED.role,
           verified_method = EXCLUDED.verified_method,
           verified_at = CURRENT_TIMESTAMP`,
        [bNo, userId, String(row.applicant_role || "기업 관리자").slice(0, 80), method]
      );

      await client.query(
        `INSERT INTO public.business_custom_profiles (b_no, is_official_verified, updated_by, updated_at)
         VALUES ($1, true, $2, CURRENT_TIMESTAMP)
         ON CONFLICT (b_no) DO UPDATE SET
           is_official_verified = true,
           updated_at = CURRENT_TIMESTAMP`,
        [bNo, userId.slice(0, 120)]
      );
    }

    await client.query("COMMIT");
    return {
      request: mapVerificationRow(row),
      bNo,
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
