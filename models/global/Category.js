// القطاع
const { Schema, model, Types } = require("mongoose");

const categorySchema = new Schema(
  {
    type: { type: Types.ObjectId, ref: "Prize", required: true },
    title: {
      type: String,
      enum: [
        "العلوم الإنسانية والتربوية والتجارية",
        "العلوم والبحث العلمى التطبيقى",
      ],
    },
  },
  { timestamps: true },
);

module.exports = model("Category", categorySchema);
