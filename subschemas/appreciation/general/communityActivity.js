// عنصر نشاط مجتمعي واحد: النوع (من قائمة موحّدة) + العدد + إثباته.
const { Schema } = require("mongoose");
const { COMMUNITY_ACTIVITY_TITLE_ENUM } = require("../../../utils/appreciation/general/references");

const communityActivitySchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  title: [
    {
      type: String,
      enum: COMMUNITY_ACTIVITY_TITLE_ENUM,
    },
  ],
  count: { type: Number },
  file: { type: String },
});

module.exports = communityActivitySchema;
