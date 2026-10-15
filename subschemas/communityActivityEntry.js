//الانشطة المجتمعية
const { Schema } = require("mongoose");

const communityActivityEntrySchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  title: [
    {
      type: String,
      enum: [
        "المشاركة في إعداد وتنفيذ البرامج الدراسية",
        "المشاريع القومية",
        "برامج ذات مردود مجتمعي",
        "القوافل",
        "عضوية لجان علمية بالجامعة أو خارجها",
        "استشارات وخدمات مجتمعية",
        "الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني",
        "مشاركة في أعمال إنشائية",
        "المشاركة في أعمال الجودة",
        "مدير وحدة الجودة بالكلية",
        "رئيس معيار",
        "عضو بأحد المعايير",
        "الأنشطة الجامعية",
        "عضوية لجان ترقيات",
        "مناصب إدارية",
      ],
    },
  ],
  count: { type: Number },
  pdf: { type: String },
});

module.exports = communityActivityEntrySchema;
