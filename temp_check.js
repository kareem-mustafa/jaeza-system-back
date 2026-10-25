process.env.MONGO_URL = 'mongodb://127.0.0.1:27017/jaeza-system-test';
require('dotenv').config({ override: true });
const mongoose = require('mongoose');
(async () => {
  await mongoose.connect(process.env.MONGO_URL);
  const App = require('./models/appreciation/general/application');
  const a = await App.findOne({ referenceCode: { $regex: '^DEMO-' } }).sort({ createdAt: -1 }).lean();
  console.log('App:', a ? { id: String(a._id), ref: a.referenceCode, status: a.status } : 'NONE');
  await mongoose.disconnect();
})();
