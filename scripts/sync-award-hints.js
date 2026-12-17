#!/usr/bin/env node
"use strict";

/**
 * يولّد ملف الدرجات المشترك للواجهة من المصدر الواحد في الخادم.
 *
 * المصدر: config/awardHints/*.json (منقول من الاستمارات الرسمية الست).
 * الناتج: front/src/app/core/award-form/award-hints.data.ts
 *
 * التشغيل: node scripts/sync-award-hints.js [مسار-الواجهة]
 */

const fs = require("fs");
const path = require("path");

const hints = require("../config/awardHints");

const frontRoot =
  process.argv[2] || path.resolve(__dirname, "../../../front");
const target = path.join(
  frontRoot,
  "src/app/core/award-form/award-hints.data.ts",
);

const header = `/**
 * مولَّد آليًا من config/awardHints في الخادم (node scripts/sync-award-hints.js).
 * لا تُحرّره يدويًا: أي تعديل هنا يُفقد عند التوليد التالي.
 * المصدر الرسمي: الاستمارات الست في config/awardHints/*.json.
 */

export interface AwardHintField {
  key: string;
  label: string;
  max: number;
}

export interface AwardHintItem {
  key: string;
  label: string;
  max: number;
  hint: string;
  per: 'entry' | 'item' | 'research' | 'council' | 'international';
  path: string;
  section: string;
  fields: readonly AwardHintField[];
  tables?: readonly string[];
  fieldMax?: number;
}

export interface AwardHintSection {
  key: string;
  label: string;
  max: number;
  path: string | null;
  note: string | null;
  items: readonly AwardHintItem[];
}

export interface AwardHints {
  id: string;
  key: string;
  sector: string;
  prizeTitle: string;
  sectorTitle: string;
  paperTitle: string;
  total: number;
  sections: readonly AwardHintSection[];
}

export const AWARD_HINTS: Readonly<Record<string, AwardHints>> = `;

const payload = {};
for (const award of hints.list()) {
  payload[award.id] = {
    id: award.id,
    key: award.key,
    sector: award.sector,
    prizeTitle: award.prizeTitle,
    sectorTitle: award.sectorTitle,
    paperTitle: award.paperTitle,
    total: award.total,
    sections: award.sections.map((section) => ({
      key: section.key,
      label: section.label,
      max: section.max,
      path: section.path || null,
      note: section.note || null,
      items: section.items.map((item) => ({
        key: item.key,
        label: item.label,
        max: item.max,
        hint: item.hint,
        per: item.per,
        path: item.path,
        section: section.key,
        fields: item.fields || [{ key: "score", label: "الدرجة", max: item.max }],
        ...(Array.isArray(item.tables) ? { tables: item.tables } : {}),
        ...(Number.isFinite(item.fieldMax) ? { fieldMax: item.fieldMax } : {}),
      })),
    })),
  };
}

const body = `${JSON.stringify(payload, null, 2)} as const;\n`;
fs.writeFileSync(target, header + body, "utf8");
process.stdout.write(`wrote ${target}\n`);
