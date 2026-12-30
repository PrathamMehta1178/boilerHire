import { KINDS, rankJobs } from "./match.js";
import { readResume } from "./resume.js";

const $ = id => document.getElementById(id);
const make = (tag, text, cls) => {
  const el = document.createElement(tag);
  if (text) el.textContent = text;   // job text is never treated as HTML
  if (cls) el.className = cls;
  return el;
};
const day = iso => new Date(iso.length === 10 ? iso + "T12:00" : iso)
  .toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
const STORE = "boilerhire-profile";
let jobs = [], category = "All", ranked = null;

function card({ job, label, reasons, cautions, blocked }) {
  const li = make("li"), h2 = make("h2"), link = make("a", job.title);
  link.href = job.url; link.target = "_blank"; link.rel = "noopener";
  h2.append(link);
  const meta = make("div", "", "muted");
  if (job.alert !== "baseline" && Date.now() - Date.parse(job.first_seen) < 3 * 864e5)
    meta.append(make("span", "New", "new"), " · ");
  meta.append([job.posted ? "Posted " + day(job.posted) : "Found " + day(job.first_seen),
    ...job.categories, "Req " + job.req_id].join(" · "));
  const details = make("details");
  details.append(make("summary", "Description"), make("p", job.description, "description"));
  li.append(h2, meta);
  if (/^student \(\d+\)$/i.test(job.title))   // Purdue's placeholder title says nothing about the job
    li.append(make("div", job.description.replace(/^Job Summary\s*/i, "").replace(/\s+/g, " ").slice(0, 160) + "…", "why"));
  if (label) {
    li.append(make("div", label, "fit"));
    for (const line of [...blocked, ...reasons, ...cautions]) li.append(make("div", line, "why"));
  }
  li.append(details);
  return li;
}

function render() {
  const words = $("search").value.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (ranked || jobs.map(job => ({ job }))).filter(({ job }) => (category === "All" || job.categories.includes(category))
    && words.every(w => (job.title + " " + job.description).toLowerCase().includes(w)));
  $("count").textContent = shown.length ? `${shown.length} ${shown.length === 1 ? "job" : "jobs"}, ${ranked ? "best match first" : "newest first"}`
    : "No jobs match. Try a different search or category.";
  $("jobs").replaceChildren(...shown.map(card));
  for (const b of $("filters").children) b.setAttribute("aria-pressed", b.dataset.name === category);
}

const form = $("profile");
const say = (text, error) => {
  $("message").hidden = !text; $("message").textContent = text; $("message").className = error ? "error" : "muted";
};
for (const name of Object.keys(KINDS)) {
  const chip = make("label", "", "chip"), box = make("input");
  box.type = "checkbox"; box.name = "kinds"; box.value = name;
  chip.append(box, name);
  $("kinds").append(chip);
}

function readProfile() {
  const data = new FormData(form);
  return { resume: $("resume").value, kinds: data.getAll("kinds"), level: data.get("level"),
    workStudy: data.get("workStudy"), evenings: data.get("evenings"), maxHours: Number(data.get("maxHours")) || 0 };
}
function store(profile) {   // storage can be blocked; ranking still works without it
  try { profile ? localStorage.setItem(STORE, JSON.stringify(profile)) : localStorage.removeItem(STORE); } catch {}
}
function restore() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(STORE)); } catch {}
  if (!saved) return;
  $("resume").value = saved.resume;
  for (const box of form.querySelectorAll("[name=kinds]")) box.checked = saved.kinds.includes(box.value);
  for (const name of ["level", "workStudy", "evenings", "maxHours"]) form.elements[name].value = saved[name] || "";
  $("remember").checked = true;
  ranked = rankJobs(jobs, saved);
}

$("file").onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  say("Reading your resume…");
  try {
    $("resume").value = await readResume(file);
    say("Resume read. Check the text above, then rank jobs.");
  } catch (err) { say(err.message, true); }
};
form.onsubmit = event => {
  event.preventDefault();
  const profile = readProfile();
  if (!profile.resume.trim() && !profile.kinds.length) return say("Add a resume or pick at least one kind of work.", true);
  store($("remember").checked ? profile : null);
  ranked = rankJobs(jobs, profile);
  category = "All"; $("search").value = "";
  render();
  if (!ranked.some(r => r.score >= .2)) return say("Nothing fits closely. Try adding detail or picking more kinds of work.", true);
  say("");
  $("matcher").open = false;
  $("count").scrollIntoView({ block: "center" });
};
$("remember").onchange = event => { if (!event.target.checked) store(null); };
$("clear").onclick = () => { form.reset(); store(null); ranked = null; say(""); render(); };

fetch("jobs.json", { cache: "no-cache" }).then(r => {
  if (!r.ok) throw new Error(r.status);
  return r.json();
}).then(data => {
  jobs = data.jobs.filter(job => !job.staff);
  $("status").textContent = `West Lafayette. Checked ${new Date(data.checked_at).toLocaleString(undefined,
    { dateStyle: "medium", timeStyle: "short" })}. Purdue last updated its list ${day(data.sitemap_date)}.`;
  const names = [...new Set(jobs.flatMap(job => job.categories))].sort();
  for (const name of ["All", ...names]) {
    const n = name === "All" ? jobs.length : jobs.filter(j => j.categories.includes(name)).length;
    const b = make("button", `${name} (${n})`);
    b.type = "button"; b.dataset.name = name;
    b.onclick = () => { category = name; render(); };
    $("filters").append(b);
  }
  $("search").oninput = render;
  restore();
  render();
}).catch(() => { $("status").textContent = "Couldn't load the job list. Refresh to try again."; });
