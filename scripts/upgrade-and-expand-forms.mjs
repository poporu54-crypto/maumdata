/**
 * 마음데이타 무료 서식 DB 스키마 고도화 · 기존 231종 품질/분류 업그레이드 · 110+종 신규 인기 서식 확장 스크립트
 * 실행: node scripts/upgrade-and-expand-forms.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  normalizeTemplateRowFieldsAndInit,
  buildStructuredLayout,
} from './data/form-builder-helpers.mjs';
import { NEW_HR_REALTY_FORMS } from './data/new-forms-hr-realty.mjs';
import { NEW_LAW_CONTRACT_FORMS } from './data/new-forms-law-contract.mjs';
import { NEW_FIN_ADM_CORP_FORMS } from './data/new-forms-fin-adm-corp.mjs';
import { NEW_LIFE_GOV_FORMS } from './data/new-forms-life-gov.mjs';
import { NEW_EXTRA_FORMS } from './data/new-forms-extra.mjs';
import { NEW_EXTRA_FORMS_2 } from './data/new-forms-extra2.mjs';

const require = createRequire(import.meta.url);
const { Pool } = require('pg');

const envPath = path.resolve(process.cwd(), '.env.local');
if (fs.existsSync(envPath)) {
  const rawEnv = fs.readFileSync(envPath, 'utf8');
  for (const line of rawEnv.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

// 로컬 templatesData.ts와 제목이 겹치는 DB 행들의 제목을 용도에 맞게 차별화 (기존 ID는 100% 보존하여 SEO 404 제로 유지)
const DB_TITLE_DISAMBIGUATION = {
  gov_prosecution: '고소장 (경찰서·검찰청 정식 제출용)',
  gov_delegation: '위임장 (주민센터·공공 민원 대리용)',
  gov_agreement: '민사 합의서 (일반 분쟁 종결용)',
  gov_statement: '진술서 (사건·사고 목격 사실 진술용)',
  gov_employment_cert_req: '재직증명서 (관공서·금융기관 발급용)',
  gov_career_cert_req: '경력증명서 (이직·재취업 제출용)',
  gov_handover: '업무 인수인계서 (간편 표준형)',
  gov_receipt: '일반 영수증 (금전 수령 확인용)',
  gov_privacy_agree: '개인정보 수집·이용 동의서 (채용·인사용)',
  gov_security_pledge: '정보보안 서약서 (임직원 기본형)',
  gov_petition: '탄원서 (선처·호소 기본형)',
  gov_notice: '내용증명서 (우체국 일반 통보용)',
  law_traffic_accident_settlement: '교통사고 민·형사 합의서 (대인·대물 완결)',
  adm_work_handover_report: '부서이동·퇴사 정밀 업무 인수인계서',
};

// 기존 231종 DB 서식을 10대 균형 카테고리로 재분류
function classifyExistingDbCategory(row) {
  const id = String(row.id || '').toLowerCase();
  const title = String(row.title || '');
  const orig = String(row.category || '행정');

  // 1. 부동산
  if (
    /housing_lease|commercial_lease|real_estate|restoration_to_original|premium_transfer|anti_fraud_lease|deposit_escrow|hug_jeonse|pet_friendly_lease|sublease|sharehouse_coliving|shop_in_shop_sublease|airbnb_stay|building_move_in|gov_rent$|tax_clearance_cert_consent|resident_renovation_consent|cert_contents_deposit_return/.test(id)
  ) {
    return '부동산';
  }
  // 2. 법인 · 주총 · 스타트업
  if (
    id.startsWith('corp_') ||
    /board_of_directors_minutes|extraordinary_shareholder_minutes|corporate_seal_usage_log|stock_option|investment_loi|safe_investment|advisor_equity|electronic_voting_shareholder|corp_registration_application|accelerator_mentoring/.test(id)
  ) {
    return '법인';
  }
  // 3. 전문 (IT · IP · 무역 · 크리에이터 · 커머스)
  if (
    id.startsWith('it_') ||
    id.startsWith('ip_') ||
    id.startsWith('trade_') ||
    /ai_poc|ai_training_data|ai_generated_copyright|prompt_engineering|voice_audio_ai|vtuber_mcn|webtoon_serialization|shortform_challenge|live_commerce|influencer|brand_supporter|brand_licensee_royalty|crowdfunding_reward|goods_md_crowdfund|saas_free_trial|b2b_saas_pilot|reverse_overseas|smartstore_consignment|book_publishing|character_merchandising|copyright_license|font_sound|patent_prior_art/.test(id)
  ) {
    if (id === 'ip_work_for_hire_agreement') return '노무';
    if (id === 'trade_cargo_damage_claim_letter') return '법률';
    return '전문';
  }
  // 4. 법률
  if (
    orig === '법률' ||
    id.startsWith('law_') ||
    id.startsWith('gov_prosecution') ||
    id.startsWith('gov_statement') ||
    id.startsWith('gov_petition') ||
    id.startsWith('gov_notice') ||
    id.startsWith('gov_delegation') ||
    id.startsWith('gov_agreement') ||
    id.startsWith('gov_loan') ||
    /defect_liability|defect_repair_demand/.test(id)
  ) {
    return '법률';
  }
  // 5. 정부
  if (
    orig === '정부' ||
    /biz_registration|ecommerce_closure|seal_delegation|standard_privacy_consent|cctv_installation/.test(id)
  ) {
    return '정부';
  }
  // 6. 재무
  if (
    orig === '재무' ||
    id.startsWith('fin_') ||
    id.includes('receipt') ||
    /interim_progress_payment/.test(id)
  ) {
    return '재무';
  }
  // 7. 노무
  if (
    orig === '노무' ||
    id.startsWith('hr_') ||
    id.startsWith('contract') ||
    /safety_health_pledge|comwel_income|comwel_unpaid|comwel_work|resignation_for_burnout|four_day_workweek|staggered_commuting|flexible_work|childcare_reduced|pregnancy_reduced|family_care_leave|infertility_treatment|sexual_harassment|stalking_prevention|workation_application|coo_cmo_employment/.test(id)
  ) {
    return '노무';
  }
  // 8. 계약
  if (orig === '계약' || id.startsWith('biz_') || id.startsWith('const_') || id.startsWith('mkt_') || /contract|agreement|mou|nda|partnership|franchise/.test(id)) {
    if (/press_release|survey_panel|completion_inspection/.test(id)) return '행정';
    return '계약';
  }
  // 9. 개인
  if (/이력서|자기소개/.test(title)) return '개인';

  return '행정';
}

function inferDocType(row, category) {
  const id = String(row.id || '').toLowerCase();
  const title = String(row.title || '');
  if (id.includes('resume') || /이력서|자기소개서/.test(title)) return 'resume';
  if (/견적|발주|명세서|영수증|입금표|청구서|정산서/.test(title)) return 'quote';
  if (/계약서|합의서|협약서|약정서|차용증|각서|MOU|NDA|동업/.test(title) || category === '계약' || category === '부동산') {
    return 'contract';
  }
  if (/증명서|확인서|수료증|위촉장|임명장/.test(title)) return 'cert';
  return 'admin';
}

function cleanDescription(desc, title) {
  const raw = String(desc || '').trim();
  if (!raw || raw.includes('자동 변환 파이프라인')) {
    return `${title} 작성을 위해 필수 항목과 표준 실무 문안을 체계적으로 구성한 공식 무료 서식입니다.`;
  }
  return raw;
}

async function run() {
  console.log('1. Applying schema migration to public.document_templates...');
  await pool.query(`
    ALTER TABLE public.document_templates
      ADD COLUMN IF NOT EXISTS layout JSONB,
      ADD COLUMN IF NOT EXISTS doc_type VARCHAR(32),
      ADD COLUMN IF NOT EXISTS guide_json JSONB,
      ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
    CREATE INDEX IF NOT EXISTS idx_document_templates_cat_pop
      ON public.document_templates (category, popular DESC, title ASC);
  `);

  console.log('2. Upgrading all existing DB rows (layout, category, placeholders, duplicate titles)...');
  const existingRes = await pool.query(
    'SELECT id, title, category, description, popular, tags, fields, initial_values FROM document_templates ORDER BY id ASC'
  );

  let updatedExisting = 0;
  for (const row of existingRes.rows) {
    const newTitle = DB_TITLE_DISAMBIGUATION[row.id] || row.title;
    const newCategory = classifyExistingDbCategory(row);
    const newDocType = inferDocType({ ...row, title: newTitle }, newCategory);
    const newDesc = cleanDescription(row.description, newTitle);
    const norm = normalizeTemplateRowFieldsAndInit(row.fields, row.initial_values, newTitle);
    const layout = buildStructuredLayout({
      title: newTitle,
      category: newCategory,
      docType: newDocType,
      fields: norm.fields,
      initialValues: norm.initialValues,
    });
    const nextTags = Array.from(new Set([...(Array.isArray(row.tags) ? row.tags : []), newCategory]));

    await pool.query(
      `UPDATE public.document_templates
       SET title = $2,
           category = $3,
           description = $4,
           tags = $5::text[],
           fields = $6::jsonb,
           initial_values = $7::jsonb,
           layout = $8::jsonb,
           doc_type = $9,
           updated_at = NOW()
       WHERE id = $1`,
      [
        row.id,
        newTitle,
        newCategory,
        newDesc,
        nextTags,
        JSON.stringify(norm.fields),
        JSON.stringify(norm.initialValues),
        JSON.stringify(layout),
        newDocType,
      ]
    );
    updatedExisting++;
  }
  console.log(`   -> Upgraded ${updatedExisting} existing DB rows.`);

  const allNewForms = [
    ...NEW_HR_REALTY_FORMS,
    ...NEW_LAW_CONTRACT_FORMS,
    ...NEW_FIN_ADM_CORP_FORMS,
    ...NEW_LIFE_GOV_FORMS,
    ...NEW_EXTRA_FORMS,
    ...NEW_EXTRA_FORMS_2,
  ];

  // Check collisions before upserting
  const existingIds = new Set(existingRes.rows.map((r) => r.id));
  const newIdSeen = new Set();
  const newTitleSeen = new Set();
  for (const f of allNewForms) {
    if (existingIds.has(f.id)) {
      throw new Error(`New form ID collides with existing DB ID: ${f.id}`);
    }
    if (newIdSeen.has(f.id)) {
      throw new Error(`Duplicate new form ID: ${f.id}`);
    }
    if (newTitleSeen.has(f.title)) {
      throw new Error(`Duplicate new form title: ${f.title}`);
    }
    newIdSeen.add(f.id);
    newTitleSeen.add(f.title);
  }

  console.log(`3. Upserting ${allNewForms.length} new high-intent forms into public.document_templates...`);
  for (const f of allNewForms) {
    await pool.query(
      `INSERT INTO public.document_templates
         (id, title, category, description, popular, tags, fields, initial_values, layout, doc_type, guide_json, created_at, updated_at)
       VALUES
         ($1, $2, $3, $4, $5, $6::text[], $7::jsonb, $8::jsonb, $9::jsonb, $10, $11::jsonb, NOW(), NOW())
       ON CONFLICT (id) DO UPDATE SET
         title = EXCLUDED.title,
         category = EXCLUDED.category,
         description = EXCLUDED.description,
         popular = EXCLUDED.popular,
         tags = EXCLUDED.tags,
         fields = EXCLUDED.fields,
         initial_values = EXCLUDED.initial_values,
         layout = EXCLUDED.layout,
         doc_type = EXCLUDED.doc_type,
         guide_json = EXCLUDED.guide_json,
         updated_at = NOW()`,
      [
        f.id,
        f.title,
        f.category,
        f.desc,
        Boolean(f.popular),
        f.tags,
        JSON.stringify(f.fields),
        JSON.stringify(f.initialValues),
        JSON.stringify(f.layout),
        f.docType,
        f.guideJson ? JSON.stringify(f.guideJson) : null,
      ]
    );
  }

  await pool.query('ANALYZE public.document_templates;');
  // Clear SEO snapshots for forms so they rebuild cleanly on next request
  await pool.query(
    `DELETE FROM public.system_settings WHERE key IN ('seo_feed_v1:sitemap_forms', 'seo_feed_v2:sitemap_index', 'seo_feed_v2:rss')`
  ).catch(() => {});

  const finalSummary = await pool.query(`
    SELECT category, COUNT(*)::int AS cnt,
           COUNT(*) FILTER (WHERE layout IS NOT NULL AND jsonb_array_length(layout) >= 3)::int AS with_layout
    FROM document_templates
    GROUP BY category
    ORDER BY cnt DESC
  `);
  console.log('4. Final Neon DB document_templates breakdown:');
  console.table(finalSummary.rows);

  const dupCheck = await pool.query(`
    SELECT title, COUNT(*)::int AS c FROM document_templates GROUP BY title HAVING COUNT(*) > 1
  `);
  console.log('5. Duplicate titles in DB:', dupCheck.rows);

  await pool.end();
}

run().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
