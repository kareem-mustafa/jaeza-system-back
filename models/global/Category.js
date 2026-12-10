// نموذج Mongoose لـمشترك: model Category، الحقول: _id، type، title.
const { Schema, model, Types } = require("mongoose");

const categorySchema = new Schema(
  {
    _id: { type: Types.ObjectId, auto: true },
    type: { type: Types.ObjectId, ref: "Prize", required: true },
    title: {
      type: String,
      required: true,
      enum: [
        "العلوم الإنسانية والتربوية والتجارية",
        "العلوم والبحث العلمى التطبيقى",
      ],
    },
  },
  { timestamps: true },
);
categorySchema.index({ type: 1, title: 1 }, { unique: true });
module.exports = model("Category", categorySchema);