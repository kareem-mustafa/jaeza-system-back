process.env.JWT_SECRET ||= "x";
require("./models/global/Award.js");
try { require("./models/global/University"); } catch (e) { console.log("U:", e.message); }
try { require("./models/global/College"); } catch (e) { console.log("C:", e.message); }
try { require("./models/global/Department"); } catch (e) { console.log("D:", e.message); }
try { require("./models/global/Author"); } catch (e) { console.log("A:", e.message); }
require("dotenv").config();
const mongoose = require("mongoose");
const ctrl = require("./controller/appreciation/human/application");
const evalCtrl = require("./controller/appreciation/human/evaluation");
const Application = require("./models/appreciation/human/application");

const makeRes = (label) => {
  const res = {
    statusCode: 0,
    body: null,
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
  return { res, label };
};

const run = async (fn, req, label) => {
  const { res } = makeRes(label);
  let threw = null;
  try { await new Promise((resolve, reject) => fn(req, res, (e) => reject(e || new Error("next(err)"))).then?.(resolve, reject) ?? resolve()); }
  catch (e) { threw = e; }
  if (threw) {
    console.log("THREW", label, "=>", threw.message);
    console.log(threw.stack.split("\n").slice(0, 8).join("\n"));
  } else {
    console.log("handler done", label, "status:", res.statusCode, res.body?.success, res.body?.code || "");
    if (res.statusCode >= 500 || res.body?.success === false) {
      console.log("  body:", JSON.stringify(res.body).slice(0, 300));
    }
  }
};

(async () => {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI || process.env.MONGO_URL);
  const apps = await Application.find().sort({ createdAt: -1 }).limit(2).lean();
  const judgeId = apps[0]?.judgmentIds?.[0] || apps[0]?.judgmentIds;
  const user = { _id: (Array.isArray(judgeId) ? judgeId[0] : judgeId) || "507f191e810c19729de860ea", role: (process.env.ROLE||"judge") };
  for (const app of apps) {
    const id = app._id.toString();
    console.log("=== app", id, "status:", app.status, "judgments:", JSON.stringify(app.judgmentIds));
    const req = { params: { id }, user, headers: {} };
    await run(ctrl.getApplication, req, "getApplication " + id);
    await run(evalCtrl.getEvaluationSummary, req, "getEvaluationSummary " + id);
    await run(evalCtrl.getSuggestedGrades, req, "getSuggestedGrades " + id);
    await run(evalCtrl.getMyEvaluation, req, "getMyEvaluation " + id);
  }
  await mongoose.disconnect();
  process.exit(0);
})().catch((e) => { console.error("FATAL", e); process.exit(1); });
