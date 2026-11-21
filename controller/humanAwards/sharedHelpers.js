// مساعدات مشتركة بين مصنعي كنترولرات جوائز العلوم الإنسانية
// (الطلبات والتقييمات — التقديرية والتشجيعية). محايدة تمامًا: لا تنتمي
// لجائزة بعينها ولا تعتمد على أي موديل.

const mongoose = require("mongoose");

const PRIVILEGED_ROLES = ["admin", "supervisor"];

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

const isPrivileged = (role) => PRIVILEGED_ROLES.includes(role);

// يعمل مع المرجع المعبّأ ({ _id }) أو ObjectId أو النص كما هو
const idOf = (ref) => String(ref?._id || ref);

const isOwnerOf = (application, userId) => idOf(application.applicantId) === userId;

const isAssignedJudge = (application, userId) =>
  (application.judgmentIds || []).some((judge) => idOf(judge) === userId);

module.exports = { PRIVILEGED_ROLES, isValidId, isPrivileged, idOf, isOwnerOf, isAssignedJudge };
