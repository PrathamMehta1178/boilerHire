import assert from "node:assert/strict";
import test from "node:test";
import { deflateRawSync } from "node:zlib";
import { checkRules, minHours, rankJobs } from "../docs/match.js";
import { docxText } from "../docs/resume.js";

const NOW = Date.parse("2026-12-29");
const job = (title, description = "", posted = "2026-12-01") => ({ title, description, posted });
const blocked = (j, p) => checkRules(j, p, NOW).blocked;

test("hours: weekly minimum, ignoring 'up to' and full-time summer hours", () => {
  assert.equal(minHours("15–20 hours per week"), 15);
  assert.equal(minHours("5-10 hours per week, summer 35-40 hours per week"), 5);
  assert.equal(minHours("up to 20 hours/week"), null);
  assert.equal(minHours("at least 8 hours of work per week"), 8);
  assert.equal(minHours("$10 per hour"), null);
});

test("class level rules", () => {
  const both = job("Tutor", "Must be a current undergraduate or graduate student");
  const under = job("Aide", "This posting is for current Purdue undergraduate students only.");
  const grad = job("Graduate Tutor", "All tutors must a graduate student in good academic standing.");
  assert.deepEqual(blocked(both, { level: "graduate" }), []);
  assert.equal(blocked(under, { level: "graduate" }).length, 1);
  assert.deepEqual(blocked(under, { level: "undergraduate" }), []);
  assert.equal(blocked(grad, { level: "undergraduate" }).length, 1);
  assert.deepEqual(blocked(grad, { level: "" }), []);
  assert.equal(blocked(job("T", "must be at least sophomores"), { level: "first-year" }).length, 1);
});

test("work-study rules", () => {
  const only = job("Front Desk", "MUST BE WORK-STUDY ELIGIBLE.");
  assert.equal(blocked(only, { workStudy: "no" }).length, 1);
  assert.deepEqual(checkRules(only, { workStudy: "yes" }, NOW).cautions, []);
  assert.equal(checkRules(only, { workStudy: "" }, NOW).cautions.length, 1);
  assert.deepEqual(blocked(job("Dining", "Will take work study and non-work study"), { workStudy: "no" }), []);
  assert.deepEqual(blocked(job("Lab", "Federal work study is not required"), { workStudy: "no" }), []);
});

test("cautions: credentials, evenings, hours, stale posts", () => {
  const emt = job("EMT", "must hold a current EMT certification");
  assert.equal(checkRules(emt, { resume: "Certified EMT" }, NOW).cautions.length, 0);
  assert.equal(checkRules(emt, { resume: "Cashier" }, NOW).cautions.length, 1);
  const late = job("Desk", "Evenings required. 15-20 hours per week.", "2024-01-01");
  assert.equal(checkRules(late, { evenings: "no", maxHours: 10 }, NOW).cautions.length, 3);
});

test("ranking: best fit first, ruled-out jobs last, reasons given", () => {
  const jobs = [
    job("Life Science Tutor", "Tutor students in biology"),
    job("Front Desk Assistant", "MUST BE WORK-STUDY ELIGIBLE. Customer service at the front desk"),
    job("Library Attendant", "Customer service and troubleshooting at the front desk")];
  const ranked = rankJobs(jobs, { resume: "Cashier with customer service and tech support experience",
    kinds: ["Desk and attendant"], workStudy: "no" }, NOW);
  assert.deepEqual(ranked.map(r => r.job.title), ["Library Attendant", "Life Science Tutor", "Front Desk Assistant"]);
  assert.equal(ranked[0].label, "Strong match");
  assert.match(ranked[0].reasons.join(), /customer service, troubleshooting/);
  assert.equal(ranked[2].label, "Not eligible");
});

test("ranking works with only a resume, only interests, or nothing in common", () => {
  const jobs = [job("Tutor", "Tutoring math"), job("Parking Attendant", "Greet fans")];
  assert.equal(rankJobs(jobs, { resume: "Tutored math" }, NOW)[0].job.title, "Tutor");
  assert.equal(rankJobs(jobs, { kinds: ["Desk and attendant"] }, NOW)[0].job.title, "Parking Attendant");
  for (const r of rankJobs(jobs, { resume: "zzz" }, NOW)) assert.equal(r.label, "Weak match");
  assert.deepEqual(rankJobs([], { resume: "x" }, NOW), []);
});

test("Word files: compressed document text is extracted", async () => {
  const xml = Buffer.from("<w:p><w:t>Python &amp; SQL</w:t></w:p><w:p><w:t>Cashier</w:t></w:p>");
  const name = Buffer.from("word/document.xml"), data = deflateRawSync(xml);
  const local = Buffer.alloc(30), central = Buffer.alloc(46), end = Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50); local.writeUInt16LE(name.length, 26);
  central.writeUInt32LE(0x02014b50); central.writeUInt16LE(8, 10);
  central.writeUInt32LE(data.length, 20); central.writeUInt16LE(name.length, 28);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(1, 10); end.writeUInt32LE(30 + name.length + data.length, 16);
  const zip = Uint8Array.from(Buffer.concat([local, name, data, central, name, end]));
  assert.equal((await docxText(zip.buffer)).trim(), "Python & SQL\nCashier");
  await assert.rejects(docxText(new Uint8Array(50).buffer));
});
