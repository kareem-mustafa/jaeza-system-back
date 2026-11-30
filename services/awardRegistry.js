/**
 * سجل الجوائز الست (3 جوائز × قطاعان) — مصدر واحد للربط بين
 * موديل الطلب وموديل التقييم والتسمية العربية.
 *
 * لا يُستورد داخل الموديلات (تفاديًا للاعتماد الدائري)؛ يُستخدم في
 * السكريبتات والكنترولرات المشتركة فقط.
 */

const MODULES = [
  {
    key: "encouraging-human",
    prize: "التشجيعية",
    sector: "العلوم الإنسانية والتربوية والتجارية",
    Application: require("../models/encouraging/human/application"),
    Evaluation: require("../models/encouraging/human/evaluation"),
  },
  {
    key: "encouraging-general",
    prize: "التشجيعية",
    sector: "العلوم",
    Application: require("../models/encouraging/general/application"),
    Evaluation: require("../models/encouraging/general/evaluation"),
  },
  {
    key: "appreciation-human",
    prize: "التقديرية",
    sector: "العلوم الإنسانية والتربوية والتجارية",
    Application: require("../models/appreciation/human/application"),
    Evaluation: require("../models/appreciation/human/evaluation"),
  },
  {
    key: "appreciation-general",
    prize: "التقديرية",
    sector: "العلوم",
    Application: require("../models/appreciation/general/application"),
    Evaluation: require("../models/appreciation/general/evaluation"),
  },
  {
    key: "superiority-human",
    prize: "التفوق",
    sector: "العلوم الإنسانية والتربوية والتجارية",
    Application: require("../models/superiority/human/application"),
    Evaluation: require("../models/superiority/human/evaluation"),
  },
  {
    key: "superiority-general",
    prize: "التفوق",
    sector: "العلوم",
    Application: require("../models/superiority/general/application"),
    Evaluation: require("../models/superiority/general/evaluation"),
  },
];

const byApplicationModelName = new Map(
  MODULES.map((entry) => [entry.Application.modelName, entry]),
);

const getModuleByApplicationModel = (Application) =>
  byApplicationModelName.get(Application?.modelName) || null;

module.exports = { MODULES, getModuleByApplicationModel };
