// Ranks jobs against a resume and a few answers. Pure functions, no network, no page access.

// Kinds of work. `title` and `text` are looked for in postings, `resume` adds words people use on resumes.
export const KINDS = {
  "Desk and attendant": {
    title: /front desk|receptionist|attendant|proctor|monitor|building manager|help desk|technical representative|ticket office|office assistant/gi,
    text: /front desk|help desks?|receptionist|reception area|first point of contact|check-?in|check-?out process|walk-in|greet\w*|proctor\w*|front line/gi,
    resume: /front desk|reception\w*|host(?:ess)?|greeted|check-?in|concierge|cashier|library/gi },
  "Tech and IT": {
    title: /\bIT\b|technical|programmer|developer|\bQA\b|spatial computing/g,
    text: /troubleshoot\w*|software|technical support|technical questions|programming|unity|unreal|virtual reality|\bVR\b|database|functionality|computers|python|java\b|javascript/gi,
    resume: /computer science|software|help desk|python|java\b|javascript|c\+\+|\bsql\b|linux|react|git(?:hub)?\b|troubleshoot\w*|programming|networking|unity|unreal/gi },
  "Office and admin": {
    title: /office|clerical assistant|records|receptionist|peer counselor/gi,
    text: /data entry|filing|clerical duties|phone calls|answer\w* (?:the )?(?:tele)?phones?|answer emails|microsoft office|excel\b|administrative|student files|scheduling/gi,
    resume: /data entry|filing|administrative|office|excel\b|scheduling|records|receptionist|invoic\w*/gi },
  "Tutoring and teaching": {
    title: /tutor|teaching assistant|mentor/gi,
    text: /tutor\w*|teach\w*|mentor\w*|learning strategies|course material|instructors/gi,
    resume: /tutor\w*|teaching assistant|taught|mentor\w*|instructor|camp counselor/gi },
  "Research and labs": {
    title: /research|\blab(?:oratory)? assistant/gi,
    text: /laboratory|genetic\w*|experiments?|focus groups|data collection|field-scale research|research project|literature review|sequencing/gi,
    resume: /research\w*|laboratory|\blab\b|pcr\b|experiments?|data collection|literature review|microscop\w*/gi },
  "Media and design": {
    title: /video|media|3d artist|outreach specialist|communications/gi,
    text: /social media|video\w*|photograph\w*|graphic design|3d model\w*|animat\w*|canva|adobe|photoshop|content creation|youtube|news stories/gi,
    resume: /social media|video\w*|photograph\w*|graphic design|3d model\w*|animat\w*|blender|canva|adobe|photoshop|premiere|figma|journalis\w*/gi },
  "Events and athletics": {
    title: /sports|football|athletics|recwell|parking|ticket|summer program/gi,
    text: /game ?day|athletic events|special events|sporting|student-athletes|intramural|conference guests|fans\b/gi,
    resume: /athlet\w*|varsity|intramural|referee|event (?:staff|planning|coordinat\w*)|coach\w*|sports/gi },
  "Food service": {
    title: /dining|culinary|nutrition/gi,
    text: /dining|food|meals?\b|snacks?|kitchen/gi,
    resume: /restaurant|food|kitchen|barista|server\b|cook\w*|dining|catering|servsafe/gi },
  "Health and fitness": {
    title: /emt\b|pharmacy|personal trainer|sports med|ergonomics|fitness|ismail/gi,
    text: /first aid|prescriptions|medical care|fitness|exercise|wellness|ergonomic\w*|patients?/gi,
    resume: /\bemt\b|\bcna\b|cpr\b|first aid|pharmacy|patients?|clinic\w*|hospital|fitness|kinesiology|nursing/gi },
  "Outdoors and hands-on": {
    title: /golf course|farm|inspection crew|grounds|maint/gi,
    text: /outdoors|mowing|manual labor|field season|farmers|repair|equipment maintenance|lift(?:ing)?\b/gi,
    resume: /landscap\w*|farm\w*|construction|warehouse|outdoors|mowing|repair\w*|agricultur\w*|carpentry/gi },
};

