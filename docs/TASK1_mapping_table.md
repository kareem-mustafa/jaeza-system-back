# Field-mapping table: Superiority/General vs Appreciation/General (application model + scientificActivity)

## Top-level application model (models/appreciation/general/application.js vs models/superiority/general/application.js)

| Path / Field | Superiority | Appreciation | Action |
|---|---|---|---|
| _id | kept | kept | same |
| referenceCode | kept | kept | same |
| awardId | kept | kept | same |
| applicantId | kept | kept | same |
| judgmentIds | kept | kept | same |
| replacedJudges | kept | kept | same |
| judgmentsBy | kept | kept | same |
| judgeProgress | kept | kept | same |
| status (enum SUPERIORITY_STATUS_VALUES) | kept | kept | same |
| statusReason | kept | kept | same |
| statusHistory | kept | kept | same |
| finalAvgScore | kept | kept | same |
| internationalPublishing | kept | kept | same |
| internationalResearchEvaluation (array of researchEntry) | kept | **REMOVED** | not on appreciation form |
| scientificActivity | kept | kept | see sub-table below |

## scientificActivity sub-schema comparison

Superiority source: subschemas/scientificActivity.js (shared) — includes:
- awardsGrantsPatents, scientificBodyMembership, conferenceParticipation, thesisSupervision, publishedWorks, reviewActivities, fundedResearch
- academicActivities (thesisSupervision + publishedWorks + reviewActivities + bookTranslation)
- communityActivities [subschemas/communityActivityEntry]
- administrativePositions [subschemas/administrativePosition]

Appreciation source: models/appreciation/general/scientificActivity.js — includes:
- awardsGrantsPatents, scientificBodyMembership, conferenceParticipation, thesisSupervision, publishedWorks, reviewActivities, fundedResearch
- communityActivities [models/appreciation/general/communityActivityEntry] (appreciation-specific titles)
- administrativePositions [subschemas/administrativePosition] (shared positions enum)

| Sub-field | Superiority | Appreciation | Note |
|---|---|---|---|
| awardsGrantsPatents | kept | kept | shared |
| scientificBodyMembership | kept | kept | shared |
| conferenceParticipation | kept | kept | shared |
| thesisSupervision | kept | kept | shared |
| publishedWorks | kept | kept | shared |
| reviewActivities | kept | changed | appreciation adds isPromotionCommittee (models/appreciation/general/reviewActivities.js) |
| fundedResearch | kept | kept | shared |
| academicActivities | kept | **REMOVED** | not on appreciation form |
| bookTranslation (inside academicActivities) | kept | **REMOVED** | not on appreciation form |
| communityActivities | kept | kept | title list changed (APPRECIATION_COMMUNITY_ACTIVITY_TITLES) |
| administrativePositions | kept | kept | shared positions list (ADMINISTRATIVE_POSITIONS) |

## Conclusion: kept / removed / new / changed
- **Kept**: workflow/status fields, referenceCode, award/applicant IDs, judge arrays, internationalPublishing, finalAvgScore, all scientific-activity items except academicActivities/bookTranslation, administrativePositions array.
- **Removed**: `internationalResearchEvaluation` (top-level), `academicActivities` and `bookTranslation` (inside scientificActivity).
- **New / changed**: `reviewActivities` gains `isPromotionCommittee`; `communityActivities` uses appreciation-specific title list (adds "مشاركة في أعمال إنشائية"); `communityActivityEntry` model must drop `administrativePosition` (positions have their own array) and must drop "مناصب إدارية" from the appreciation title list.
