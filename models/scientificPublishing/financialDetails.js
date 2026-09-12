// التفاصيل المالية للتقديم على جائزة النشر العلمى
const { Schema } = require('mongoose');

const paymentSchema = new Schema(
  {
    valueNumber: { type: Number },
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
      enum: ['cash', 'transfer', 'visa', 'نقدي', 'تحويل من حساب', 'فيزا'],
    },
  },
  { _id: false }
);

const uploadedFilesSchema = new Schema(
  {
    invoiceFile: { type: String },
    confirmationFile: { type: String },
    declarationFile: { type: String },
  },
  { _id: false }
);

const financialDetailsSchema = new Schema(
  {
    isPaidByApplicant: { type: Boolean, default: false },
    payment: paymentSchema,
    uploadedFiles: uploadedFilesSchema,
  },
  { _id: false }
);

module.exports = financialDetailsSchema;
