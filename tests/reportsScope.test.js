"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildScopeFilter } = require("../controller/global/reports");

const ME = "judge-me";
const SUP_ID = "supervisor-1";
const ASSIGNED = ["app-assigned-1", "app-assigned-2"];

test("admin/supervisor scope is unrestricted in both pages", () => {
  assert.deepEqual(buildScopeFilter("admin", "a1"), {});
  assert.deepEqual(buildScopeFilter("supervisor", "s1", { mine: true }), {});
});

test("applicant scope: supervisor-signed final reports on own applications only", () => {
  const scope = buildScopeFilter("applicant", ME, { supervisorIds: [SUP_ID] });
  assert.equal(scope.applicantId, ME);
  assert.equal(scope.fileType, "upload");
  assert.deepEqual(scope.$or, [
    { uploaderRole: { $in: ["admin", "supervisor"] } },
    { createdBy: { $in: [SUP_ID] } },
  ]);
});

test("judge assigned scope: own creations plus supervisor reports on assigned applications", () => {
  const scope = buildScopeFilter("judge", ME, {
    supervisorIds: [SUP_ID],
    assignedIds: ASSIGNED,
  });
  assert.deepEqual(scope.applicationId, { $in: ASSIGNED });
  assert.deepEqual(scope.$or[0], { createdBy: ME });
  assert.deepEqual(scope.$or[1], {
    $or: [
      { uploaderRole: { $in: ["admin", "supervisor"] } },
      { createdBy: { $in: [SUP_ID] } },
    ],
  });
});

test("judge assigned scope with no assigned applications matches nothing", () => {
  assert.deepEqual(buildScopeFilter("judge", ME, { assignedIds: [] }), { _id: null });
});

test("judge mine scope: supervisor-signed finals on applications where judge is the applicant", () => {
  const scope = buildScopeFilter("judge", ME, {
    mine: true,
    supervisorIds: [SUP_ID],
    assignedIds: ASSIGNED,
  });
  assert.equal(scope.applicantId, ME);
  assert.equal(scope.fileType, "upload");
  assert.equal(scope.applicationId, undefined);
});

test("unknown roles are forbidden (null scope)", () => {
  assert.equal(buildScopeFilter("guest", ME), null);
  assert.equal(buildScopeFilter("guest", ME, { mine: true }), null);
});
