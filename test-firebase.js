require('dotenv').config();

const { messaging } = require('./config/firebase-admin');

console.log('Firebase Admin initialized successfully.');
console.log('Messaging service:', !!messaging);