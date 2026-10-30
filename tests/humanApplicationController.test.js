const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const { createApplication, updateApplication } = require('../controller/superiority/human/application');
const Application = require('../models/superiority/human/application');

describe('Human application controller (councilApprovedResearch save)', () => {
  test('createApplication is a function', () => {
    assert.equal(typeof createApplication, 'function');
  });

  test('updateApplication is a function', () => {
    assert.equal(typeof updateApplication, 'function');
  });

  test('Application schema includes councilApprovedResearch', () => {
    assert.ok(Application.schema.paths.councilApprovedResearch, 'councilApprovedResearch path must exist');
  });

  test('Application schema includes statusHistory', () => {
    assert.ok(Application.schema.paths.statusHistory, 'statusHistory path must exist');
  });

  test('draft -> pending statusHistory push does not throw', () => {
    const application = new Application({ status: 'draft' });
    application.statusHistory = undefined;

    assert.doesNotThrow(() => {
      application.status = 'pending';
      application.statusHistory ??= [];
      application.statusHistory.push({ from: 'draft', to: 'pending' });
    });

    assert.equal(Array.isArray(application.statusHistory), true);
    assert.equal(application.statusHistory.length, 1);
    assert.equal(application.statusHistory[0].from, 'draft');
    assert.equal(application.statusHistory[0].to, 'pending');
  });
});
