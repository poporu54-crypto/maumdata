/**
 * DB 서식 생성 및 레이아웃 자동 합성 공용 빌더 (scripts/upgrade-and-expand-forms.mjs 전용)
 */

export function replaceBracketsWithKeys(rawText, fields) {
  if (typeof rawText !== 'string' || !rawText) return '';
  const map = {};
  for (const f of fields || []) {
    if (!f || !f.key || !f.label) continue;
    const lbl = String(f.label).trim();
    map[lbl] = f.key;
    const short = lbl.replace(/\s*\([^)]*\)\s*/g, '').trim();
    if (short && !map[short]) map[short] = f.key;
  }
  return rawText.replace(/\[([^\[\]\n]{1,40})\]/g, (full, inner) => {
    const k = map[String(inner).trim()];
    return k ? `{${k}}` : full;
  });
}

export function normalizeTemplateRowFieldsAndInit(rawFields, rawInit, title) {
  const fields = Array.isArray(rawFields) ? rawFields.map((f) => ({ ...f })) : [];
  const init = rawInit && typeof rawInit === 'object' ? { ...rawInit } : {};
  const keys = new Set(fields.map((f) => f && f.key).filter(Boolean));

  if (typeof init.body === 'string' && init.body.trim()) {
    init.body = replaceBracketsWithKeys(init.body, fields);
    if (!keys.has('body')) {
      fields.push({
        key: 'body',
        label: '문서 본문 및 세부 조항',
        type: 'textarea',
        placeholder: '세부 조항이나 내용을 자유롭게 수정하세요.',
      });
      keys.add('body');
    }
  } else if (typeof init.content === 'string' && init.content.trim()) {
    init.content = replaceBracketsWithKeys(init.content, fields);
    if (!keys.has('content')) {
      fields.push({
        key: 'content',
        label: '문서 상세 내용',
        type: 'textarea',
        placeholder: '상세 내용을 자유롭게 수정하세요.',
      });
      keys.add('content');
    }
  }

  const hasDate = fields.some(
    (f) => f && f.key && /(^date$|Date$|date$|일자|작성일|계약일|신청일|체결일)/.test(f.key + f.label)
  );
  if (!hasDate) {
    fields.push({
      key: 'date',
      label: '작성 일자',
      type: 'text',
      placeholder: '예: 2026년 12월 17일',
    });
    if (!Object.prototype.hasOwnProperty.call(init, 'date')) init.date = '';
  }

  if (!init.title && title) init.title = title;
  return { fields, initialValues: init };
}

function findKey(fields, regexes) {
  for (const re of regexes) {
    const hit = fields.find((f) => re.test(f.key) || re.test(f.label));
    if (hit) return hit.key;
  }
  return null;
}

