"use strict";

/**
 * مصدر واحد لتلميحات الدرجات وحدودها — ملف لكل جائزة/قطاع، منقول حرفيًا من
 * الاستمارات الرسمية الست. لا يجوز كتابة حد أقصى أو تلميح في أي مكان آخر:
 * كل شاشة (التفاصيل، التقييم، نموذج المتقدم، التعديلات الاستثنائية، تعديلات
 * التحكيم) والـvalidators وملف الـPDF تقرأ من هنا.
 */

const RAW = {
  "encouraging-general": require("./encouraging-general.json"),
  "encouraging-human": require("./encouraging-human.json"),
  "superiority-general": require("./superiority-general.json"),
  "superiority-human": require("./superiority-human.json"),
  "appreciation-general": require("./appreciation-general.json"),
  "appreciation-human": require("./appreciation-human.json"),
};

const FINAL_LABEL = "الدرجة النهائية";

const build = (raw) => {
  const sections = raw.sections.map((section) => ({
    key: section.key,
    label: section.label,
    max: section.max,
    path: section.path || null,
    totalPath: section.totalPath || null,
    note: section.note || null,
    items: section.items.map((item) => ({ ...item, section: section.key })),
  }));

  const byKey = new Map();
  for (const section of sections) {
    for (const item of section.items) {
      if (byKey.has(item.key)) {
        throw new Error(`[awardHints] بند مكرر: ${item.key} في ${raw.key}/${raw.sector}`);
      }
      byKey.set(item.key, item);
    }
  }

  const total = sections.reduce((sum, section) => sum + section.max, 0);

  const assert = () => {
    if (total !== 100) {
      throw new Error(
        `[awardHints] ${raw.key}/${raw.sector}: مجموع الأقسام ${total} لا يساوي 100`,
      );
    }
    for (const section of sections) {
      const sum = section.items.reduce((acc, item) => acc + item.max, 0);
      if (sum !== section.max) {
        throw new Error(
          `[awardHints] ${raw.key}/${raw.sector}: بنود «${section.label}» تساوي ${sum} لا ${section.max}`,
        );
      }
      for (const item of section.items) {
        if (!item.key || !item.label || !Number.isFinite(item.max) || !item.hint) {
          throw new Error(`[awardHints] بند ناقص في ${raw.key}/${raw.sector}: ${item.key}`);
        }
        if (!item.path) {
          throw new Error(`[awardHints] بند بلا مسار تخزين: ${item.key}`);
        }
      }
    }
  };

  /** تلميحات الدرجات كما تعرضها الشاشات وملف الـPDF. */
  const scoreInfo = () => {
    const info = {};
    for (const section of sections) {
      for (const item of section.items) {
        const entry = { label: item.label, hint: item.hint, max: item.max };
        info[item.key] = entry;
        info[`${section.key}.${item.key}`] = entry;
      }
      info[`${section.key}.total`] = {
        label: `إجمالي ${section.label}`,
        hint: `مجموع بنود «${section.label}» بحد أقصى ${section.max}`,
        max: section.max,
      };
    }
    info.finalScore = {
      label: FINAL_LABEL,
      hint: `مجموع الأقسام بحد أقصى ${total}`,
      max: total,
    };
    return info;
  };

  return {
    key: raw.key,
    sector: raw.sector,
    id: `${raw.key}-${raw.sector}`,
    prizeTitle: raw.prizeTitle,
    sectorTitle: raw.sectorTitle,
    paperTitle: raw.paperTitle,
    sections,
    total,
    items: (sectionKey) => sections.find((s) => s.key === sectionKey)?.items ?? [],
    allItems: () => [...byKey.values()],
    item: (itemKey) => byKey.get(itemKey) ?? null,
    maxOf: (itemKey) => byKey.get(itemKey)?.max,
    labelOf: (itemKey) => byKey.get(itemKey)?.label ?? itemKey,
    hintOf: (itemKey) => byKey.get(itemKey)?.hint ?? "",
    sectionOf: (itemKey) => {
      const item = byKey.get(itemKey);
      return item ? sections.find((s) => s.key === item.section) ?? null : null;
    },
    /** أقصى درجة للحقل الواحد داخل البند (لكل بحث/دور/بند). */
    fieldMaxOf: (itemKey, fieldKey) => {
      const item = byKey.get(itemKey);
      if (!item) return undefined;
      return Number.isFinite(item.fieldMax) ? item.fieldMax : item.max;
    },
    scoreInfo,
    assert,
  };
};

const AWARDS = Object.fromEntries(
  Object.entries(RAW).map(([id, raw]) => [id, build(raw)]),
);

for (const award of Object.values(AWARDS)) award.assert();

const forKey = (key, sector) => {
  const id = `${key}-${sector}`;
  const award = AWARDS[id];
  if (!award) throw new Error(`[awardHints] لا توجد استمارة لـ ${id}`);
  return award;
};

module.exports = {
  AWARDS,
  forKey,
  ids: Object.keys(AWARDS),
  list: () => Object.values(AWARDS),
  FINAL_LABEL,
};
