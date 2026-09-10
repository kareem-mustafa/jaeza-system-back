const egyptTime = () => {
  return new Date(
    new Date().toLocaleString("en-US", { timeZone: "Africa/Cairo" }),
  );
};

const egyptTimestamps = (schema) => {
  schema.add({
    createdAt: { type: Date, default: egyptTime },
    updatedAt: { type: Date, default: egyptTime },
  });

  schema.pre("save", function () {
    if (this.isNew) this.createdAt = egyptTime();
    this.updatedAt = egyptTime();
  });

  schema.pre("findOneAndUpdate", function () {
    this.set({ updatedAt: egyptTime() });
    
  });
};

module.exports = { egyptTime, egyptTimestamps };