// Specific skills, shown to the user as reasons.
const SKILLS = {
  "customer service": /customer service|customer support|guest service|cashier|retail|customers?\b/i,
  "troubleshooting": /troubleshoot\w*|tech(?:nical)? support|help desk/i,
  "Python": /\bpython\b/i, "Java": /\bjava\b/i, "JavaScript": /javascript|typescript|\breact\b/i,
  "C++ or C#": /c\+\+|c#/i, "SQL and databases": /\bsql\b|databases?\b/i, "Unity or Unreal": /\bunity\b|unreal engine/i,
  "VR and AR": /virtual reality|augmented reality|\bVR\b|\bAR\b|head-mounted/,
  "3D modeling": /3d model\w*|\bblender\b|\bmaya\b|3d art\w*/i,
  "software testing": /\bqa\b|quality assurance|software test\w*|unit test\w*/i,
  "Excel": /\bexcel\b|spreadsheets?/i, "data entry": /data entry/i,
  "data analysis": /data analy\w*|statistic\w*|qualitative (?:data|analysis|research)|tableau/i,
  "phones and email": /phone calls|answer\w* (?:the )?(?:tele)?phones?|answer(?:ed|ing)? emails/i,
  "scheduling": /scheduling|calendar management/i, "record keeping": /record.?keeping|filing|student files|maintain\w* records/i,
  "tutoring": /tutor\w*/i, "teaching": /teaching|taught|instructor/i, "mentoring": /mentor\w*/i,
  "writing": /\bwriting\b|copywriting|news stories|articles|blog/i, "social media": /social media|instagram|tiktok/i,
  "video production": /video (?:edit|product|process|record)\w*|premiere|final cut|videograph\w*|camera/i,
  "photography": /photograph\w*/i, "graphic design": /graphic design|photoshop|illustrator|canva|adobe|figma/i,
  "accessibility": /accessibility|\bwcag\b|captioning/i, "research": /research (?:assistant|project|experience|methods)|literature review|focus groups/i,
  "lab work": /laboratory|\bpcr\b|pipett\w*|lab (?:assistant|technician|techniques|safety)/i,
  "event support": /event (?:staff|planning|operations|management|setup|coordinat\w*)|game ?day/i,
  "project management": /project management/i, "supervising": /supervis(?:ed|ing) (?:staff|student|team|employees)|shift lead|team lead|leading emergency/i,
  "food service": /food service|barista|restaurant|servsafe|dining|kitchen/i,
  "first aid or CPR": /first aid|\bcpr\b/i, "cash handling": /cash handling|cashier|payments/i,
  "agriculture": /agronom\w*|agricultur\w*|crop\b|farm\w*/i, "fitness": /personal train\w*|kinesiology|fitness/i,
};

const CREDENTIALS = [
  ["an EMT certification", /EMT certification/i, /\bEMT\b/i],
  ["an Indiana pharmacy license", /Indiana Pharmacy (?:Intern|Technician) license/i, /pharmacy (?:intern|tech\w*)|\bcpht\b/i],
  ["a personal training certification", /personal training certification/i, /(?:certified personal train|personal train\w* certif|\bNASM\b|\bACSM\b|\bNSCA\b)/i],
];

const STOP = new Set(("about above after again also among and any are been being both campus candidate could current days "
  + "department description duties each education employee employees employment equal ensure etc experience first flsa from have "
  + "hours including into job more most must need non-exempt not office opportunity other our over part perform per position "
  + "preferred provide purdue required requirements responsibilities responsible semester service should skills staff status "
  + "student students such summary summer support team than that the their them they this through time under university using "
  + "various was week well were what when where which while will with within work working would year years you your able ability "
  + "all available for may new other's strong excellent class classes academic lafayette west indiana").split(" "));

