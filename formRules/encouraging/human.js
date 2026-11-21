// قواعد استمارة جائزة التشجيعية — العلوم الإنسانية: نسخة الجائزة الكاملة (محتوى مفاتيحها في
// استجابة /api/config/form-rules كما هو حرفيًا) + الثوابت التي يستخدمها كود الجائزة.

const {
  COMMUNITY_ACTIVITY_TITLES,
  ADMINISTRATIVE_POSITIONS,
  ADMINISTRATIVE_POSITION_PARENT,
} = require("../../utils/encouraging/human/communityActivities");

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
const HUMAN_REQUIRED_ITEM_FILES = [];

/* مفاتيح قواعد الجائزة في استجابة الـendpoint (نفس الشكل) */
const forms = {
  "encouragingHuman": {
    "key": "encouragingHuman",
    "title": "جائزة الجامعة التشجيعية (العلوم الإنسانية)",
    "maxEntries": null,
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
      "scientificActivity": {
        "type": "object",
        "label": "النشاط العلمي",
        "fields": {
          "awardsGrantsPatents": {
            "type": "object",
            "label": "الجوائز والمنح وبراءات الاختراع",
            "messages": {
              "required": "الجوائز والمنح وبراءات الاختراع مطلوبة"
            }
          },
          "scientificBodyMembership": {
            "type": "object",
            "label": "عضوية الهيئات العلمية",
            "messages": {
              "required": "عضوية الهيئات العلمية مطلوبة"
            }
          },
          "conferenceParticipation": {
            "type": "object",
            "label": "المشاركة في المؤتمرات",
            "messages": {
              "required": "المشاركة في المؤتمرات مطلوبة"
            }
          },
          "thesisSupervision": {
            "type": "object",
            "label": "الإشراف على الرسائل العلمية",
            "messages": {
              "required": "الإشراف على الرسائل العلمية مطلوب"
            }
          },
          "publishedWorks": {
            "type": "array",
            "label": "المؤلفات العلمية",
            "hint": "يُرجى إضافة المؤلفات العلمية المنشورة مع مستند الإثبات لكل مؤلف.",
            "fields": {
              "scope": {
                "type": "enum",
                "label": "نوع النشر",
                "allowedValues": [
                  "international",
                  "local",
                  "chapter",
                  "review"
                ],
                "hint": "يُرجى اختيار نوع النشر من: دولي، محلي، فصل من كتاب، مراجعة.",
                "messages": {
                  "required": "نوع النشر مطلوب",
                  "allowedValues": "نوع النشر غير صالح، القيم المسموحة: international، local، chapter، review"
                }
              },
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
              "pdf": {
                "type": "file",
                "label": "ملف الإثبات",
                "hint": "يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG، بحد أقصى 100 ميجابايت.",
                "messages": {
                  "required": "ملف الإثبات مطلوب",
                  "fileType": "ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG",
                  "fileSize": "حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"
                }
              },
              "image": {
                "type": "file",
                "label": "صورة الإثبات",
                "hint": "يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG، بحد أقصى 100 ميجابايت.",
                "messages": {
                  "required": "صورة الإثبات مطلوب",
                  "fileType": "صورة الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG",
                  "fileSize": "حجم صورة الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"
                }
              }
            },
            "messages": {
              "required": "المؤلفات العلمية مطلوبة"
            }
          },
          "reviewActivities": {
            "type": "object",
            "label": "أنشطة التحكيم",
            "hint": "يُرجى تحديد أنشطة التحكيم المنجزة مع إرفاق مستند إثبات لكل بند مفعّل؛ ويُحتسب تحكيم لجان الترقيات درجة كاملة.",
            "fields": {
              "isInternational": {
                "type": "object",
                "label": "أنشطة التحكيم",
                "fields": {
                  "active": {
                    "type": "boolean",
                    "label": "مفعّل",
                    "hint": "يُرجى تفعيل الخيار إن كان ينطبق عليك.",
                    "messages": {
                      "required": "مفعّل مطلوب"
                    }
                  },
                  "pdf": {
                    "type": "file",
                    "label": "ملف الإثبات",
                    "hint": "يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG، بحد أقصى 100 ميجابايت.",
                    "messages": {
                      "required": "ملف الإثبات مطلوب",
                      "fileType": "ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG",
                      "fileSize": "حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"
                    }
                  },
                  "image": {
                    "type": "file",
                    "label": "صورة الإثبات",
                    "hint": "يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG، بحد أقصى 100 ميجابايت.",
                    "messages": {
                      "required": "صورة الإثبات مطلوب",
                      "fileType": "صورة الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG",
                      "fileSize": "حجم صورة الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"
                    }
                  }
                },
                "messages": {
                  "required": "أنشطة التحكيم مطلوبة"
                }
              },
              "isLocal": {
                "type": "object",
                "label": "تحكيم محلي",
                "fields": {
                  "active": {
                    "type": "boolean",
                    "label": "مفعّل",
                    "hint": "يُرجى تفعيل الخيار إن كان ينطبق عليك.",
                    "messages": {
                      "required": "مفعّل مطلوب"
                    }
                  },
                  "pdf": {
                    "type": "file",
                    "label": "ملف الإثبات",
                    "hint": "يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG، بحد أقصى 100 ميجابايت.",
                    "messages": {
                      "required": "ملف الإثبات مطلوب",
                      "fileType": "ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG",
                      "fileSize": "حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"
                    }
                  },
                  "image": {
                    "type": "file",
                    "label": "صورة الإثبات",
                    "hint": "يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG، بحد أقصى 100 ميجابايت.",
                    "messages": {
                      "required": "صورة الإثبات مطلوب",
                      "fileType": "صورة الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG",
                      "fileSize": "حجم صورة الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"
                    }
                  }
                },
                "messages": {
                  "required": "تحكيم محلي مطلوب"
                }
              },
              "isThesis": {
                "type": "object",
                "label": "تحكيم رسائل علمية",
                "fields": {
                  "active": {
                    "type": "boolean",
                    "label": "مفعّل",
                    "hint": "يُرجى تفعيل الخيار إن كان ينطبق عليك.",
                    "messages": {
                      "required": "مفعّل مطلوب"
                    }
                  },
                  "pdf": {
                    "type": "file",
                    "label": "ملف الإثبات",
                    "hint": "يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG، بحد أقصى 100 ميجابايت.",
                    "messages": {
                      "required": "ملف الإثبات مطلوب",
                      "fileType": "ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG",
                      "fileSize": "حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"
                    }
                  },
                  "image": {
                    "type": "file",
                    "label": "صورة الإثبات",
                    "hint": "يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG، بحد أقصى 100 ميجابايت.",
                    "messages": {
                      "required": "صورة الإثبات مطلوب",
                      "fileType": "صورة الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG",
                      "fileSize": "حجم صورة الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"
                    }
                  }
                },
                "messages": {
                  "required": "تحكيم رسائل علمية مطلوب"
                }
              },
              "isBook": {
                "type": "object",
                "label": "تحكيم كتب",
                "fields": {
                  "active": {
                    "type": "boolean",
                    "label": "مفعّل",
                    "hint": "يُرجى تفعيل الخيار إن كان ينطبق عليك.",
                    "messages": {
                      "required": "مفعّل مطلوب"
                    }
                  },
                  "pdf": {
                    "type": "file",
                    "label": "ملف الإثبات",
                    "hint": "يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG، بحد أقصى 100 ميجابايت.",
                    "messages": {
                      "required": "ملف الإثبات مطلوب",
                      "fileType": "ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG",
                      "fileSize": "حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"
                    }
                  },
                  "image": {
                    "type": "file",
                    "label": "صورة الإثبات",
                    "hint": "يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG، بحد أقصى 100 ميجابايت.",
                    "messages": {
                      "required": "صورة الإثبات مطلوب",
                      "fileType": "صورة الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG",
                      "fileSize": "حجم صورة الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"
                    }
                  }
                },
                "messages": {
                  "required": "تحكيم كتب مطلوب"
                }
              },
              "isPromotionCommittee": {
                "type": "object",
                "label": "التحكيم للجان العلمية (الترقيات)",
                "fields": {
                  "active": {
                    "type": "boolean",
                    "label": "مفعّل",
                    "hint": "يُرجى تفعيل الخيار إن كان ينطبق عليك.",
                    "messages": {
                      "required": "مفعّل مطلوب"
                    }
                  },
                  "pdf": {
                    "type": "file",
                    "label": "ملف الإثبات",
                    "hint": "يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG، بحد أقصى 100 ميجابايت.",
                    "messages": {
                      "required": "ملف الإثبات مطلوب",
                      "fileType": "ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG",
                      "fileSize": "حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"
                    }
                  },
                  "image": {
                    "type": "file",
                    "label": "صورة الإثبات",
                    "hint": "يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG، بحد أقصى 100 ميجابايت.",
                    "messages": {
                      "required": "صورة الإثبات مطلوب",
                      "fileType": "صورة الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG",
                      "fileSize": "حجم صورة الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"
                    }
                  }
                },
                "messages": {
                  "required": "التحكيم للجان العلمية (الترقيات) مطلوب"
                }
              }
            },
            "messages": {
              "required": "أنشطة التحكيم مطلوبة"
            }
          },
          "fundedResearch": {
            "type": "object",
            "label": "البحث الممول",
            "messages": {
              "required": "البحث الممول مطلوب"
            }
          },
          "communityActivities": {
            "type": "array",
            "label": "الأنشطة المجتمعية",
            "hint": "يُرجى إضافة الأنشطة المجتمعية التي شاركت فيها مع توثيقها.",
            "fields": {
              "title": {
                "type": "array",
                "label": "نوع النشاط",
                "hint": "يُرجى اختيار نوع النشاط من القائمة.",
                "items": {
                  "type": "string",
                  "label": "نوع النشاط"
                },
                "messages": {
                  "required": "نوع النشاط مطلوب"
                }
              },
              "administrativePosition": {
                "type": "enum",
                "label": "المنصب الإداري",
                "options": [
                  "رئيس جامعة",
                  "نائب رئيس جامعة",
                  "مناصب مرموقة خارج الجامعة",
                  "عميد كلية",
                  "وكيل كلية",
                  "رئيس قسم",
                  "مدير برنامج أكاديمي"
                ],
                "hint": "يُرجى اختيار المنصب الإداري من: رئيس جامعة، نائب رئيس جامعة، مناصب مرموقة خارج الجامعة، عميد كلية، وكيل كلية، رئيس قسم، مدير برنامج أكاديمي.",
                "required": false,
                "messages": {
                  "required": "المنصب الإداري مطلوب"
                }
              },
              "pdf": {
                "type": "file",
                "label": "ملف الإثبات",
                "hint": "يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG، بحد أقصى 100 ميجابايت.",
                "messages": {
                  "required": "ملف الإثبات مطلوب",
                  "fileType": "ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG",
                  "fileSize": "حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"
                }
              },
              "image": {
                "type": "file",
                "label": "صورة الإثبات",
                "hint": "يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG، بحد أقصى 100 ميجابايت.",
                "messages": {
                  "required": "صورة الإثبات مطلوب",
                  "fileType": "صورة الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG",
                  "fileSize": "حجم صورة الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"
                }
              }
            },
            "messages": {
              "required": "الأنشطة المجتمعية مطلوبة"
            }
          },
          "administrativePositions": {
            "type": "array",
            "label": "المناصب الإدارية",
            "messages": {
              "required": "المناصب الإدارية مطلوبة"
            }
          },
          "academicActivities": {
            "type": "object",
            "label": "الأنشطة الأكاديمية",
            "hint": "يُرجى إضافة أعمال تحقيق أو ترجمة الكتب، مع مستند إثبات لكل عمل.",
            "fields": {
              "bookTranslations": {
                "type": "array",
                "label": "تحقيق وترجمة الكتب",
                "hint": "أضِف أعمال تحقيق أو ترجمة الكتب مع عنوان الكتاب ومستند الإثبات لكل عمل.",
                "maxItems": 100,
                "fields": {
                  "title": {
                    "type": "text",
                    "label": "عنوان الكتاب المترجم",
                    "maxLength": 255,
                    "hint": "يُرجى إدخال عنوان الكتاب المترجم.",
                    "messages": {
                      "required": "عنوان الكتاب المترجم مطلوب",
                      "maxLength": "عنوان الكتاب المترجم طويل جدًا، الحد الأقصى 255 حرف",
                      "type": "عنوان الكتاب المترجم يجب أن يكون نصًا"
                    }
                  },
                  "pdf": {
                    "type": "file",
                    "label": "ملف الإثبات",
                    "hint": "يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG، بحد أقصى 100 ميجابايت.",
                    "messages": {
                      "required": "ملف الإثبات مطلوب",
                      "fileType": "ملف الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG",
                      "fileSize": "حجم ملف الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"
                    }
                  },
                  "image": {
                    "type": "file",
                    "label": "صورة الإثبات",
                    "hint": "يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG، بحد أقصى 100 ميجابايت.",
                    "messages": {
                      "required": "صورة الإثبات مطلوب",
                      "fileType": "صورة الإثبات غير صالح، الصيغ المسموحة: PDF أو JPG أو PNG",
                      "fileSize": "حجم صورة الإثبات أكبر من المسموح (100 ميجابايت كحد أقصى)"
                    }
                  }
                },
                "messages": {
                  "required": "تحقيق وترجمة الكتب مطلوب",
                  "maxItems": "تحقيق وترجمة الكتب يجب ألا يتجاوز 100 عنصرًا"
                }
              }
            },
            "messages": {
              "required": "الأنشطة الأكاديمية مطلوبة"
            }
          }
        },
        "messages": {
          "required": "النشاط العلمي مطلوب"
        }
      },
      "internationalResearchEvaluation": {
        "type": "array",
        "label": "قائمة الأبحاث العلمية",
        "hint": "يُرجى إضافة أبحاثكم الدولية المفهرسة مع بيانات كل بحث ومستنداته.",
        "messages": {
          "required": "قائمة الأبحاث العلمية مطلوبة"
        }
      },
      "councilApprovedResearch": {
        "type": "array",
        "label": "أبحاث المجلس الأعلى للجامعات",
        "hint": "يُرجى إضافة أبحاث المجلس الأعلى المفهرسة مع بيانات كل بحث ومستنداته.",
        "messages": {
          "required": "أبحاث المجلس الأعلى للجامعات مطلوب"
        }
      },
      "internationalResearchEvaluation.*.journalTitle": {
        "type": "text",
        "label": "عنوان المجلة",
        "maxLength": 500,
        "hint": "يُرجى كتابة الاسم الكامل للمجلة كما هو منشور (حتى 500 حرف).",
        "requiredOnSubmit": true,
        "messages": {
          "required": "عنوان المجلة مطلوب",
          "maxLength": "عنوان المجلة طويل جدًا، الحد الأقصى 500 حرف",
          "type": "عنوان المجلة يجب أن يكون نصًا"
        }
      },
      "internationalResearchEvaluation.*.journalUrl": {
        "type": "text",
        "format": "url",
        "pattern": "httpUrl",
        "label": "رابط المجلة",
        "maxLength": 2048,
        "hint": "يُرجى إدخال رابط المجلة كاملًا، على أن يبدأ بـ http:// أو https://.",
        "requiredOnSubmit": true,
        "messages": {
          "required": "رابط المجلة مطلوب",
          "maxLength": "رابط المجلة طويل جدًا، الحد الأقصى 2048 حرف",
          "type": "رابط المجلة يجب أن يكون نصًا",
          "pattern": "رابط المجلة غير صالح، رابط كامل يبدأ بـ http:// أو https:// (مثال: https://example.com)",
          "format": "رابط المجلة غير صالح، يجب أن يكون رابطًا كاملًا يبدأ بـ http:// أو https://"
        }
      },
      "internationalResearchEvaluation.*.wosClassification": {
        "type": "object",
        "label": "تصنيف WOS",
        "fields": {
          "active": {
            "type": "boolean",
            "label": "مفعّل",
            "hint": "يُرجى تفعيل الخيار إن كان ينطبق عليك.",
            "messages": {
              "required": "مفعّل مطلوب"
            }
          },
          "wosQuartile": {
            "type": "enum",
            "label": "ربع WOS",
            "allowedValues": [
              "q1",
              "q2",
              "q3",
              "q4",
              "other"
            ],
            "hint": "يُرجى اختيار ربع WOS من: q1، q2، q3، q4، other.",
            "messages": {
              "required": "ربع WOS مطلوب",
              "allowedValues": "ربع WOS غير صالح، القيم المسموحة: q1، q2، q3، q4، other"
            }
          }
        },
        "messages": {
          "required": "تصنيف WOS مطلوب"
        }
      },
      "internationalResearchEvaluation.*.researchTitle": {
        "type": "text",
        "label": "عنوان البحث",
        "maxLength": 500,
        "hint": "يُرجى كتابة عنوان البحث كاملًا كما هو منشور (حتى 500 حرف).",
        "requiredOnSubmit": true,
        "messages": {
          "required": "عنوان البحث مطلوب",
          "maxLength": "عنوان البحث طويل جدًا، الحد الأقصى 500 حرف",
          "type": "عنوان البحث يجب أن يكون نصًا"
        }
      },
      "internationalResearchEvaluation.*.researchUrl": {
        "type": "text",
        "format": "url",
        "pattern": "httpUrl",
        "label": "رابط البحث",
        "maxLength": 2048,
        "hint": "يُرجى إدخال رابط البحث كاملًا، على أن يبدأ بـ http:// أو https://.",
        "requiredOnSubmit": true,
        "messages": {
          "required": "رابط البحث مطلوب",
          "maxLength": "رابط البحث طويل جدًا، الحد الأقصى 2048 حرف",
          "type": "رابط البحث يجب أن يكون نصًا",
          "pattern": "رابط البحث غير صالح، رابط كامل يبدأ بـ http:// أو https:// (مثال: https://example.com)",
          "format": "رابط البحث غير صالح، يجب أن يكون رابطًا كاملًا يبدأ بـ http:// أو https://"
        }
      },
      "internationalResearchEvaluation.*.researchAuthors": {
        "type": "array",
        "label": "قائمة المؤلفين",
        "minItemsOnSubmit": 0,
        "rule": "unique",
        "hint": "يُرجى إضافة مؤلف واحد على الأقل إن كان دوركم «مراسلًا» أو «مشاركًا»، أو ترك القائمة فارغة إن كنتم «وحيدًا».",
        "messages": {
          "required": "قائمة المؤلفين مطلوبة",
          "duplicate": "قائمة المؤلفين تحتوي على تكرار، ويجب كتابة كل عنصر مرة واحدة",
          "minItems": "قائمة المؤلفين يجب أن تتضمن 0 عناصر على الأقل"
        }
      },
      "internationalResearchEvaluation.*.publishDate": {
        "type": "date",
        "format": "YYYY-MM-DD",
        "pattern": "isoDate",
        "label": "تاريخ النشر",
        "hint": "يُرجى استخدام الصيغة YYYY-MM-DD (مثال: 2026-09-30).",
        "requiredOnSubmit": true,
        "messages": {
          "required": "تاريخ النشر مطلوب",
          "pattern": "تاريخ النشر غير صالح، تاريخ بصيغة YYYY-MM-DD (مثال: 2026-09-30)",
          "format": "تاريخ النشر غير صالح، الصيغة المطلوبة YYYY-MM-DD (مثال: 2026-09-30)"
        }
      },
      "internationalResearchEvaluation.*.isSpecialized": {
        "type": "boolean",
        "label": "متخصصة",
        "requiredOnSubmit": true,
        "messages": {
          "required": "متخصصة مطلوب"
        }
      },
      "internationalResearchEvaluation.*.councilRatingBand": {
        "type": "enum",
        "label": "تقييم المجلس الأعلى",
        "allowedValues": [
          "7",
          "5-6",
          "3-4",
          "1-2"
        ],
        "hint": "يُرجى اختيار تقييم المجلس الأعلى من: 7، 5-6، 3-4، 1-2.",
        "requiredOnSubmit": true,
        "messages": {
          "required": "تقييم المجلس الأعلى مطلوب",
          "allowedValues": "تقييم المجلس الأعلى غير صالح، القيم المسموحة: 7، 5-6، 3-4، 1-2"
        }
      },
      "internationalResearchEvaluation.*.quartile": {
        "type": "enum",
        "label": "الربع (Quartile)",
        "allowedValues": [
          "q1",
          "q2",
          "q3",
          "q4"
        ],
        "hint": "يُرجى اختيار الربع (Quartile) من: Q1، Q2، Q3، Q4.",
        "requiredOnSubmit": false,
        "messages": {
          "required": "الربع (Quartile) مطلوب",
          "allowedValues": "الربع (Quartile) غير صالح، القيم المسموحة: q1، q2، q3، q4"
        }
      },
      "internationalResearchEvaluation.*.researcherRole": {
        "type": "enum",
        "label": "دور الباحث",
        "allowedValues": [
          "وحيد",
          "مراسل",
          "مشارك"
        ],
        "hint": "يُرجى اختيار دورك في البحث من: وحيد، مراسل، مشارك.",
        "requiredOnSubmit": true,
        "messages": {
          "required": "دور الباحث مطلوب",
          "allowedValues": "دور الباحث غير صالح، القيم المسموحة: وحيد، مراسل، مشارك"
        }
      },
      "internationalResearchEvaluation.*.journal_ISSN": {
        "type": "text",
        "label": "رقم ISSN للمجلة",
        "maxLength": 100,
        "hint": "يُرجى إدخال رقم ISSN كما هو مكتوب على المجلة (حتى 100 حرف).",
        "requiredOnSubmit": true,
        "messages": {
          "required": "رقم ISSN للمجلة مطلوب",
          "maxLength": "رقم ISSN للمجلة طويل جدًا، الحد الأقصى 100 حرف",
          "type": "رقم ISSN للمجلة يجب أن يكون نصًا"
        }
      },
      "internationalResearchEvaluation.*.pageCountFrom": {
        "type": "text",
        "label": "رقم الصفحة الابتدائية",
        "maxLength": 20,
        "hint": "يُرجى إدخال رقم الصفحة الابتدائية بالأرقام الإنجليزية (حتى 20 خانة).",
        "requiredOnSubmit": true,
        "messages": {
          "required": "رقم الصفحة الابتدائية مطلوب",
          "maxLength": "رقم الصفحة الابتدائية طويل جدًا، الحد الأقصى 20 حرف",
          "type": "رقم الصفحة الابتدائية يجب أن يكون نصًا"
        }
      },
      "internationalResearchEvaluation.*.pageCountTo": {
        "type": "text",
        "label": "رقم الصفحة النهائية",
        "maxLength": 20,
        "hint": "يُرجى إدخال رقم الصفحة النهائية بالأرقام الإنجليزية، على ألا يقل عن رقم الصفحة الابتدائية.",
        "requiredOnSubmit": true,
        "rule": "pageRange",
        "messages": {
          "required": "رقم الصفحة النهائية مطلوب",
          "maxLength": "رقم الصفحة النهائية طويل جدًا، الحد الأقصى 20 حرف",
          "type": "رقم الصفحة النهائية يجب أن يكون نصًا",
          "pageRange": "رقم الصفحة الابتدائية يجب ألا يتجاوز رقم الصفحة النهائية"
        }
      },
      "internationalResearchEvaluation.*.DOIFactor": {
        "type": "text",
        "label": "DOI",
        "maxLength": 255,
        "hint": "يُرجى إدخال معرّف DOI كاملًا (حتى 255 حرفًا).",
        "requiredOnSubmit": true,
        "messages": {
          "required": "DOI مطلوب",
          "maxLength": "DOI طويل جدًا، الحد الأقصى 255 حرف",
          "type": "DOI يجب أن يكون نصًا"
        }
      },
      "internationalResearchEvaluation.*.impactFactor": {
        "type": "number",
        "label": "معامل التأثير",
        "min": 0,
        "integer": false,
        "hint": "يُرجى إدخال معامل التأثير كرقم غير سالب (مثال: 2.5).",
        "requiredOnSubmit": true,
        "messages": {
          "required": "معامل التأثير مطلوب",
          "min": "معامل التأثير أقل من الحد الأدنى المسموح (0)",
          "type": "معامل التأثير يجب أن يكون رقمًا"
        }
      }
    }
  }
};

module.exports = {
  VALIDATION_MODES,
  HUMAN_REQUIRED_ITEM_FILES,
  COMMUNITY_ACTIVITY_TITLES,
  ADMINISTRATIVE_POSITIONS,
  ADMINISTRATIVE_POSITION_PARENT,
  forms,
};
