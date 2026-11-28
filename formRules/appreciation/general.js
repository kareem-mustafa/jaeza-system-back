// قواعد استمارة جائزة التقديرية — القطاع العلمي (استمارة 21): نسخة القطاع الكاملة
// (محتوى مفاتيحها في استجابة /api/config/form-rules كما هو حرفيًا) + الثوابت التي يستخدمها كود القطاع.
// بلا أي درجة مقترحة أو محسوبة — المحكّم يدخل كل درجة بنفسه، والسقوف من scoringConfig فقط.

const config = require("../../utils/appreciation/general/scoringConfig");
const {
  ADMINISTRATIVE_POSITIONS,
  ADMINISTRATIVE_POSITION_PARENT,
  COMMUNITY_ACTIVITY_TITLES,
} = require("../../utils/appreciation/general/communityActivities");
const {
  AWARDS_SCOPE_VALUES,
  AWARDS_KIND_VALUES,
} = require("../../subschemas/appreciation/general/awardsGrantsPatentsEntry");
const {
  SCIENTIFIC_BODY_TYPE_VALUES,
} = require("../../subschemas/appreciation/general/scientificBodyMembershipEntry");
const {
  CONFERENCE_TYPE_VALUES,
} = require("../../subschemas/appreciation/general/conferenceParticipationEntry");
const {
  THESIS_DEGREE_VALUES,
} = require("../../subschemas/appreciation/general/thesisSupervisionEntry");
const {
  PUBLICATION_SCOPE_VALUES,
} = require("../../subschemas/appreciation/general/publicationEntry");
const {
  REVIEW_TYPE_VALUES,
} = require("../../subschemas/appreciation/general/reviewActivitiesEntry");
const {
  FUNDED_ROLE_VALUES,
} = require("../../subschemas/appreciation/general/fundedResearchEntry");

/* أنماط التحقق (نفس القيم والمحتوى الحرفي) */
const VALIDATION_MODES = {
  "draft": {
    "key": "draft",
    "label": "حفظ كمسودة",
    "description": "المسودة تقبل بيانات ناقصة، لكن يجب أن تكون الصيغة صحيحة (رقم، تاريخ، رابط).",
    "requireRequiredFields": false,
    "enforceFormats": true,
    "enforceRanges": true,
    "requireFiles": false
  },
  "submit": {
    "key": "submit",
    "label": "تقديم الطلب",
    "description": "التقديم يشغّل كل القواعد: الحقول المطلوبة، والصيغ الصحيحة، والحدود، وملفات الإثبات.",
    "requireRequiredFields": true,
    "enforceFormats": true,
    "enforceRanges": true,
    "requireFiles": true
  }
};

/* ملفات إثبات العناصر الإلزامية عند التقديم */
const GENERAL_REQUIRED_ITEM_FILES = [];

const PROOF_MESSAGE = {
  "required": "ملف الإثبات مطلوب",
  "fileType": "ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG",
  "fileSize": "حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"
};
const pdfField = () => ({
  "type": "file",
  "label": "ملف الإثبات",
  "hint": "يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG، بحد أقصى 100 ميجابايت.",
  "messages": { ...PROOF_MESSAGE }
});
const imageField = () => ({
  "type": "file",
  "label": "صورة الإثبات",
  "hint": "يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG، بحد أقصى 100 ميجابايت.",
  "messages": { ...PROOF_MESSAGE, "required": "صورة الإثبات مطلوبة" }
});
const enumField = (label, options, hint) => ({
  "type": "enum",
  "label": label,
  "options": options,
  "hint": hint || `يُرجى الاختيار من: ${options.join("، ")}.`,
  "required": false,
  "messages": {
    "required": `${label} مطلوب`,
    "allowedValues": `${label} غير صالح، القيم المسموحة: ${options.join("، ")}`
  }
});

