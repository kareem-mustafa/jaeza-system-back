// Human sector evaluation limits — from official Human PDF requirements.

const EVALUATION_LIMITS = {
  // Section A: النشر العلمي = 40
  councilApprovedResearchScore: { total: 40 },
  // Section B: التقييم العلمي للبحوث الدولية = 20
  internationalResearchEvaluationScore: {
    total: 20,
    researchRoleScore: 4,
    publicationTierScore: 16,
  },
  // Section C = 40 (individual items)
  // Item 1: Awards = 5
  awardsGrantsPatents: { total: 5 },
  // Item 2: Membership = 5
  scientificBodyMembership: { total: 5 },
  // Item 3: Conferences = 5
  conferenceParticipation: { total: 5 },
  // Item 4: Thesis = 5
  thesisSupervision: { total: 5 },
  // Item 5: Combined group = 5
  combinedGroupScore: { total: 5 },
  // Item 6: Funded research projects = 2 (part of block 5)
  // Block 6 (administrative + community) items with per-item values:
  // Item 7: Study programs = 2
  studyPrograms: { total: 2 },
  // Item 8: National projects = 3
  nationalProjects: { total: 3 },
  // Item 9: Caravans/consultations = 2
  caravansConsultations: { total: 2 },
  // Item 10: Community programs = 2
  communityPrograms: { total: 2 },
  // Item 11: Charitable associations = 2
  charitableAssociations: { total: 2 },
  // Item 12: Public service = 2
  publicServiceWorks: { total: 2 },
  // Item 13: Quality (no individual cap; part of block 6)
  qualityActivities: { total: 100 },
  // Item 14: University activities = no score (TODO)
  universityActivities: { total: 0 },
  // Item 15: Student/community activities = 2 points each (no individual cap; inside block 6 cap 15)
  studentCommunityActivities: { total: 2 },
  // Item 16: Admin positions (no individual cap; part of block 6)
  administrativePositions: { total: 100 },
  // Block 6 (administrative + community) cap = 15
  part2Total: { total: 15 },
  // Section C total = 40
  scientificActivityTotal: { total: 40 },
  finalScore: 100,
};

const HUMAN_LIMITS_V2 = {
  sectionA: 55,
  councilResearch: { total: 20 },
  internationalResearch: { total: 35 },
  sectionB: { total: 45 },
  awardsGrantsPatents: { total: 7 },
  scientificBodyMembership: { total: 7 },
  conferenceParticipation: { total: 7 },
  thesisSupervision: { total: 7 },
  combinedGroupScore: { total: 7 },
  block6: { total: 10 },
  studyPrograms: { total: 2 },
  nationalProjects: { total: 3 },
  caravansConsultations: { total: 2 },
  communityPrograms: { total: 2 },
  charitableAssociations: { total: 2 },
  publicServiceWorks: { total: 2 },
  qualityActivities: { total: 100 },
  universityActivities: { total: 0 },
  studentCommunityActivities: { total: 2 },
  administrativePositions: { total: 100 },
  part2Total: { total: 10 },
  scientificActivityTotal: { total: 45 },
  finalScore: 100,
};

module.exports = { EVALUATION_LIMITS, HUMAN_LIMITS_V2 };