const { Schema } = require('mongoose');

const paymentSchema = new Schema(
  {
    valueNumber: { type: Number, min: [0, 'قيمة الدفع لا يمكن أن تكون سالبة'] },
    valueWords: { type: String },
    currency: {
      type: String,
      enum: ['USD', 'EUR', 'CHF', 'GBP', 'JPY', 'EGP', 'SAR'],
    },
    date: { type: Date },
    name: { type: String },
    receiptNumber: { type: String },
    method: {
      type: String,
      enum: ['نقدي', 'تحويل من حساب', 'فيزا'],
    },
  },
  { _id: false }
);

const financialDetailsSchema = new Schema(
  {
    isPaidByApplicant: { type: Boolean, default: false },
    payment: paymentSchema,
  },
  { _id: false }
);

const getParentApplicationStatus = (subdoc) => {
  try {
    const entry = subdoc.parent && subdoc.parent();
    const app = entry && entry.parent && entry.parent();
    return app && app.status;
  } catch {
    return undefined;
  }
};

financialDetailsSchema.pre('validate', function () {
  if (getParentApplicationStatus(this) === 'draft') return;

  if (this.isPaidByApplicant) {
    const p = this.payment;
    if (!p || p.valueNumber === undefined || p.valueNumber === null || !p.currency || !p.method || !p.date) {
      this.invalidate('payment', 'يجب إدخال بيانات الدفع كاملة (القيمة والعملة وطريقة الدفع والتاريخ) عند تحديد أن المتقدم دفع الرسوم');
    }
  }
});

module.exports = financialDetailsSchema;