# Step 1 Report — What must change/drop in Superiority → Appreciation controllers/routes

## controller/superiority/general/application.js

| Line range / Symbol | Superiority-specific | Appreciation action |
|---|---|---|
| `Application` import (line 2) | `models/superiority/general/application` | Change to appreciation model |
| `Evaluation`, `Grades` (lines 3-4) | Superiority evaluation/grades | Change to appreciation evaluation/grades |
| `groupResearchFilesByIndex`, `researchAttachmentsFromFiles` (lines 18-23) | Research-file grouping (entries) | **Drop** (no `internationalResearchEvaluation`) |
| `renameSuperiorityGeneralFiles` (line 26) | File naming for superiority | Keep shared naming logic but reuse appreciation file naming if different |
| `researchAuthorsPopulate`, `RESEARCH_AUTHORS_PATH` (lines 33-35) | Research authors | **Drop** (no research entries) |
| `validateAdministrativePositions` (line 636) | Checks `ADMINISTRATIVE_POSITION_PARENT` (`"مناصب إدارية"`) in community activities + `administrativePosition` | **Drop** or adapt: appreciation has no `"مناصب إدارية"` title and no `administrativePosition` field on community entry |
| `absorbLegacyAdministrativePositions` / `absorbStoredAdministrativePositions` (lines 821-859) | Converts `administrativePositions` array into community entries | **Drop** (appreciation uses separate `administrativePositions` array with proof) |
| `entryPath` uses `"internationalResearchEvaluation"` (line 194) | Path helper for research entries | **Drop** (not used) |
| `SERVER_MANAGED_ENTRY_FIELDS` (line 100) | Same list; keep |
| `ITEM_FILE_ROOTS` (line 111) | `scientificActivity` + `internationalPublishing` | Keep; no `internationalResearchEvaluation` |
| `buildReferencePrefix` / `nextReferenceCode` (lines 321-347) | Uses prize prefixes (`"S"` for Superiority) | Adapt `PRIZE_PREFIX` for appreciation (`"A"`) — already handled by shared `PRIZE_PREFIX` map if updated in `config/formRules` |
| `renameApplicationFilesWithCode` (line 350) | Updates `internationalResearchEvaluation`, `scientificActivity`, `internationalPublishing` | Remove `internationalResearchEvaluation` from field list |
| `createApplication`: uses `internationalResearchEvaluation` (line 1252, 1267, 1275, 1321) | Creates research entries, attaches files, validates authors, saves entries | **Drop** all research-entry handling; keep only `scientificActivity` + `internationalPublishing` |
| `updateApplication`: uses `prepareEntries`, `syncResearchAttachmentsFromEntries`, `researchAuthorsPopulate` | Research entry editing/deletion/attachment sync | **Drop** |
| `deleteResearchEntry` (line 102/1357 route) | Route handler for deleting a research entry | **Drop** route |
| `validatePendingApplicationData`: validates `internationalResearchEvaluation` (lines 663-765) | Requires at least one entry, validates page ranges, authors, impact factor, WOS classification | **Drop** entire validation; replace with appreciation-specific validation (no research) |
| `requiredFileMessage` / `validateRequiredActivityFiles`: checks `REQUIRED_ITEM_FILES` (line 777) | Shared config item-file requirements | Keep (shared) |
| `notifyAdminsOfAddedEntries` (line 596) | Message mentions "بحث جديد" / "أبحاث جديدة" | Adapt message or keep (message is generic enough) |

## controller/superiority/general/evaluation.js

| Line range / Symbol | Superiority-specific | Appreciation action |
|---|---|---|
| Imports (lines 1-13) | `Application`, `Evaluation`, `generalSectorGrades`, `judgeProgress` | Change model/util imports to appreciation versions |
| `buildEvaluation` (lines 132-164) | Uses `scipScore`, `internationalResearchEvaluationScore`, `scientificActivity` | Change to appreciation evaluation structure (`scipScore` without `intlLimits.researchRoleScore`/`quartileScore`); drop `internationalResearchEvaluationScore`; keep `scientificActivity` |
| `ACTIVITY_KEYS` (line 24) | Includes all scientific keys | Same; keep |
| `refreshApplicationScores` (lines 177-190) | Updates `finalAvgScore`, `judgmentsBy` using evaluations | Same logic; keep |
| `calculateGrades` / `upsertSuggestedGrades` imports (line 8) | `generalSectorGrades` (superiority) | Change to `appreciationSectorGrades` |
| `getSuggestedGrades`, `createEvaluation`, `updateEvaluation`, etc. | Same workflow | Keep with appreciation model/validator imports |

## controller/superiority/general/generalEvaluationPdf.js

| Line range / Symbol | Superiority-specific | Appreciation action |
|---|---|---|
| `judgeEvaluationPdf`, `supervisorEvaluationPdf` exports | PDF generation for evaluations | Create appreciation copies; pass prizeKey `"Appreciation"` instead of `"Superiority"`; reuse `utils/evaluationPdf.js` which already supports `Appreciation_General` |

## routes/superiority/general/application.js

| Line / Section | Superiority-specific | Appreciation action |
|---|---|---|
| Model import (line 14) | `GeneralApplication` (superiority) | Change to appreciation application model |
| Validators import (lines 15-20) | `generalApplicationValidators` (superiority) | Change to appreciation validators |
| Controller import (lines 21-44) | `controller/superiority/general/application` + `evaluation` + `generalEvaluationPdf` | Change to appreciation controllers |
| Route `/` POST (line 58) | `createApplication` from superiority controller | Use appreciation controller |
| Route `PUT /:id` (line 70) | `updateApplication` from superiority controller | Use appreciation controller |
| Route `GET /user/:userId` (line 83) | Same | Keep |
| Route `GET /all`, `/judge`, `GET /:id` | Same | Keep |
| Route `DELETE /:id` (line 93) | `deleteApplication` | Keep |
| Route `DELETE /:id/researches/:research_id` (line 101) | Deletes a research entry | **Drop** (no research entries) |
| Routes `PATCH /:id/judges` (line 109) | `assignJudgers` | Keep identical judge workflow (`JUDGES_COUNT` from shared `applicationStatus`) |
| Routes `PATCH /:id/judges/me/start`, `/me/finish` (lines 119+) | Judge progress | Keep |
| Routes for evaluation (lines from evaluation controller import) | All evaluation routes | Keep with appreciation controllers/validators |
| Route for PDF (`GET /:id/evaluation/pdf` etc.) | Uses `judgeEvaluationPdf`, `supervisorEvaluationPdf` | Change to appreciation PDF controllers |

## Summary of drops / changes for Phase 3a controllers

- **Drop**: `internationalResearchEvaluation`, all research-entry processing (`prepareEntries`, `syncResearchAttachmentsFromEntries`, `deleteResearchEntry`, `buildAttachmentsList` for research), `academicActivities`, `bookTranslation`, `researchAuthorsPopulate`, `ABSORB_LEGACY` positions logic.
- **Keep unchanged**: judge workflow (`judgeProgress`, `replacedJudges`, `judgmentIds`, `judgePopulate`), status enum (`SUPERIORITY_STATUS_VALUES`), `JUDGES_COUNT`, `finalAvgScore`, file-handling helpers (`getRequestFiles`, `fileToUrl`, `renameApplicationFiles`), `buildReferencePrefix` (adapt prefix key only).
