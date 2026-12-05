const test = require("node:test");
const assert = require("node:assert/strict");

const {
  shareCountedGroupItemFiles,
} = require("../../utils/appreciation/general/generalSectorFiles");

const IMG = "/uploads/appreciation/general/proof.png";

test("مشاركة إثبات صف الجوائز مع كل عناصر العدّاد", () => {
  const sa = {
    awardsGrantsPatents: [
      { scope: "عالمي", kind: "جائزة", image: IMG },
      { scope: "عالمي", kind: "جائزة" },
      { scope: "عالمي", kind: "جائزة" },
      { scope: "عالمي", kind: "جائزة" },
    ],
  };

  shareCountedGroupItemFiles(sa);

  assert.deepEqual(
    sa.awardsGrantsPatents.map((entry) => entry.image),
    [IMG, IMG, IMG, IMG],
  );
});

test("المشاركة محصورة في نفس النطاق والنوع ولا تمس الصفوف الأخرى", () => {
  const sa = {
    awardsGrantsPatents: [
      { scope: "عالمي", kind: "جائزة", pdf: "/proof-global-award.pdf" },
      { scope: "عالمي", kind: "جائزة" },
      { scope: "عالمي", kind: "منحة" },
      { scope: "إقليمي", kind: "جائزة" },
    ],
  };

  shareCountedGroupItemFiles(sa);

  assert.equal(sa.awardsGrantsPatents[1].pdf, "/proof-global-award.pdf");
  assert.equal(sa.awardsGrantsPatents[2].pdf, undefined);
  assert.equal(sa.awardsGrantsPatents[3].pdf, undefined);
});

test("لا نستبدل ملفًا موجودًا ولا نشارك عناصر بلا هوية صف", () => {
  const sa = {
    awardsGrantsPatents: [
      { scope: "عالمي", kind: "جائزة", image: IMG },
      { scope: "عالمي", kind: "جائزة", image: "/own.png" },
      { kind: "جائزة" },
      { scope: "", kind: "" },
    ],
  };

  shareCountedGroupItemFiles(sa);

  assert.equal(sa.awardsGrantsPatents[1].image, "/own.png");
  assert.equal(sa.awardsGrantsPatents[2].image, undefined);
  assert.equal(sa.awardsGrantsPatents[3].image, undefined);
});

test("المشاركة تعمل للمنح وبراءات الاختراع والنطاقات الإقليمي والمحلي", () => {
  const sa = {
    awardsGrantsPatents: [
      { scope: "إقليمي", kind: "منحة", pdf: "/regional-grant.pdf" },
      { scope: "إقليمي", kind: "منحة" },
      { scope: "محلي", kind: "جائزة", image: IMG },
      { scope: "محلي", kind: "جائزة" },
      { scope: "عالمي", kind: "براءة اختراع", image: "/patent.png" },
      { scope: "عالمي", kind: "براءة اختراع" },
    ],
  };

  shareCountedGroupItemFiles(sa);

  assert.equal(sa.awardsGrantsPatents[1].pdf, "/regional-grant.pdf");
  assert.equal(sa.awardsGrantsPatents[3].image, IMG);
  assert.equal(sa.awardsGrantsPatents[5].image, "/patent.png");
});

test("المشاركة تعمل لباقي مجموعات النشاط المحسوبة بالعدّاد", () => {
  const sa = {
    scientificBodyMembership: [
      { type: "عضوية جمعية علمية متخصصة", image: IMG },
      { type: "عضوية جمعية علمية متخصصة" },
    ],
    conferenceParticipation: [
      { type: "حضور مؤتمر محلي", pdf: "/conf.pdf" },
      { type: "حضور مؤتمر محلي" },
      { type: "حضور مؤتمر دولي" },
    ],
    reviewActivities: [
      { type: "تحكيم رسائل علمية", image: IMG },
      { type: "تحكيم رسائل علمية" },
    ],
    fundedResearch: [
      { role: "مشروع بحثي ممول من الجامعة", pdf: "/funded.pdf" },
      { role: "مشروع بحثي ممول من الجامعة" },
    ],
  };

  shareCountedGroupItemFiles(sa);

  assert.equal(sa.scientificBodyMembership[1].image, IMG);
  assert.equal(sa.conferenceParticipation[1].pdf, "/conf.pdf");
  assert.equal(sa.conferenceParticipation[2].pdf, undefined);
  assert.equal(sa.reviewActivities[1].image, IMG);
  assert.equal(sa.fundedResearch[1].pdf, "/funded.pdf");
});

test("المجموعات غير المحسوبة بالعدّاد لا تتشارك الملفات", () => {
  const sa = {
    publishedWorks: [
      { scope: "دولي", image: IMG },
      { scope: "دولي" },
    ],
    communityActivities: [
      { title: ["نشاط"], image: IMG },
      { title: ["نشاط"] },
    ],
  };

  shareCountedGroupItemFiles(sa);

  assert.equal(sa.publishedWorks[1].image, undefined);
  assert.equal(sa.communityActivities[1].image, undefined);
});

test("آمن على القيم غير المتوقعة", () => {
  assert.doesNotThrow(() => shareCountedGroupItemFiles(null));
  assert.doesNotThrow(() => shareCountedGroupItemFiles({ awardsGrantsPatents: "x" }));
});
