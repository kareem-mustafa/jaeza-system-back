// مخططات إدخال طلبات جائزة الجامعة التقديرية — العلوم الإنسانية.
// كل المنطق في المصنع المشترك، والفرق هنا في عدد الأبحاث فقط.

const {
  buildApplicationValidators,
  COUNCIL_RATING_BANDS,
  RESEARCHER_ROLES,
} = require("../humanAwards/applicationValidators");
const { MAX_ENCOURAGING_RESEARCH_ENTRIES } = require("../../utils/applicationStatus");

module.exports = {
  ...buildApplicationValidators({
    maxEntries: MAX_ENCOURAGING_RESEARCH_ENTRIES,
  }),
  COUNCIL_RATING_BANDS,
  RESEARCHER_ROLES,
};
