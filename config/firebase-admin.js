// إعدادات مشترك: firebaseApp، messaging.
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getMessaging } = require('firebase-admin/messaging');

const firebaseApp = initializeApp({
  credential: applicationDefault()
});

const messaging = getMessaging(firebaseApp);

module.exports = {
  firebaseApp,
  messaging
};