// الجوائز والمنح وبراءات الاختراع — القطاع العلمي.
// عالمي: جوائز/منح/براءات (2)، إقليمي: جوائز/منح (1)، محلي: جوائز (0.5).
const { Schema } = require("mongoose");
const itemFlagSchema = require("./itemFlag");

const globalScopeSchema = new Schema(
  {
    active: { type: Boolean, default: false },
    award: itemFlagSchema,
    grants: itemFlagSchema,
    patents: itemFlagSchema,
  },
  { _id: false },
);

const regionalScopeSchema = new Schema(
  {
    active: { type: Boolean, default: false },
    award: itemFlagSchema,
    grants: itemFlagSchema,
  },
  { _id: false },
);

const localScopeSchema = new Schema(
  {
    active: { type: Boolean, default: false },
    award: itemFlagSchema,
  },
  { _id: false },
);

const awardsGrantsPatentsSchema = new Schema(
  {
    isGlobal: globalScopeSchema,
    isRegional: regionalScopeSchema,
    isLocal: localScopeSchema,
  },
  { _id: false },
);

module.exports = awardsGrantsPatentsSchema;
