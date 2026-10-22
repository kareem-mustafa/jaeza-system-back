const express = require("express");
const { getFormRules } = require("../../config/formRules");

const router = express.Router();

router.get("/form-rules", (req, res) => {
  res.status(200).json({ success: true, data: getFormRules() });
});

module.exports = router;