const distinct = (text, regex) => new Set((text.match(regex) || []).map(s => s.toLowerCase()));
const words = text => new Set((text.toLowerCase().match(/[a-z][a-z+#]{2,}/g) || []).filter(w => !STOP.has(w)));
const steps = n => [0, .3, .5, .7][Math.min(n, 3)];

/** How strongly a posting belongs to each kind of work, 0 to 1. */
export function jobKinds(job) {
  return Object.fromEntries(Object.entries(KINDS).map(([name, k]) =>
    [name, distinct(job.title, k.title).size ? 1 : steps(distinct(job.description, k.text).size)]));
}

/** Smallest weekly commitment stated for the school year, or null. */
export function minHours(text) {
  const found = [];
  const regex = /(up to\s+)?(\d+)\s*(?:(?:-|–|—|to|and)\s*(\d+)\s*)?(?:hours|hrs)(?: of work)?\s*(?:\/|per|each|a)\s*week/gi;
  for (const m of text.matchAll(regex)) if (!m[1] && +m[2] < 30) found.push(+m[2]);
  return found.length ? Math.min(...found) : null;
}

/** Things the posting requires that rule the person out, or that they should know. */
export function checkRules(job, profile, now = Date.now()) {
  const text = (job.title + ". " + job.description).replace(/\s+/g, " ");
  const blocked = [], cautions = [];
  let factor = 1;
  const caution = (message, f) => { cautions.push(message); factor *= f; };

  const openToBoth = /undergraduates?(?: students?)?,?(?: and| or)? graduate|graduate students in good/i.test(text);
  const undergradOnly = !openToBoth && /^undergraduate |undergraduate (?:work study )?students only|(?:seeking|seeks|current|current(?:ly)? enrolled as an?|degree-seeking)\b[^.]{0,30} undergraduate|current undergraduate|enrolled as an? (?:degree-seeking )?undergraduate/i.test(text);
  const gradOnly = /tutors must (?:be )?a graduate student/i.test(text);
  if (profile.level === "graduate" && undergradOnly) blocked.push("For undergraduates only");
  if (["first-year", "undergraduate"].includes(profile.level) && gradOnly) blocked.push("For graduate students only");
  if (profile.level === "first-year" && /at least sophomores/i.test(text)) blocked.push("Sophomores and up only");
  if (/outside of purdue/i.test(job.title)) blocked.push("For students outside Purdue");

  if (/must (?:be|have) (?:federal )?work-study|work study students only/i.test(text)) {
    if (profile.workStudy === "no") blocked.push("Requires work-study");
    else if (profile.workStudy !== "yes") caution("Requires work-study", .85);
  }
  for (const [name, inJob, inResume] of CREDENTIALS)
    if (inJob.test(text) && !inResume.test(profile.resume || "")) caution(`Requires ${name}`, .4);
  if (/driver.?s.? license/i.test(text)) caution("Requires a driver's license", 1);

  const hours = minHours(text);
  if (profile.maxHours && hours > profile.maxHours) caution(`Asks for at least ${hours} hours a week`, .7);
  if (profile.evenings === "no" && /\b(?:evenings?|weekends?|overnight|nights)\b/i.test(text))
    caution("Mentions evenings or weekends", .75);
  const years = job.posted ? (now - Date.parse(job.posted)) / (365 * 864e5) : 0;
  if (years > 1) caution(`Posted over ${years > 2 ? "two years" : "a year"} ago, so it may be stale`, years > 2 ? .7 : .9);
  return { blocked, cautions, factor };
}

/**
 * profile: { resume, kinds: [], level, workStudy, evenings, maxHours }
 * Returns [{ job, score, label, reasons, cautions, blocked }], best first, ruled-out jobs last.
 */
export function rankJobs(jobs, profile, now) {
  const resume = profile.resume || "", wanted = profile.kinds || [];
  const mine = new Set(Object.keys(SKILLS).filter(s => SKILLS[s].test(resume)));
  const background = Object.fromEntries(Object.entries(KINDS).map(([name, k]) => [name, steps(distinct(resume, k.resume).size) / .7]));

  // Shared words count for more when few postings use them.
  const jobWords = jobs.map(j => words(j.title + " " + j.description)), seen = new Map(), resumeWords = words(resume);
  for (const set of jobWords) for (const w of set) seen.set(w, (seen.get(w) || 0) + 1);
  const rarity = w => Math.log(1 + jobs.length / seen.get(w));
  const overlap = jobWords.map(set => {
    let shared = 0, total = 0;
    for (const w of set) { total += rarity(w); if (resumeWords.has(w)) shared += rarity(w); }
    return total ? shared / Math.sqrt(total) : 0;
  });
  const topOverlap = Math.max(...overlap, 1);

  return jobs.map((job, i) => {
    const kinds = jobKinds(job), text = job.title + ". " + job.description, reasons = [];
    const liked = wanted.filter(k => kinds[k] >= .5).sort((a, b) => kinds[b] - kinds[a]);
    const interest = Math.max(0, ...wanted.map(k => kinds[k]));
    if (liked.length) reasons.push("You're interested in: " + liked.slice(0, 2).join(", ").toLowerCase().replace("tech and it", "tech and IT"));

    let fit = 0;
    if (resume.trim()) {
      const asks = Object.keys(SKILLS).filter(s => SKILLS[s].test(text)), have = asks.filter(s => mine.has(s));
      const kindTotal = Object.values(kinds).reduce((a, b) => a + b, 0);
      const kindFit = kindTotal ? Object.keys(kinds).reduce((sum, k) => sum + kinds[k] * background[k], 0) / kindTotal : 0;
      fit = .45 * Math.min(1, have.length / Math.max(2, asks.length * .7)) + .35 * kindFit + .2 * overlap[i] / topOverlap;
      if (have.length) reasons.push("On your resume: " + have.slice(0, 5).join(", "));
    }
    const base = wanted.length && resume.trim() ? .5 * interest + .5 * fit : wanted.length ? interest : fit;
    const rules = checkRules(job, profile, now);
    const score = rules.blocked.length ? 0 : base * rules.factor;
    const label = rules.blocked.length ? "Not eligible" : score >= .6 ? "Strong match" : score >= .4 ? "Good match"
      : score >= .2 ? "Possible match" : "Weak match";
    return { job, score, base, label, reasons, cautions: rules.cautions, blocked: rules.blocked };
  }).sort((a, b) => (a.blocked.length > 0) - (b.blocked.length > 0)
    || b.score - a.score || b.base - a.base);
}