/* مفاتيح قواعد الجائزة في استجابة الـendpoint (نفس المفاتيح القديمة للقطاع العلمي) */
const forms = {
  "appreciation": {
    "key": "appreciation",
    "title": "جائزة الجامعة التقديرية (علوم)",
    "maxEntries": null,
    "minimumPercent": config.minimumPercent,
    "fields": {
      "awardId": {
        "type": "objectId",
        "label": "الجائزة",
        "messages": {
          "required": "الجائزة مطلوبة",
          "pattern": "الجائزة غير صالحة، معرّف من 24 خانة (أرقام وحروف a-f) (مثال: 66a1b2c3d4e5f60718293a4b)"
        }
      },
      "status": {
        "type": "text",
        "label": "حالة الطلب",
        "messages": {
          "required": "حالة الطلب مطلوبة",
          "type": "حالة الطلب يجب أن تكون نصًا"
        }
      },
      "internationalPublishing": {
        "type": "object",
        "label": "النشر العلمي الدولي",
        "hint": "درجة واحدة لكل H-index (بحد أقصى 25)، ودرجة واحدة لكل 100 استشهاد Citations (بحد أقصى 15)، مع موقع Scopus ومستند إثباته.",
        "fields": {
          "hIndex": {
            "type": "number",
            "label": "عدد H-index",
            "min": 0,
            "integer": true,
            "hint": "درجة واحدة لكل H-index، بحد أقصى 25 درجة.",
            "requiredOnSubmit": true,
            "messages": {
              "required": "عدد H-index مطلوب",
              "min": "عدد H-index أقل من الحد الأدنى المسموح (0)",
              "type": "عدد H-index يجب أن يكون رقمًا",
              "integer": "عدد H-index يجب أن يكون رقمًا صحيحًا دون كسور"
            }
          },
          "citations": {
            "type": "number",
            "label": "عدد الاستشهادات Citations",
            "min": 0,
            "integer": true,
            "hint": "درجة واحدة لكل 100 استشهاد Citations، بحد أقصى 15 درجة.",
            "requiredOnSubmit": true,
            "messages": {
              "required": "عدد الاستشهادات Citations مطلوب",
              "min": "عدد الاستشهادات Citations أقل من الحد الأدنى المسموح (0)",
              "type": "عدد الاستشهادات Citations يجب أن يكون رقمًا",
              "integer": "عدد الاستشهادات Citations يجب أن يكون رقمًا صحيحًا دون كسور"
            }
          },
          "scopusUrl": {
            "type": "text",
            "format": "url",
            "pattern": "httpUrl",
            "label": "رابط موقع Scopus",
            "maxLength": 2048,
            "hint": "يُرجى إدخال رابط الموقع الشخصي على Scopus كاملًا، على أن يبدأ بـ http:// أو https://.",
            "requiredOnSubmit": true,
            "messages": {
              "required": "رابط موقع Scopus مطلوب",
              "maxLength": "رابط موقع Scopus طويل جدًا، الحد الأقصى 2048 حرف",
              "type": "رابط موقع Scopus يجب أن يكون نصًا",
              "pattern": "رابط موقع Scopus غير صالح، رابط كامل يبدأ بـ http:// أو https:// (مثال: https://example.com)",
              "format": "رابط موقع Scopus غير صالح، يجب أن يكون رابطًا كاملًا يبدأ بـ http:// أو https://"
            }
          },
          "pdf": pdfField(),
          "image": imageField()
        },
        "messages": {
          "required": "النشر العلمي الدولي مطلوب"
        }
      },
      "scientificActivity": {
        "type": "object",
        "label": "النشاط العلمي",
        "hint": "الأنشطة العلمية (ب) بمجموع 40 درجة، والأنشطة الإدارية والمجتمعية (ج) بمجموع 20 درجة.",
        "fields": {
          "awardsGrantsPatents": {
            "type": "array",
            "label": "الجوائز والمنح وبراءات الاختراع",
            "hint": "عالمي=2، إقليمي=1، محلي=0.5؛ جوائز النشر الجامعية لا تُحتسب، وبراءة الاختراع بغير جهة إصدار مستبعدة. بحد أقصى 5 درجات.",
            "fields": {
              "scope": enumField("نطاق الجائزة أو المنحة", AWARDS_SCOPE_VALUES),
              "kind": enumField("نوع الجائزة", AWARDS_KIND_VALUES),
              "issuingBody": {
                "type": "text",
                "label": "الجهة الصادرة",
                "maxLength": 500,
                "hint": "اسم الجهة الصادرة — مطلوب لبراءات الاختراع عند تقديم الطلب.",
                "requiredOnSubmit": false,
                "messages": {
                  "required": "الجهة الصادرة مطلوبة",
                  "maxLength": "الجهة الصادرة طويلة جدًا، الحد الأقصى 500 حرف",
                  "type": "الجهة الصادرة يجب أن تكون نصًا"
                }
              },
              "pdf": pdfField(),
              "image": imageField()
            },
            "messages": {
              "required": "الجوائز والمنح وبراءات الاختراع مطلوبة"
            }
          },
          "scientificBodyMembership": {
            "type": "array",
            "label": "الانضمام لهيئات النشر الدولية أو عضوية الجمعيات العلمية المتخصصة",
            "hint": "هيئة تحرير مجلة دولية في Scopus/WoS=1، عضوية جمعية علمية متخصصة=1، هيئة تحرير مجلة محلية=0.5. بحد أقصى 5 درجات.",
            "fields": {
              "type": enumField("نوع العضوية", SCIENTIFIC_BODY_TYPE_VALUES),
              "pdf": pdfField(),
              "image": imageField()
            },
            "messages": {
              "required": "العضويات العلمية مطلوبة"
            }
          },
          "conferenceParticipation": {
            "type": "array",
            "label": "المشاركة في المؤتمرات الدولية وورش العمل",
            "hint": "حضور مؤتمر دولي=1، حضور مؤتمر محلي=0.5، تنظيم مؤتمر أو ورشة عمل أو رئاسة جلسات=0.5. بحد أقصى 5 درجات.",
            "fields": {
              "type": enumField("نوع المشاركة", CONFERENCE_TYPE_VALUES),
              "pdf": pdfField(),
              "image": imageField()
            },
            "messages": {
              "required": "المشاركات في المؤتمرات مطلوبة"
            }
          },
          "thesisSupervision": {
            "type": "array",
            "label": "الإشراف على الرسائل العلمية",
            "hint": "درجة واحدة لكل 3 رسائل ماجستير أو دكتوراه. بحد أقصى 5 درجات.",
            "fields": {
              "degree": enumField("درجة الرسالة", THESIS_DEGREE_VALUES),
              "thesesCount": {
                "type": "number",
                "label": "عدد الرسائل",
                "min": 1,
                "integer": true,
                "hint": "يُرجى إدخال عدد الرسائل المشرف عليها من هذا النوع.",
                "messages": {
                  "required": "عدد الرسائل مطلوب",
                  "min": "عدد الرسائل أقل من الحد الأدنى المسموح (1)",
                  "type": "عدد الرسائل يجب أن يكون رقمًا",
                  "integer": "عدد الرسائل يجب أن يكون رقمًا صحيحًا دون كسور"
                }
              },
              "pdf": pdfField(),
              "image": imageField()
            },
            "messages": {
              "required": "الإشراف على الرسائل العلمية مطلوب"
            }
          },
          "publishedWorks": {
            "type": "array",
            "label": "مؤلفات علمية نشرتها دور نشر دولية",
            "hint": "كتاب دولي=2، كتاب محلي=1، فصل من كتاب=0.5، ورقة مراجعة=0.5. بحد أقصى 5 درجات. يُرفق ملف PDF مع الرابط لكل مؤلف.",
            "fields": {
              "scope": enumField("نوع النشر", PUBLICATION_SCOPE_VALUES),
              "publishingHousesName": {
                "type": "text",
                "label": "اسم دار النشر",
                "maxLength": 255,
                "hint": "يُرجى كتابة اسم دار النشر (حتى 255 حرفًا).",
                "messages": {
                  "required": "اسم دار النشر مطلوب",
                  "maxLength": "اسم دار النشر طويل جدًا، الحد الأقصى 255 حرف",
                  "type": "اسم دار النشر يجب أن يكون نصًا"
                }
              },
              "publisherName": {
                "type": "text",
                "label": "اسم الناشر",
                "maxLength": 255,
                "hint": "يُرجى كتابة اسم الناشر (حتى 255 حرفًا).",
                "messages": {
                  "required": "اسم الناشر مطلوب",
                  "maxLength": "اسم الناشر طويل جدًا، الحد الأقصى 255 حرف",
                  "type": "اسم الناشر يجب أن يكون نصًا"
                }
              },
              "publishYear": {
                "type": "number",
                "label": "سنة النشر",
                "min": 1900,
                "max": 2100,
                "integer": true,
                "hint": "يُرجى إدخال سنة النشر بين 1900 و2100.",
                "messages": {
                  "required": "سنة النشر مطلوبة",
                  "min": "سنة النشر أقل من الحد الأدنى المسموح (1900)",
                  "max": "سنة النشر أكبر من الحد الأقصى المسموح (2100)",
                  "type": "سنة النشر يجب أن تكون رقمًا",
                  "integer": "سنة النشر يجب أن تكون رقمًا صحيحًا دون كسور"
                }
              },
              "link": {
                "type": "text",
                "label": "الرابط",
                "maxLength": 2048,
                "hint": "يُرجى إدخال رابط كامل يبدأ بـ http:// أو https://.",
                "required": false,
                "messages": {
                  "required": "الرابط مطلوب",
                  "maxLength": "الرابط طويل جدًا، الحد الأقصى 2048 حرف",
                  "type": "الرابط يجب أن يكون نصًا"
                }
              },
              "pdf": pdfField(),
              "image": imageField()
            },
            "messages": {
              "required": "المؤلفات العلمية مطلوبة"
            }
          },
          "reviewActivities": {
            "type": "array",
            "label": "التحكيم العلمي للمجلات المتخصصة والتحكيم الخارجي للرسائل والكتب ولجان الترقيات",
            "hint": "0.5 لكل مجلة مفهرسة في Scopus/WoS، و0.5 لكل رسالة أو كتاب أو لجنة علمية. بحد أقصى 5 درجات.",
            "fields": {
              "type": enumField("نوع التحكيم", REVIEW_TYPE_VALUES),
              "pdf": pdfField(),
              "image": imageField()
            },
            "messages": {
              "required": "أنشطة التحكيم مطلوبة"
            }
          },
          "fundedResearch": {
            "type": "array",
            "label": "الحصول على منح المشروعات البحثية الممولة أو إنشاء المعامل والمراكز البحثية",
            "hint": "باحث رئيسي (أكاديمية أو دولي)=1.5، باحث مشارك=1، مشروع ممول من الجامعة=0.5، إنشاء معمل تخصصي أو مركز بحثي=2. بحد أقصى 10 درجات.",
            "fields": {
              "role": enumField("دور المشروع البحثي", FUNDED_ROLE_VALUES),
              "pdf": pdfField(),
              "image": imageField()
            },
            "messages": {
              "required": "المشروعات البحثية الممولة مطلوبة"
            }
          },
          "communityActivities": {
            "type": "array",
            "label": "الأنشطة الإدارية والمجتمعية",
            "hint": "درجة واحدة عن كل نشاط مختلف. بحد أقصى 15 درجة.",
            "fields": {
              "title": {
                "type": "array",
                "label": "نوع النشاط",
                "hint": "يُرجى اختيار نوع النشاط من القائمة.",
                "items": {
                  "type": "enum",
                  "label": "نوع النشاط",
                  "options": COMMUNITY_ACTIVITY_TITLES
                },
                "messages": {
                  "required": "نوع النشاط مطلوب"
                }
              },
              "count": {
                "type": "number",
                "label": "العدد",
                "min": 0,
                "hint": "يُرجى إدخال عدد صحيح غير سالب.",
                "messages": {
                  "required": "العدد مطلوب",
                  "min": "العدد أقل من الحد الأدنى المسموح (0)",
                  "type": "العدد يجب أن يكون رقمًا"
                }
              },
              "pdf": pdfField(),
              "image": imageField()
            },
            "messages": {
              "required": "الأنشطة الإدارية والمجتمعية مطلوبة"
            }
          },
          "administrativePositions": {
            "type": "array",
            "label": "المناصب الإدارية",
            "hint": "رئيس جامعة/نائب رئيس جامعة/مناصب مرموقة خارج الجامعة=5، عميد كلية/وكيل كلية=4، رئيس قسم/مدير برنامج أكاديمي=3. بحد أقصى 5 درجات.",
            "fields": {
              "title": {
                "type": "array",
                "label": "المنصب الإداري",
                "hint": "يُرجى اختيار المنصب الإداري من القائمة (درجة كل منصب معروضة في وصف البند).",
                "items": {
                  "type": "enum",
                  "label": "المنصب الإداري",
                  "options": ADMINISTRATIVE_POSITIONS
                },
                "messages": {
                  "required": "المنصب الإداري مطلوب"
                }
              },
              "pdf": pdfField(),
              "image": imageField()
            },
            "messages": {
              "required": "المناصب الإدارية مطلوبة"
            }
          }
        },
        "messages": {
          "required": "النشاط العلمي مطلوب"
        }
      }
    }
  },
  "appreciationEvaluation": {
    "key": "appreciationEvaluation",
    "title": "تقييم جائزة التقديرية",
    "maxTotal": config.limits.finalScore,
    // شرط الاستمارة (استرشادي فقط — لا يفرضه السيرفر ولا يرفض تلقائيًا):
    // يجب حصول المتقدم أو المرشح على 75% من جملة التقييم.
    "minimumPercent": config.minimumPercent,
    "minimumPercentHint": "يجب حصول المتقدم أو المرشح على 75% من جملة التقييم.",
    "groups": [
      { key: "scipScore", title: "النشر العلمي الدولي", maxTotal: config.limits.scipScore.total },
      { key: "scientificActivity", title: "الأنشطة العلمية", maxTotal: config.limits.scientificActivity.total },
      { key: "communityActivity", title: "الأنشطة الإدارية والمجتمعية", maxTotal: config.limits.communityActivity.total }
    ],
    "fields": {
      "scipScore": {
        "type": "object",
        "label": config.scoreInfo["scipScore.total"].label,
        "fields": Object.fromEntries(
          config.scipItems.map((item) => [
            item.key,
            {
              "type": "number",
              "required": true,
              "min": 0,
              "max": item.max,
              "label": config.scoreInfo[`scipScore.${item.key}`].label,
              "hint": config.scoreInfo[`scipScore.${item.key}`].hint,
              "messages": {
                "required": `${config.scoreInfo[`scipScore.${item.key}`].label} مطلوب`,
                "min": `${config.scoreInfo[`scipScore.${item.key}`].label} أقل من الحد الأدنى المسموح (0)`,
                "max": `${config.scoreInfo[`scipScore.${item.key}`].label} أكبر من الحد الأقصى المسموح (${item.max})`,
                "type": `${config.scoreInfo[`scipScore.${item.key}`].label} يجب أن يكون رقمًا`
              }
            },
          ]),
        ),
        "messages": {
          "required": "إجمالي النشر العلمي الدولي مطلوب"
        }
      },
      "scientificActivity": {
        "type": "object",
        "label": "إجمالي الأنشطة العلمية",
        "fields": Object.fromEntries(
          config.activityItems.map((item) => [
            item.key,
            {
              "type": "number",
              "required": true,
              "min": 0,
              "max": item.max,
              "label": config.scoreInfo[`scientificActivity.${item.key}`].label,
              "hint": config.scoreInfo[`scientificActivity.${item.key}`].hint,
              "messages": {
                "required": `${config.scoreInfo[`scientificActivity.${item.key}`].label} مطلوب`,
                "min": `${config.scoreInfo[`scientificActivity.${item.key}`].label} أقل من الحد الأدنى المسموح (0)`,
                "max": `${config.scoreInfo[`scientificActivity.${item.key}`].label} أكبر من الحد الأقصى المسموح (${item.max})`,
                "type": `${config.scoreInfo[`scientificActivity.${item.key}`].label} يجب أن يكون رقمًا`
              }
            },
          ]),
        ),
        "messages": {
          "required": "إجمالي الأنشطة العلمية مطلوب"
        }
      },
      "communityActivity": {
        "type": "object",
        "label": "إجمالي الأنشطة الإدارية والمجتمعية",
        "fields": Object.fromEntries(
          config.communityItems.map((item) => [
            item.key,
            {
              "type": "number",
              "required": true,
              "min": 0,
              "max": item.max,
              "label": config.scoreInfo[`communityActivity.${item.key}`].label,
              "hint": config.scoreInfo[`communityActivity.${item.key}`].hint,
              "messages": {
                "required": `${config.scoreInfo[`communityActivity.${item.key}`].label} مطلوب`,
                "min": `${config.scoreInfo[`communityActivity.${item.key}`].label} أقل من الحد الأدنى المسموح (0)`,
                "max": `${config.scoreInfo[`communityActivity.${item.key}`].label} أكبر من الحد الأقصى المسموح (${item.max})`,
                "type": `${config.scoreInfo[`communityActivity.${item.key}`].label} يجب أن يكون رقمًا`
              }
            },
          ]),
        ),
        "messages": {
          "required": "إجمالي الأنشطة الإدارية والمجتمعية مطلوب"
        }
      }
    }
  }
};

module.exports = {
  VALIDATION_MODES,
  GENERAL_REQUIRED_ITEM_FILES,
  COMMUNITY_ACTIVITY_TITLES,
  ADMINISTRATIVE_POSITIONS,
  ADMINISTRATIVE_POSITION_PARENT,
  forms,
};
