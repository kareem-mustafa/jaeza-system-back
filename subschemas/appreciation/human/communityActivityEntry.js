// عنصر نشاط مجتمعي واحد: النوع (من قائمة موحّدة) + العدّد + إثباته.
// الـenum يضم الصياغة الرسمية والقديمة حتى لا تكسر الطلبات المحفوظة.
const { Schema } = require("mongoose");
const {
  COMMUNITY_ACTIVITY_TITLE_ENUM,
  ADMINISTRATIVE_POSITIONS,
} = require("../../../utils/appreciation/human/communityActivities");

const communityActivityEntrySchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  title: [
    {
      type: String,
      enum: COMMUNITY_ACTIVITY_TITLE_ENUM,
    },
  ],
  // المنصب الإداري المختار (يظهر بس لما النوع = «مناصب إدارية»)
  administrativePosition: {
    type: String,
    enum: ADMINISTRATIVE_POSITIONS,
    default: null,
  },
  count: { type: Number },
  pdf: { type: String },
  image: { type: String },
});

module.exports = communityActivityEntrySchema;
