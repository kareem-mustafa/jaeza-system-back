const { z } = require("zod");

const objectId = z
  .string({ required_error: "المعرف مطلوب" })
  .refine((val) => require("mongoose").isValidObjectId(val), {
    message: "معرف غير صالح",
  });

const journalRoleEnum = z.enum(["باحث اول", "باحث مراسل", "غير ذلك"]);
const wosQuartileEnum = z.enum(["q1", "q2", "q3", "q4", "other"]);
const scopusQuartileEnum = z.enum(["q1", "q2", "q3", "q4", "other"]);
const applicationStatusEnum = z.enum([
  "draft",
  "pending",
  "under_review",
  "evaluated",
  "rejected",
  "accepted",
]);
const journalStatusEnum = z.enum(["pending", "approved", "rejected"]);

const journalEntrySchema = z.object({
  journalTitle: z.string({ required_error: "عنوان المجلة مطلوب" }).min(1, "عنوان المجلة مطلوب"),
  journalUrl: z.string().optional(),
  isDrafted: z.boolean().optional(),
  wosClassification: z
    .object({
      active: z.boolean().optional(),
      wosQuartile: wosQuartileEnum.optional(),
    })
    .optional(),
  scopusClassification: z
    .object({
      active: z.boolean().optional(),
      scopusQuartile: scopusQuartileEnum.optional(),
    })
    .optional(),
  journalRole: journalRoleEnum.optional(),
  impactFactor: z.number().min(0).max(10).optional(),
  researchTitle: z.string({ required_error: "عنوان البحث مطلوب" }).min(1, "عنوان البحث مطلوب"),
  researchUrl: z.string().optional(),
  researchAuthors: z.array(z.string()).optional(),
  publishDate: z.string().optional(),
  journalId: z.string().optional(),
  pageCountFrom: z.string().optional(),
  pageCountTo: z.string().optional(),
  DOIFactor: z.string().optional(),
});

const paymentSchema = z
  .object({
    valueNumber: z.number().optional(),
    valueWords: z.string().optional(),
    currency: z.enum(["USD", "EUR", "CHF", "GBP", "JPY", "EGP", "SAR"]).optional(),
    date: z.string().optional(),
    name: z.string().optional(),
    receiptNumber: z.string().optional(),
    method: z.enum(["cash", "transfer", "visa", "نقدي", "تحويل من حساب", "فيزا"]).optional(),
  })
  .optional();

const financialDetailsSchema = z
  .object({
    isPaidByApplicant: z.boolean().optional(),
    payment: paymentSchema,
    uploadedFiles: z
      .object({
        invoiceFile: z.string().optional(),
        confirmationFile: z.string().optional(),
        declarationFile: z.string().optional(),
      })
      .optional(),
  })
  .optional();

const internationalResearchEvaluationSchema = z
  .object({
    journals: z.array(journalEntrySchema).optional(),
    financialDetails: financialDetailsSchema,
  })
  .optional();

const createApplicationSchema = z.object({
  awardId: objectId,
  internationalResearchEvaluation: internationalResearchEvaluationSchema.optional(),
});

const updateApplicationSchema = z.object({
  awardId: objectId.optional(),
  internationalResearchEvaluation: internationalResearchEvaluationSchema.optional(),
});

const assignJudgersSchema = z.object({
  judgeIds: z
    .array(objectId, { required_error: "يجب اختيار محكم واحد على الأقل" })
    .min(1, "يجب اختيار محكم واحد على الأقل"),
});

const updateJournalEntryStatusSchema = z.object({
  status: journalStatusEnum,
});

const updateApplicationStatusSchema = z.object({
  status: applicationStatusEnum,
});

module.exports = {
  createApplicationSchema,
  updateApplicationSchema,
  assignJudgersSchema,
  updateJournalEntryStatusSchema,
  updateApplicationStatusSchema,
};