export function buildStructuredLayout({ title, category, docType, fields, initialValues }) {
  const safeFields = Array.isArray(fields) ? fields : [];
  const init = initialValues || {};
  const keys = new Set(safeFields.map((f) => f.key));
  const elements = [];

  const spacedTitle =
    title.length <= 6 && !title.includes(' ')
      ? title.split('').join('  ')
      : title;

  elements.push({
    type: 'title',
    value: keys.has('title') ? '{title}' : spacedTitle,
  });
  elements.push({ type: 'spacer' });

  const longFields = [];
  const listFields = [];
  const scalarFields = [];

  for (const f of safeFields) {
    if (!f || !f.key || f.key === 'title') continue;
    if (f.type === 'list') listFields.push(f);
    else if (f.type === 'textarea') longFields.push(f);
    else scalarFields.push(f);
  }

  if (scalarFields.length > 0) {
    const rows = [];
    for (let i = 0; i < scalarFields.length; ) {
      const f1 = scalarFields[i];
      const v1 = String(init[f1.key] || '');
      const long1 = v1.length > 26 || /주소|소재지|목적|사유|내용|조건|청구|항목/.test(f1.label);

      if (long1 || i + 1 >= scalarFields.length) {
        rows.push({
          cells: [
            { label: f1.label, colSpan: 3, bold: true, align: 'center', bg: '#f9fafb' },
            { label: `{${f1.key}}`, colSpan: 9, key: f1.key },
          ],
        });
        i += 1;
      } else {
        const f2 = scalarFields[i + 1];
        const v2 = String(init[f2.key] || '');
        const long2 = v2.length > 26 || /주소|소재지|목적|사유|내용|조건/.test(f2.label);
        if (long2) {
          rows.push({
            cells: [
              { label: f1.label, colSpan: 3, bold: true, align: 'center', bg: '#f9fafb' },
              { label: `{${f1.key}}`, colSpan: 9, key: f1.key },
            ],
          });
          i += 1;
        } else {
          rows.push({
            cells: [
              { label: f1.label, colSpan: 2, bold: true, align: 'center', bg: '#f9fafb' },
              { label: `{${f1.key}}`, colSpan: 4, key: f1.key },
              { label: f2.label, colSpan: 2, bold: true, align: 'center', bg: '#f9fafb' },
              { label: `{${f2.key}}`, colSpan: 4, key: f2.key },
            ],
          });
          i += 2;
        }
      }
    }
    elements.push({ type: 'table', rows });
  }

  for (const lf of listFields) {
    if (!Array.isArray(lf.listFields) || lf.listFields.length === 0) continue;
    elements.push({ type: 'subtitle', value: lf.label });
    elements.push({
      type: 'table',
      rows: [
        {
          cells: lf.listFields.map((sf) => ({
            label: sf.label,
            width: sf.width,
            bold: true,
            align: 'center',
            bg: '#f9fafb',
          })),
        },
        {
          repeatKey: lf.key,
          cells: lf.listFields.map((sf) => ({
            label: `{${sf.key}}`,
            width: sf.width,
            key: sf.key,
            align: /amt|price|qty|amount|fee|pay|date|count|hours/i.test(sf.key) ? 'center' : 'left',
          })),
        },
      ],
    });
  }

  if (longFields.length > 0) {
    for (const tf of longFields) {
      const isMain = tf.key === 'body' || tf.key === 'content';
      elements.push({
        type: 'subtitle',
        value: isMain ? '상세 조항 및 본문 내용' : tf.label,
      });
      elements.push({
        type: 'table',
        rows: [
          {
            cells: [
              {
                label: `{${tf.key}}`,
                colSpan: 12,
                key: tf.key,
                style: {
                  minHeight: longFields.length === 1 ? '250px' : '125px',
                  verticalAlign: 'top',
                  whiteSpace: 'pre-wrap',
                  lineHeight: 1.75,
                  wordBreak: 'keep-all',
                },
              },
            ],
          },
        ],
      });
    }
  } else {
    elements.push({ type: 'spacer' });
    elements.push({
      type: 'paragraph',
      value: '위 기재 사항이 사실과 다름없음을 확인하며 정히 작성·제출합니다.',
      style: { textAlign: 'center', margin: '10px 0', lineHeight: 1.7 },
    });
  }

  const dateKey = findKey(safeFields, [/^date$/, /Date$/, /작성일|계약일|발급일|신청일|체결일/]) || 'date';
  const partyAKey = findKey(safeFields, [
    /^(partyA|orgA|companyName|company|employerName|lessor|lessorName|creditor|creditorName|clientName|client|franchisor|licensorName|seller|sellerName|issuerName|providerName|sender|assignor|mainTenant)$/,
    /갑|임대인|사업주|채권자|회사명|상호|공급자|가맹본부|매도인|위탁인|양도인/,
  ]);
  const partyBKey = findKey(safeFields, [
    /^(partyB|orgB|employeeName|workerName|worker|lessee|lesseeName|debtor|debtorName|contractorName|contractor|franchisee|licenseeName|buyer|buyerName|investorName|receiver|recipient|assignee|subtenant)$/,
    /을|임차인|근로자|채무자|수급인|수탁인|가맹점|매수인|투자자|양수인/,
  ]);
  const singleKey =
    findKey(safeFields, [
      /^(name|applicant|writer|reporter|petitioner|complainant|claimant|delegator|pledger|personName|employeeName|optioneeName|researcherName|resolver)$/,
      /신청인|작성자|위임인|성명|진정인|고소인|탄원인|제출인|서약자|보고자|학생/,
    ]) || partyAKey;
  const recipientKey = findKey(safeFields, [/^(company|authority|courtName|dispositionAgency|agency|schoolName|recipientOrg)$/, /수신처|제출처|관할|학교명/]);

  const isContract =
    docType === 'contract' ||
    /계약서|합의서|협약서|약정서|차용증|동업|MOU|NDA|임대차|양도양수|전대차|가맹/.test(title) ||
    Boolean(partyAKey && partyBKey && partyAKey !== partyBKey);

  elements.push({ type: 'spacer' });
  elements.push({
    type: 'paragraph',
    value: `{${dateKey}}`,
    style: { fontSize: '10.5pt', fontWeight: 'bold', textAlign: 'center', margin: '10px 0 8px 0' },
  });

  if (isContract && partyAKey && partyBKey && partyAKey !== partyBKey) {
    let labelA = '당사자(갑)';
    let labelB = '당사자(을)';
    if (category === '부동산' || /임대차|전세|월세|상가|전대/.test(title)) {
      labelA = '임대인(갑)';
      labelB = '임차인(을)';
    } else if (/차용|소비대차|채권|채무/.test(title)) {
      labelA = '채권자(갑)';
      labelB = '채무자(을)';
    } else if (/근로|연봉|위촉|인턴/.test(title)) {
      labelA = '사업주(갑)';
      labelB = '근로자(을)';
    }
    elements.push({
      type: 'paragraph',
      value: '위 약정 내용의 성립을 증명하기 위하여 본 문서를 작성하고 당사자 쌍방이 기명·날인하여 각 1부씩 보관한다.',
      style: { fontSize: '9.2pt', textAlign: 'center', margin: '0 0 10px 0' },
    });
    elements.push({
      type: 'table',
      style: { border: 'none' },
      rows: [
        {
          cells: [
            {
              label: `${labelA} : {${partyAKey}}  (서명 또는 인)`,
              colSpan: 6,
              align: 'center',
              bold: true,
              style: { border: 'none', paddingTop: '10px' },
            },
            {
              label: `${labelB} : {${partyBKey}}  (서명 또는 인)`,
              colSpan: 6,
              align: 'center',
              bold: true,
              style: { border: 'none', paddingTop: '10px' },
            },
          ],
        },
      ],
    });
  } else {
    let appLabel = '작 성 인';
    if (/반성문/.test(title)) appLabel = '제 출 인';
    else if (/탄원서/.test(title)) appLabel = '탄 원 인';
    else if (/고소장/.test(title)) appLabel = '고 소 인';
    else if (/진정서/.test(title)) appLabel = '진 정 인';
    else if (/위임장/.test(title)) appLabel = '위 임 인';
    else if (/내용증명|독촉|통지|통보/.test(title)) appLabel = '발 신 인';
    else if (/신청서|청구서|신고서|결석계/.test(title)) appLabel = '신 청 인';
    else if (/확인서|증명서|영수증/.test(title)) appLabel = '확 인 자';
    else if (/각서|서약서|동의서/.test(title)) appLabel = '서 약 자';

    elements.push({
      type: 'sign-block',
      value: singleKey
        ? `${appLabel} : {${singleKey}} (서명 또는 인)`
        : `${appLabel} : _______________ (서명 또는 인)`,
    });

    if (recipientKey && recipientKey !== partyAKey) {
      elements.push({
        type: 'paragraph',
        value: `{${recipientKey}}`,
        style: { fontSize: '12pt', fontWeight: 'bold', textAlign: 'center', marginTop: '8px' },
      });
    }
  }

  return elements;
}

export function defineForm({
  id,
  title,
  category,
  desc,
  popular = false,
  docType = 'general',
  tags = [],
  fields = [],
  initialValues = {},
  layout = null,
  guide = null,
}) {
  const norm = normalizeTemplateRowFieldsAndInit(fields, initialValues, title);
  const finalLayout =
    Array.isArray(layout) && layout.length > 0
      ? layout
      : buildStructuredLayout({
          title,
          category,
          docType,
          fields: norm.fields,
          initialValues: norm.initialValues,
        });

  return {
    id,
    title,
    category,
    desc,
    popular,
    docType,
    tags: Array.from(new Set([...tags, category])),
    fields: norm.fields,
    initialValues: norm.initialValues,
    layout: finalLayout,
    guideJson: guide,
  };
}
