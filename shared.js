/* Shared model for Toggl Track plan reminders and the morning review.
   Time is counted in minutes from Monday 14 Dec 00:00. Thursday 17 = day 3, Friday 18 = day 4. */
const DAY = 1440;
const T = (day, h, m = 0) => day * DAY + h * 60 + m;
const DAYS = [["14", "Mon"], ["15", "Tue"], ["16", "Wed"], ["17", "Thu"], ["18", "Fri"], ["19", "Sat"], ["20", "Sun"]];
const LONGDAY = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const PROJ = {
  Acme: { dot: "#a77cf6", tint: "#ece4fd", tx: "#3d1f7a", label: "Acme" },
  Internal: { dot: "#1f7ae0", tint: "#dcebfb", tx: "#0d3f7a", label: "Internal" },
  Research: { dot: "#8a9a1e", tint: "#eef3cc", tx: "#3c4510", label: "Research" },
  Design: { dot: "#ff8a50", tint: "#ffe6d6", tx: "#7a3410", label: "Design" },
  None: { dot: "#b9b1bb", tint: "#f1eef1", tx: "#4a3f4d", label: "No project" },
};
const TAGS = ["Meeting", "Deep work", "Admin", "Client"];
function dShort(min) { min = Math.max(0, Math.round(min)); const h = Math.floor(min / 60), m = min % 60; return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`; }

/* the rest of the week, which never changes */
const WEEK_ENTRIES = [
  ["Design review", "Design", T(0, 9, 30), T(0, 11)], ["Moodboard", "Design", T(0, 14), T(0, 15, 30)],
  ["Interviews", "Research", T(1, 10), T(1, 11, 30)], ["Admin", "Internal", T(1, 13), T(1, 14)],
  ["Client work", "Acme", T(2, 10), T(2, 13)], ["Synthesis", "Research", T(2, 14), T(2, 15, 30)],
].map(([d, p, s, e], i) => ({ id: "w" + i, desc: d, proj: p, s, e }));
const PLANS = [
  ["Design review", "Design", T(0, 9, 30), T(0, 11)], ["Moodboard", "Design", T(0, 14), T(0, 16)],
  ["Interviews", "Research", T(1, 10), T(1, 11, 30)], ["Client work", "Acme", T(2, 10), T(2, 13)],
  ["Client work", "Acme", T(3, 13), T(3, 15)], ["Client work", "Acme", T(3, 15), T(3, 17)],
  ["Proposal", "Internal", T(4, 10), T(4, 12)],
].map(([d, p, s, e], i) => ({ id: "p" + i, desc: d, proj: p, s, e }));

/* Thursday as it really went */
const THU = {
  call: { id: "call", desc: "Client call", proj: "Acme", s: T(3, 13), e: T(3, 14, 10) },
  work: { id: "work", desc: "Client work", proj: "Acme", s: T(3, 13, 50), e: T(3, 14, 30) },
  email: { id: "email", desc: "Email", proj: "Internal", s: T(3, 12), e: T(3, 12, 50) },
  admin: { id: "admin", desc: "Admin", proj: "Internal", s: T(3, 9), e: T(3, 10, 10) },
};
const RUNAWAY = { desc: "Client work", proj: "Acme", s: T(3, 16, 30) };
const IDLE_AT = T(3, 18, 12);

const DEFAULT_SETTINGS = { start: true, startLead: "At start", end: true, endAfter: "30 min", sound: true, recap: true, recapWhen: "End of day", recapAt: "20:00", overlap: "Allow overlaps", desk: true, phone: true, daily: true };

/* ---------- daily check: when Toggl asks about a day that looks off ---------- */
/* Check my day: End of day (6:30 PM), Next morning (9:00 AM) or a custom time.
   A custom time from 5 PM on is the same evening; anything earlier is the next day, about the day before. */
/* opened from the Check my day email: the next-morning check, straight into the review */
const EMAIL_Q = new URLSearchParams(location.search);
let FROM_EMAIL = EMAIL_Q.get("from") === "email";
const EMAIL_CASE = EMAIL_Q.get("case") || "run";
/* opened from the timer-still-running email: the button they pressed has already happened */
let MAIL_ACT = EMAIL_Q.get("from") === "mail" ? EMAIL_Q.get("act") : null;
function checkAt(st) {
  if (!st && FROM_EMAIL) st = { ...((typeof S !== "undefined" && S && S.settings) || loadSettings()), recapWhen: "Next morning" };
  st = st || (typeof S !== "undefined" && S && S.settings) || loadSettings();
  let h = 18, m = 30;
  if (st.recapWhen === "Next morning") { h = 9; m = 0; }
  else if (st.recapWhen === "Custom") { [h, m] = String(st.recapAt || "20:00").split(":").map(Number); }
  const eod = h >= 17;
  return { eod, h, m, label: clock(h * 60 + m) };
}
function checkHint(st) {
  const c = checkAt(st);
  return (c.eod ? `<b>Same day</b>, ${c.label} · asks about that day` : `<b>Next day</b>, ${c.label} · asks about the day before`) + `<span class="ckrule">5 PM or later is the same day. Earlier is the next morning.</span>`;
}
function checkPhrase(st) { const c = checkAt(st); return c.eod ? `at ${c.label}` : `the next day at ${c.label}`; }
function checkMode() { return checkAt().eod ? "eod" : "morning"; }
function CK() {
  const c = checkAt(), eod = c.eod;
  return eod
    ? { eod, at: T(3, c.h, c.m), label: c.label, when: `Thursday ${c.label}, the end-of-day check`, Day: "Today", day: "today", sub: "Your timer is still running past your plan. It takes a minute." }
    : { eod, at: T(4, c.h, c.m), label: c.label, Day: "Yesterday", day: "yesterday", when: `Friday ${c.label}, the timer ran all night`, sub: "Your timer may have run overnight. It takes a minute." };
}
function changeWord(after, before) { return Math.round(after) < Math.round(before) ? `down from ${dur(before)}` : Math.round(after) > Math.round(before) ? `up from ${dur(before)}` : `the same as before`; }

/* "Planned now" for the first minute, then how late it is */
function lateLabel(start) { const m = Math.floor(now() - start); if (m < 1) return "Starts now"; const h = Math.floor(m / 60); return `${h ? `${h}h ${m % 60}m` : `${m} min`} late`; }
function agoLabel(start) { const m = Math.floor(now() - start); if (m < 1) return "Planned now"; const h = Math.floor(m / 60); return `Planned ${h ? `${h}h ${m % 60}m` : `${m} min`} ago`; }

/* ---------- formatting ---------- */
const pad = n => String(n).padStart(2, "0");
function clock(m) { m = Math.round(m); const mm = ((m % DAY) + DAY) % DAY, h = Math.floor(mm / 60), mi = mm % 60; return `${(h + 11) % 12 + 1}:${pad(mi)} ${h < 12 ? "AM" : "PM"}`; }
function clockShort(m) { return clock(m).replace(" AM", "").replace(" PM", ""); }
function dur(min) { min = Math.max(0, Math.round(min)); const h = Math.floor(min / 60), m = min % 60; return h ? `${h}h ${pad(m)}m` : `${m}m`; }
function timerText(min) { const s = Math.max(0, Math.floor(min * 60)); return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`; }
function dayOf(m) { return Math.floor(m / DAY); }
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]); }

/* ---------- state ---------- */
let S = null;
let t0 = Date.now();
const now = () => S.base + S.ff + (Date.now() - t0) / 60000;

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem("tt-settings") || "{}");
    if (!saved.v2 || saved.overlap === "Ask me") delete saved.overlap; // "Ask me" is gone: the setting is Allow or Don't allow, Allow by default
    return Object.assign({}, DEFAULT_SETTINGS, saved);
  } catch (e) { return { ...DEFAULT_SETTINGS }; }
}
function saveSettings() { try { localStorage.setItem("tt-settings", JSON.stringify({ ...S.settings, v2: true })); } catch (e) { } }

const IS_DESK = /desktop/.test(location.pathname);
const SCENARIOS = [
  {
    id: "onboarding", title: "How should we remind you?", sub: "Thu 10:15 AM · after your first plan", when: "Thursday 10:15 AM, right after the first planned task",
    base: T(3, 10, 15),
    noThuPlans: true, intro: true,
    setup: () => ({ entries: [THU.admin], timer: null, view: "calendar", onbPlan: { desc: "Client work", proj: "Acme", s: T(3, 13), e: T(3, 17) } }),
    what: ["Shows up when you create your first planned task, not at sign-up",
      "Watch: Client work gets planned for 1–5 PM, then the question opens",
      "It asks how to remind you about that task",
      "So the reminders have something real to remind you about"],
    try: ["Turn a reminder off, then press Turn on reminders", "Plan something at 10:30 AM, then press +15 min to get the first reminder", "Or press Not now: later scenarios stay quiet"],
    why: ["Shown only after the first planned task, when reminders make sense", "It names the task you just planned", "Your choices carry over to Settings and the other scenarios"],
  },
  {
    id: "plan-starts", title: "Forgot to start the timer", sub: "Thu 1:00 PM · the plan begins", when: "Thursday 1:00 PM, Client work is planned",
    base: T(3, 13),
    setup: s => ({ entries: [THU.admin, THU.email], timer: null, notif: s.start ? "start" : null, locked: true }),
    get what() { return IS_DESK
      ? ["Client work should start now, but no timer is running", "Toggl shows it in the top bar and on the calendar, with a chime", "Nothing pops up over your work"]
      : ["Client work should start now, but no timer is running", "Locked phone: a notification nudges until you choose", "App open: the plan is suggested just above the timer, which stays free for anything else", "Switch between the two above the phone"]; },
    get try() { return IS_DESK
      ? ["Press Start now in the top bar or on the calendar", "Wait a few minutes (+15 min): the label says how late you are", "Stop the timer: this plan won't ask again"]
      : ["Tap Start timer on the notification", "Or tap Snooze and pick how long", "Press +15 min to see it ask again", "Open the app: the plan waits there with a Start button"]; },
    get why() { return IS_DESK
      ? ["One click starts the right timer, with the plan's name and project", "It's visible but doesn't interrupt", "Once you start, it never asks again"]
      : ["One tap starts the right timer, with the plan's name and project", "Snooze shows the clock time it will ask again", "The plan also waits inside the app"]; },
  },
  {
    id: "plan-ends", title: "Forgot to stop the timer", sub: "Thu 5:30 PM · 30 min past the plan", when: "Thursday 5:30 PM, 30 min past the plan",
    base: T(3, 17, 30),
    setup: s => ({ entries: [THU.call, THU.work], timer: { ...RUNAWAY }, notif: s.end ? "end" : null, locked: true }),
    what: ["The plan ended at 5:00 PM, but the timer is still running", "30 minutes later, Toggl asks once if you're still working", "Stop it at the planned end, pick another time, or keep going"],
    try: ["Stop at 5:00 PM to remove the extra 30 minutes", "Or pick Another time and choose when you really stopped", "Still working? Press I'm still working and pick when to ask again", `App not open? <a class="glink" href="email.html#stop">See the email version</a>`],
    why: ["You fix the time now, not tomorrow", "I'm still working is there for real overtime", "The timer turns orange once it goes past the plan"],
  },
  {
    id: "next-morning", title: "Check my day", get sub() { const c = CK(); return `${c.eod ? "Thu" : "Fri"} ${c.label} · ${qList().length} things to fix`; },
    get when() { return CK().when; },
    get base() { return CK().at; },
    setup: s => ({ entries: [THU.call, THU.work], timer: { ...RUNAWAY }, notif: s.recap ? "morning" : null, locked: true }),
    get what() { return CK().eod
      ? ["It's the end of the day, and Thursday doesn't add up", skipOverlapQ() ? "There's a 2-hour gap and a timer still running" : "There's an overlap, a 2-hour gap and a timer still running", ...(skipOverlapQ() ? ["Client call and Client work overlap too, but overlaps are allowed, so Toggl skips that"] : []), "Toggl can't know what really happened, so it asks while the day is fresh"]
      : ["The reminders were ignored, so Thursday shows 18h 20m", "Toggl can't know what really happened", "So it asks the next morning, while you still remember"]; },
    get try() { return [`Press Review and answer the ${qList().length} questions`, "Watch the total change as you answer", "Save, then undo one answer", `In Settings, set Check my day to ${CK().eod ? "Next morning" : "End of day"}, or pick a custom time, and replay this`, `Not in Toggl the next morning? <a class="glink" href="email.html#check">See the email version</a>`]; },
    why: ["It asks once a day, at the time you chose", "Nothing is changed until you answer", "Clues like your last activity help you remember", "Skipped questions leave entries as they are"],
  },
  {
    id: "reminder-settings", title: "Change your reminders", sub: "Any time · in Settings", when: "Any time, from Settings",
    base: T(4, 9, 30),
    setup: () => ({ entries: [THU.call, { ...THU.work }, { id: "gapfill", desc: "Client work", proj: "Acme", s: T(3, 14, 30), e: T(3, 16, 30) }, { id: "late", desc: "Client work", proj: "Acme", s: T(3, 16, 30), e: IDLE_AT }], timer: null, view: "settings" }),
    what: ["Every reminder from onboarding, in one place", "Changes apply to the other scenarios too", "Overlaps are a simple Allow or Don't allow"],
    try: ["Turn off When a planned task ends, then replay scenario 4", "Change when the start reminder comes", "Set Check my day to End of day, Next morning or a custom time"],
    why: ["Same words as onboarding, so it's familiar", "Answer on one device and it clears on the others"],
  },
  {
    id: "overlap", title: "Can timers overlap?", sub: "First sign-in · Allow or Don't allow", when: "First sign-in, then Thursday 2:40 PM",
    base: T(3, 14, 40),
    setup: () => ({ entries: [THU.admin, THU.email, { id: "design", desc: "Design review", proj: "Design", s: T(3, 13), e: T(3, 14) }], timer: { desc: "Client work", proj: "Acme", s: T(3, 14) }, welcome: { pick: null } }),
    what: ["Some people track one thing at a time. Others really do two at once, like a call while a build runs",
      "It changes how timers and entries behave, so Toggl asks once, at first sign-in",
      "It becomes one setting: Allow or Don't allow overlaps. Not sure yet? It starts on Allow, the default",
      "Here: answer the question, then try it on Thursday afternoon"],
    get try() { return IS_DESK
      ? ["Pick an answer on the welcome screen",
         "Click Email on the calendar and press Continue: Client work is still running", "Drag in the Logged column on Thursday from 1:30 to 2:30 PM and save: it overlaps Design review", "Restart and pick the other answer to compare", "Change it any time in Settings → Overlapping time"]
      : ["Pick an answer on the welcome screen",
         "Tap Email on the calendar, then Start timer: Client work is still running", "Drag on Thursday from 1:30 to 2:30 PM, choose Log time and save: it overlaps Design review", "Restart and pick the other answer to compare", "Change it any time in Settings → Overlapping time"]; },
    why: ["Asked once at sign-in, because it changes how timers and entries behave", "One thing at a time = Don't allow: a new timer stops the old one, and overlaps get fixed", "Two things at once = Allow: timers run together, and overlaps save (Toggl still says what they overlap)", "Each choice shows the real times before you pick"],
  },
  {
    id: "overlap-entry", title: "Logged time overlaps", sub: "Thu 4:00 PM · Toggl stops the save", when: "Only when overlaps are set to Don't allow · Thu 4:00 PM",
    base: T(3, 16), noThuPlans: true, entryIntro: true,
    setup: () => ({ entries: [THU.admin, THU.email, { id: "design", desc: "Design review", proj: "Design", s: T(3, 14), e: T(3, 15, 30) }], timer: null, view: "calendar", ovForce: "one" }),
    what: ["Only happens if they chose Don't allow overlaps, at sign-in or in Settings",
      "With Allow (the default), it just saves and says what it overlaps",
      "Here they log a call by hand: 3:00 – 4:00 PM",
      "But Design review ran until 3:30 PM, so 30 min would count twice",
      "Toggl stops the save and asks what they want to do"],
    try: ["Press Log time to save the new entry", "Pick Shorten this entry: it becomes 3:30 – 4:00 PM", "Restart and pick Trim Design review instead", "Or Back to editing, and fix the times yourself"],
    why: ["Caught before it's saved, not found later in a report", "Each choice shows the real times it would give", "Nothing changes until they pick", "Keep both is still there, just this once, for the odd exception"],
  },
];

/* the order scenarios are shown in: first sign-in comes first */
const ORDER = [5, 0, 1, 2, 3, 4, 6];
const scPos = i => ORDER.indexOf(i);
/* sidebar groups, keyed by position in ORDER */
const GROUP_AT = { 0: "Onboarding", 2: "While tracking", 5: "Settings", 6: "If overlaps aren't allowed" };

function startScenario(i, keepView) {
  if (i !== 3) FROM_EMAIL = false;
  const sc = SCENARIOS[i];
  const settings = S ? S.settings : loadSettings();
  const base = { idx: i, base: sc.base, ff: 0, entries: [], timer: null, notif: null, locked: false, onboarding: false, view: "timer", sheet: null, snooze: null, snoozed: null, toast: null, event: null, review: { open: false, step: 0, draft: {}, applied: {}, saved: false }, settings, cal: dayOf(sc.base), ovl: null, also: [], ovlNote: null, welcome: null };
  S = Object.assign(base, sc.setup(settings));
  S.entries = [...WEEK_ENTRIES, ...S.entries].map(e => ({ ...e }));
  S.plans = PLANS.map(p => ({ ...p })).filter(p => !(sc.noThuPlans && dayOf(p.s) === 3));
  S.edit = null; S.ghost = null; S.reviewBase = null;
  // anything that was already due when the scenario opens counts as handled
  S.fired = {};
  S.plans.forEach(p => { if (p.s - leadMin() <= sc.base) S.fired["s" + p.id] = 1; });
  if (S.timer) { const e = planEndFor(S.timer); if (e) S.fired[endKey(S.timer, e)] = 1; }
  S.notifPlan = S.notif === "start" ? (planNow(sc.base) || {}).id : null;
  S.cal = dayOf(sc.base);
  if (!S.notif && (i === 1 && !settings.start || i === 2 && !settings.end || i === 3 && !settings.recap)) S.event = "silent";
  if (i === 3) S.cal = 3;
  t0 = Date.now();
  if (i === 2 && MAIL_ACT) {
    const act = MAIL_ACT; MAIL_ACT = null;
    setTimeout(() => { if (S.idx !== 2) return; const run = k => (APP.actions[k] || CORE[k])();
      S.notif = null; S.locked = false; S.view = "timer";
      if (act === "open") { S.ff += 90; S.fired.recheck = 1; }
      if (act === "stop") run("notif-stop-plan"); else if (act === "keep") run("recheck-keep");
      S.notif = null; fire("mail-" + (act === "stop" || act === "keep" ? act : "open")); APP.render(); }, 0);
  }
  if (i === 3 && FROM_EMAIL) {
    if (EMAIL_CASE === "stopped") { S.timer = null; S.entries.push({ id: "cwdone", desc: "Client work", proj: "Acme", s: T(3, 16, 30), e: T(3, 17) }); }
    setTimeout(() => { if (S.idx !== 3 || !FROM_EMAIL) return; (APP.actions["review-open"] || CORE["review-open"])(); S.notif = null; S.locked = false; fire("from-email"); APP.render(); }, 0);
  }
  if (sc.intro) playIntro();
  if (sc.entryIntro) playEntryIntro();
  if (location.hash.slice(1) !== sc.id) history.replaceState(null, "", "#" + sc.id);
}

/* ---------- onboarding intro: the first plan gets drawn, then the reminder question opens ---------- */
function playIntro() {
  const me = S, p = S.onbPlan, steps = 16, at = (ms, fn) => setTimeout(() => { if (S === me) { fn(); APP.render(); } }, ms);
  S.introOn = true;
  for (let i = 1; i <= steps; i++) at(700 + i * 70, () => { S.ghost = { d: 3, k: "plan", s: p.s, e: p.s + Math.round((p.e - p.s) * i / steps / 15) * 15 || p.s + 15 }; });
  at(700 + steps * 70 + 450, () => { S.ghost = null; S.plans.push({ id: "pFirst", ...p }); toast(`Planned ${p.desc}, ${clock(p.s)} – ${clock(p.e)}`); fire("onb-plan"); });
  at(700 + steps * 70 + 1700, () => { S.introOn = false; S.toast = null; S.onboarding = true; fire("onb-show"); });
}

/* overlap-caught intro: a call gets logged by hand, then the entry form is filled in and waits for Save */
function playEntryIntro() {
  const me = S, s0 = T(3, 15), e0 = T(3, 16), steps = 10, at = (ms, fn) => setTimeout(() => { if (S === me) { fn(); APP.render(); } }, ms);
  for (let i = 1; i <= steps; i++) at(600 + i * 70, () => { S.ghost = { d: 3, k: "entry", s: s0, e: s0 + Math.max(15, Math.round(60 * i / steps / 15) * 15) }; });
  at(600 + steps * 70 + 350, () => { const gEl = document.querySelector(".ent.ghost"), ap = document.getElementById("app"), gr = gEl && ap ? gEl.getBoundingClientRect() : null, ar = ap ? ap.getBoundingClientRect() : null; S.ghost = null; openEditor("entry", null, gr ? { s: s0, e: e0, x: gr.right - ar.left, y: gr.top - ar.top + 40 } : { s: s0, e: e0 }); Object.assign(S.edit, { desc: "Client call", proj: "Acme" }); S.edit.orig = editSig({ ...S.edit, desc: "" }); fire("ovx-ready"); });
}

/* ---------- plan helpers ---------- */
function planNow(m = now()) { return S.plans.find(p => p.s <= m && m < p.e); }
/* a plan counts as started once any timer was started inside its window (even if stopped since) */
function planStarted(p) {
  if (!p) return false;
  if (S.started && S.started[p.id]) return true;
  const inWin = s => s >= p.s - 5 && s < p.e;
  return (S.timer && inWin(S.timer.s)) || S.entries.some(e => inWin(e.s));
}
/* the plan happening now that still needs a nudge */
function planPending(m = now()) { const p = planNow(m); return p && !planStarted(p) ? p : null; }
function leadMin() { return S && S.settings && S.settings.startLead === "5 min before" ? 5 : 0; }
function afterMin() { return { "15 min": 15, "30 min": 30, "1 h": 60 }[S.settings.endAfter] || 30; }
function endKey(t, e) { return "e" + Math.round(t.s) + ":" + e; }
function planTotal(d) { return S.plans.filter(p => dayOf(p.s) === d).reduce((a, p) => a + p.e - p.s, 0); }
/* reminders come from whatever plans exist, including ones you add or move */
function checkPlans() {
  if (S.notif || S.sheet || S.onboarding || S.snoozed || S.edit || S.ovl || S.welcome) return false;
  const n = now();
  if (S.settings.start && !S.timer) {
    const p = S.plans.find(p => !S.fired["s" + p.id] && !planStarted(p) && n >= p.s - leadMin() && n < p.e);
    if (p) { S.fired["s" + p.id] = 1; S.notif = "start"; S.notifPlan = p.id; S.locked = S.locked; fire("plan-start"); return true; }
  }
  if (S.timer && S.recheckAt && n >= S.recheckAt && !S.fired.recheck) { S.fired.recheck = 1; S.notif = "recheck"; fire("recheck"); return true; }
  if (S.settings.end && S.timer) {
    const e = planEndFor(S.timer);
    if (e && n >= e + afterMin() && n - e < 600 && !S.fired[endKey(S.timer, e)]) { S.fired[endKey(S.timer, e)] = 1; S.notif = "end"; fire("plan-end"); return true; }
  }
  return false;
}
function planBar(a, b, nowPct, overPct = 0, label = "", dark = false) {
  const track = dark ? "rgba(255,255,255,.18)" : "#efe6ee", w = overPct ? 100 - overPct : 100;
  const over = overPct ? `<span style="position:absolute;left:100%;top:0;bottom:0;width:${overPct / w * 100}%;border-radius:0 5px 5px 0;background:repeating-linear-gradient(135deg,var(--orange) 0 4px,#f6c39b 4px 8px)"></span>` : "";
  return `<div class="pbar"><div style="position:relative;height:10px;width:${w}%"><span style="position:absolute;inset:0;border-radius:5px;background:${track}"></span><span style="position:absolute;left:0;top:0;bottom:0;width:${Math.min(nowPct, 100)}%;border-radius:5px;background:${dark ? "var(--pink)" : "var(--plum)"}"></span>${over}<span style="position:absolute;left:calc(${nowPct}% - 1px);top:-4px;bottom:-4px;width:3px;border-radius:2px;background:${dark ? "#fff" : "var(--ink)"}"></span></div>
    <p><span>${a}</span>${label ? `<b style="color:${dark ? "var(--orange)" : "var(--orange-tx)"}">${label}</b>` : ""}<span>${b}</span></p></div>`;
}
function runStart(t) { const e = planEndFor(t); let s = e; S.plans.filter(p => p.desc === t.desc && dayOf(p.s) === dayOf(t.s)).sort((a, b) => b.s - a.s).forEach(p => { if (p.e === s || (p.s <= t.s && p.e >= t.s)) s = Math.min(s, p.s); }); return s; }
function notifContent(k) {
  const n = now();
  if (k === "start") {
    const p = S.plans.find(x => x.id === S.notifPlan) || planNow() || { desc: "Your plan", proj: "Acme", s: n, e: n + 60 };
    const soon = p.s > n + 0.5;
    const pct = Math.max(2, Math.min(100, (n - p.s) / (p.e - p.s) * 100));
    return { t: soon ? `${p.desc} starts in ${Math.ceil(p.s - n)} min` : `${p.desc} starts now`, l: `${clock(p.s)} – ${clock(p.e)} · ${p.proj} · no timer running`,
      bar: planBar(soon ? clock(p.s) : "Starts now", `${dShort(p.e - p.s)} block`, soon ? 0 : pct), a: [["Start timer", "notif-start-timer"], ["Snooze", "snooze-open"]], open: "timer" };
  }
  if (k === "recheck") {
    const t = S.timer || { desc: "Your timer", s: n };
    return { t: `Still on ${t.desc}?`, l: `At ${clock(S.recheckFrom || n)} you said you were still working. It has now run ${dShort(n - t.s)}.`,
      a: [["Stop now", "stop-now"], ["Keep going", "recheck-keep"], ["Another time", "stop-choose"]], open: "timer" };
  }
  if (k === "end") {
    const t = S.timer, e = t && planEndFor(t);
    if (!t || !e) return { t: "Still working?", l: "", a: [["Stop timer", "stop-now"], ["I'm still working", "snooze-open"]], open: "timer" };
    const st = runStart(t), over = Math.max(0, n - e), tot = Math.max(1, n - st), op = Math.min(40, Math.max(6, over / tot * 100));
    const nx = nextPlanFor(t);
    return { t: `Still on ${t.desc}?`, l: nx ? `Your block ended at ${clock(e)}. Next on your calendar: ${t.desc}, ${clock(nx.s)} – ${clock(nx.e)}` : `Planned until ${clock(e)} · ${t.proj} · ${dShort(over)} over`, bar: planBar(clock(st), clock(n), 100, op, `+${dShort(over)}`), next: nx,
      a: nx ? [["Keep going", "notif-keep"], [`Stop at ${clock(e)}`, "notif-stop-plan"], ["Stop now", "stop-now"]] : [[`Stop at ${clock(e)}`, "notif-stop-plan"], ["Stop now", "stop-now"], ["I'm still working", "snooze-open"]], open: "timer" };
  }
  const ck = CK();
  return { t: `${ck.Day} has ${qList().length} things to check`, l: ck.sub, a: [["Review", "review-open"], ["Later", "morning-later"]], open: "review", when: ck.label };
}
function notifHTML(k, o = {}) {
  const c = notifContent(k);
  if (o.oneStop && k === "end" && c.a.length > 2) c.a = c.next ? [["Keep going", "notif-keep"], ["Stop", "stop-choose"]] : [["Stop", "stop-choose"], ["I'm still working", "snooze-open"]];
  const head = `<div class="app"><i>${ic("clock", 13, "#fff", 2.4)}</i><span>Toggl Track</span>${S.settings.sound && k !== "morning" ? `<span class="snd" title="Plays a sound">${ic("sound", 14)}</span>` : ""}<em>${c.when || "now"}</em></div><p class="t">${esc(c.t)}</p><p class="l">${c.l}</p>${c.bar || ""}`;
  return `<div class="notif ${o.cls || ""}" data-anim="n-${k}" data-at="${o.at || "drop"}" role="alertdialog" aria-label="${esc(c.t)}" style="border-radius:${o.radius || 20}px">${o.open ? `<button type="button" class="body" data-a="open-app" data-v="${c.open}" aria-label="Open Toggl">${head}</button>` : head}
    <div class="acts ${c.a.length > 2 ? "three" : ""}">${c.a.map(([l, a], i) => `<button type="button" class="btn ${i ? "" : "p"}" data-a="${a}" data-kind="${k}">${l}</button>`).join("")}</div>${k === "end" ? neverLink() : ""}</div>`;
}
function neverLink() { return `<button type="button" class="never" data-a="never-end">Don't remind me again</button>`; }
function planEndFor(t) {
  // each planned block counts on its own: the timer belongs to the block it started in,
  // until they say "keep going" into the next block (then t.through is that block's end)
  if (t.through) return t.through;
  const p = S.plans.find(p => p.desc === t.desc && dayOf(p.s) === dayOf(t.s) && p.s <= t.s + 1 && p.e > t.s);
  return p ? p.e : null;
}
/* the same task planned right after the current block, if any */
function nextPlanFor(t) { const e = t && planEndFor(t); return e ? S.plans.find(p => p.desc === t.desc && Math.abs(p.s - e) < 1 && p.e > e) || null : null; }
function overBy() { if (!S.timer) return 0; const e = planEndFor(S.timer); return e ? Math.max(0, now() - e) : 0; }

/* ---------- review model ---------- */
const QUESTIONS = [
  { n: 1, color: "#c0392b", when: "1:50 – 2:10 PM", title: "Two entries overlap",
    detail: '<b class="tn">Client call</b> ran until 2:10 PM, but <b class="tn">Client work</b> started at 1:50 PM. Those 20 minutes count twice.',
    ask: "What happened?",
    opts: [["call", '<b class="tn">Client call</b> ended at 1:50 PM', 'Shorten <b class="tn">Client call</b> by 20 min'], ["work", '<b class="tn">Client work</b> started at 2:10 PM', 'Shorten <b class="tn">Client work</b> by 20 min'], ["both", "I really did both at once", 'Keep <b class="tn">Client call</b> and <b class="tn">Client work</b> as they are']],
    done: { call: "Client call ended at 1:50 PM", work: "Client work started at 2:10 PM", both: "Kept both entries" } },
  { n: 2, color: "#4b5415", when: "2:30 – 4:30 PM", title: "Nothing tracked",
    detail: 'There\'s a 2 hour gap. Your plan had <b class="tn">Client work</b> here.',
    ask: "What were you doing?",
    opts: [["client", '<b class="tn">Client work</b>', "As planned · Acme"], ["other", "Something else", "Pick a project"], ["none", "Not working", "Leave it empty"]],
    done: { client: "Added Client work, 2:30 – 4:30 PM", other: "Added other work, 2:30 – 4:30 PM", none: "Left empty" } },
];
const Q3 = {
  morning: { n: 3, color: "#8a3a12", when: "4:30 PM – still running", title: "Timer ran overnight",
    detail: '<b class="tn">Client work</b> started at 4:30 PM and is still running. Your plan ended at 5:00 PM.',
    ask: "When did you stop?",
    opts: [["idle", "6:12 PM", "Last activity on this computer"], ["plan", "5:00 PM", "When your plan ended"], ["custom", "Another time", "Pick a time"]],
    done: { idle: "Stopped at 6:12 PM", plan: "Stopped at 5:00 PM", custom: "Stopped at a time you picked" } },
  eod: { n: 3, color: "#8a3a12", when: "4:30 PM – now", title: "Timer still running",
    detail: '<b class="tn">Client work</b> started at 4:30 PM and is still running, 1h 30m past your plan, which ended at 5:00 PM.',
    ask: "Are you still working on it?",
    opts: [["keep", 'Yes, still on <b class="tn">Client work</b>', "Keep the timer running"], ["idle", "I stopped at 6:12 PM", "Last activity on this computer"], ["plan", "I stopped at 5:00 PM", "When your plan ended"], ["custom", "Another time", "Pick a time"]],
    done: { get keep() { return S && S.recheckAt ? `Still working. Toggl checks again at ${clock(S.recheckAt)}` : "Still working, timer keeps running"; }, idle: "Stopped at 6:12 PM", plan: "Stopped at 5:00 PM", custom: "Stopped at a time you picked" } },
};
Object.defineProperty(QUESTIONS, 2, { get() { return Q3[checkMode()]; }, enumerable: true, configurable: true });
/* the questions actually asked: someone who allows overlaps isn't asked about one */
function skipOverlapQ() { return S && S.settings && ovMode() === "both"; }
function qList() { return QUESTIONS.filter(q => !(q.n === 1 && skipOverlapQ()) && !(q.n === 3 && !S.timer && FROM_EMAIL)); }
function qNum(q) { return qList().indexOf(q) + 1; }
function qWord(n) { return ["no", "one", "two", "three"][n] || String(n); }
function reviewApplies() { return S.idx === 3 || S.idx === 4 && false; }
function derive(ans) {
  let entries = S.reviewBase ? S.reviewBase.entries.map(e => ({ ...e })) : S.entries.map(e => ({ ...e }));
  let timer = S.reviewBase ? (S.reviewBase.timer ? { ...S.reviewBase.timer } : null) : (S.timer ? { ...S.timer } : null);
  const call = entries.find(e => e.id === "call"), work = entries.find(e => e.id === "work");
  if (ans[1] === "call" && call) call.e = T(3, 13, 50);
  if (ans[1] === "work" && work) work.s = T(3, 14, 10);
  if (ans[2] === "client") entries.push({ id: "gapfill", desc: "Client work", proj: "Acme", s: T(3, 14, 30), e: T(3, 16, 30) });
  if (ans[2] === "other") entries.push({ id: "gapfill", desc: ans.otherDesc || "Admin", proj: ans.otherProj || "Internal", s: T(3, 14, 30), e: T(3, 16, 30) });
  if (ans[3] && ans[3] !== "keep" && timer) {
    const end = ans[3] === "idle" ? IDLE_AT : ans[3] === "plan" ? T(3, 17) : (ans.customAt ?? T(3, 19));
    entries.push({ id: "late", desc: timer.desc, proj: timer.proj, s: timer.s, e: Math.max(timer.s + 1, Math.min(end, now())) });
    timer = null;
  }
  return { entries, timer };
}
function thursdayTotal(model) {
  const lo = T(3, 0), hi = T(4, 0);
  let sum = 0;
  for (const e of model.entries) if (e.s < hi && e.e > lo) sum += e.e - e.s;
  if (model.timer && model.timer.s < hi) sum += now() - model.timer.s;
  return sum;
}
function answeredCount(a) { return qList().filter(q => a[q.n]).length; }
function applyReview() {
  if (!S.reviewBase) S.reviewBase = { entries: S.entries.map(e => ({ ...e })), timer: S.timer ? { ...S.timer } : null };
  S.review.applied = { ...S.review.applied, ...S.review.draft };
  const m = derive(S.review.applied);
  S.entries = m.entries; S.timer = m.timer;
  S.review.saved = true;
  setRecheck();
}
/* "Yes, still working" isn't the end of it: Toggl checks once more an hour later */
function setRecheck() {
  if (S.review.applied[3] === "keep" && S.timer) { if (!S.recheckAt) { S.recheckFrom = Math.floor(now()); S.recheckAt = S.recheckFrom + 60; delete S.fired.recheck; } }
  else { S.recheckAt = null; if (S.notif === "recheck") S.notif = null; }
}
function undoAnswer(n) {
  const a = { ...S.review.applied }; delete a[n];
  S.review.applied = a; S.review.draft = { ...a };
  const m = derive(a);
  S.entries = m.entries; S.timer = m.timer;
  setRecheck();
}

/* ---------- snooze ---------- */
const SNOOZE_OPTS = { start: [5, 10, 15], end: [15, 30, 60] };
function snoozeLabel(m) { return m >= 60 ? `${m / 60} hour` : `${m} minutes`; }

/* ---------- commentary ---------- */
/* ---------- shared actions ---------- */
/* ---------- overlapping time ----------
   Setting "overlap": "Allow overlaps" (shown as Allow, the default) or "One at a time" (shown as Don't allow).
   Two places it matters: starting a timer while one runs, and saving time that covers other time. */
const OV_OPTS = ["Allow overlaps", "One at a time"];
const OV_LABEL = { "Allow overlaps": "Allow", "One at a time": "Don't allow" };
const OV_HINT = { "Allow overlaps": "Entries can overlap. Toggl still tells you what they overlap.", "One at a time": "A new timer stops the running one, and overlaps get fixed." };
function ovMode() { if (S.ovForce) return S.ovForce; return S.settings.overlap === "One at a time" ? "one" : "both"; }
function tname(x) { return x && x.desc && x.desc !== "(no description)" ? x.desc : "Untitled entry"; }
/* a task name as a small chip in its project's colour, so it reads as "this task" inside any sentence */
function tb(x) { const P = PROJ[x && x.proj] || PROJ.None, un = !(x && x.desc && x.desc !== "(no description)"); return `<span class="tchip${un ? " un" : ""}" style="background:${P.tint};color:${P.tx}"><i style="background:${P.dot}"></i>${esc(tname(x))}</span>`; }
function cutOut(a, b) { return [[a.s, Math.min(a.e, b.s)], [Math.max(a.s, b.e), a.e]].filter(([s, e]) => e - s >= 1); }
/* everything already tracked that covers part of [s, e] */
function overlapsOf(s, e, skipId) {
  const n = now();
  const ents = S.entries.filter(o => o.id !== skipId && o.s < e && o.e > s).map(o => ({ id: o.id, desc: o.desc, proj: o.proj, s: o.s, e: o.e }));
  const tms = [S.timer, ...(S.also || [])].filter(t => t && !t.draft && t.s < e && n > s).map(t => ({ timer: true, ref: t, desc: t.desc, proj: t.proj, s: t.s, e: n }));
  return ents.concat(tms);
}
/* starting a timer while another is running */
function startTimer(t, ev = "timer-start") {
  if (!S.timer || S.timer.draft) { S.timer = t; S.notif = null; fire(ev); return; }
  const m = ovMode();
  if (m === "ask") { S.ovl = { kind: "timer", next: t, ev, remember: true }; S.edit = null; fire("ovl-timer-ask"); return; }
  switchTimer(t, m === "both");
}
function switchTimer(t, keep, note = "") {
  const cur = S.timer;
  if (keep) { (S.also = S.also || []).push(cur); toast(`${tname(t)} started. ${tname(cur)} keeps running${note}`); }
  else { S.entries.push({ id: "e" + Date.now(), desc: cur.desc || "(no description)", proj: cur.proj, tags: cur.tags, bill: cur.bill, s: cur.s, e: now() }); toast(`Stopped ${tname(cur)} at ${clock(now())}, started ${tname(t)}${note}`); }
  S.timer = t; S.notif = null; S.snoozed = null; fire(keep ? "ovl-both-run" : "ovl-switched");
}
function stopAlso(i) {
  const t = (S.also || [])[i]; if (!t) return;
  S.also.splice(i, 1);
  S.entries.push({ id: "e" + Date.now(), desc: t.desc || "(no description)", proj: t.proj, tags: t.tags, bill: t.bill, s: t.s, e: now() });
  toast(`Stopped ${tname(t)} at ${clock(now())}`); fire("timer-stop");
}
/* saving time (new, edited or dragged) that covers other time.
   Returns true if it was handled here (a question is shown), false to save as usual. */
function checkOverlap(data, id, back) {
  const others = overlapsOf(data.s, data.e, id);
  if (!others.length) return false;
  const m = ovMode();
  if (m === "both") { S.ovlNote = `It overlaps ${others.map(tname).join(" and ")}, which your setting allows`; return false; }
  S.ovl = { kind: "entry", id, data: { ...data }, others, back, remember: true };
  S.edit = null; S.ghost = null;
  fire(m === "ask" ? "ovl-ask" : "ovl-one");
  return true;
}
/* a running timer whose start was moved back over logged time (only when overlaps aren't allowed) */
function checkTimerStart(prev) {
  const t = S.timer; if (!t || t.draft || prev == null || t.s === prev || ovMode() === "both") return false;
  const others = overlapsOf(t.s, now()).filter(x => !x.timer);
  if (!others.length) return false;
  S.ovl = { kind: "tstart", id: null, data: { desc: t.desc, proj: t.proj, s: t.s, e: now(), timer: true }, others, back: { prev: { s: prev } }, remember: true };
  S.edit = null; S.sheet = null; fire("ovl-one");
  return true;
}
/* what each choice would do, worked out up front so the buttons can show real times */
function ovPlan(o) {
  let segs = [[o.data.s, o.data.e]];
  for (const x of o.others) segs = segs.flatMap(([a, b]) => cutOut({ s: a, e: b }, x));
  // keep every free piece, in time order (slivers under 5 min are dropped)
  const pieces = segs.filter(([a, b]) => b - a >= 5).sort((a, b) => a[0] - b[0]);
  const trims = o.others.map(x => {
    if (x.timer) {
      if (x.s < o.data.s) return { x, stopAt: o.data.s, label: `stop at ${clock(o.data.s)}` };
      if (o.data.e < now()) return { x, startAt: o.data.e, label: `start at ${clock(o.data.e)}` };
      return { x, no: true };
    }
    const parts = cutOut(x, o.data);
    return { x, parts, label: !parts.length ? "removed" : parts.length === 2 ? `split around it` : `${clock(parts[0][0])} – ${clock(parts[0][1])}` };
  });
  const keep = o.kind === "tstart" ? pieces.filter(([, b]) => b >= o.data.e - 0.5).slice(-1) : pieces;
  return { shorten: keep.length ? keep : null, trims, canTrim: trims.every(t => !t.no) };
}
function applyOverlap(choice) {
  const o = S.ovl; if (!o) return;
  const P = ovPlan(o), d = { ...o.data };
  if (choice === "shorten") { if (!P.shorten) return; d.s = P.shorten[0][0]; d.e = P.shorten[0][1]; }
  if (choice === "trim") {
    if (!P.canTrim) return;
    for (const t of P.trims) {
      if (t.x.timer) {
        const tm = t.x.ref;
        if (t.stopAt != null) {
          S.entries.push({ id: "e" + Date.now() + "t", desc: tm.desc || "(no description)", proj: tm.proj, s: tm.s, e: t.stopAt });
          if (tm === S.timer) S.timer = (S.also || []).shift() || null; else S.also = S.also.filter(a => a !== tm);
        } else tm.s = t.startAt;
        continue;
      }
      const ref = S.entries.find(e => e.id === t.x.id); if (!ref) continue;
      if (!t.parts.length) S.entries = S.entries.filter(e => e !== ref);
      else { ref.s = t.parts[0][0]; ref.e = t.parts[0][1]; if (t.parts[1]) S.entries.push({ ...ref, id: ref.id + "b" + Date.now(), s: t.parts[1][0], e: t.parts[1][1] }); }
    }
  }
  if (o.kind === "tstart") {
    if (S.timer) S.timer.s = d.s;
    S.ovl = null;
    toast(choice === "shorten" ? `Timer now starts at ${clock(d.s)}` : choice === "trim" ? `Timer starts at ${clock(d.s)}. ${P.trims.map(t => tname(t.x)).join(" and ")} made room` : `Kept both`);
    fire(choice === "keep" ? "ovl-keep" : "ovl-fixed"); return;
  }
  // save the entry itself
  const fields = { desc: d.desc, proj: d.proj, tags: d.tags, bill: d.bill, s: d.s, e: d.e };
  const ex = o.id && S.entries.find(e => e.id === o.id);
  if (ex) Object.assign(ex, fields); else S.entries.push({ id: "e" + Date.now(), ...fields });
  // cutting around other time can leave more than one piece: each becomes its own entry
  if (choice === "shorten") P.shorten.slice(1).forEach(([a, b], i) => S.entries.push({ id: "e" + Date.now() + "c" + i, ...fields, s: a, e: b }));
  let note = "";
  if (o.remember && ovMode() === "ask") { S.settings.overlap = choice === "keep" ? "Allow overlaps" : "One at a time"; saveSettings(); note = ` · Saved as your setting: ${S.settings.overlap}`; }
  const name = tname(d);
  S.ovl = null;
  toast((choice === "shorten" ? (P.shorten.length > 1 ? `${name} cut into ${P.shorten.length} parts: ${P.shorten.map(([a, b]) => `${clock(a)} – ${clock(b)}`).join(", ")}` : `${name} now ${clock(d.s)} – ${clock(d.e)}`) : choice === "trim" ? `Saved ${name}. ${P.trims.map(t => tname(t.x)).join(" and ")} made room` : `Kept both`) + note);
  fire(choice === "keep" ? (note ? "ovl-keep-saved" : "ovl-keep") : note ? "ovl-fixed-saved" : "ovl-fixed");
}
/* the question itself (desktop wraps it in a dialog, mobile in a sheet).
   Kept calm: names appear plain in titles, in bold only inside the grey detail lines, and the timeline shows which is which. */
function overlapBody(device) {
  const o = S.ovl, m = ovMode(), nm = x => tb(x);
  const remember = m === "ask" ? `<label class="ovrem"><input type="checkbox" data-c="ovl-remember" ${o.remember ? "checked" : ""}> Remember my choice <small>Change it any time in Settings</small></label>` : "";
  const opt = (a, v, icon, title, sub) => `<button type="button" class="ovo" data-a="${a}" ${v ? `data-v="${v}"` : ""}><span class="oi">${ic(icon, 16)}</span><span><b>${title}</b><small>${sub}</small></span></button>`;
  if (o.kind === "timer") {
    const cur = S.timer, nx = o.next;
    return `<h2 id="ovt">${esc(tname(cur))} is still running</h2>
      <p class="sub">Started at ${clock(cur.s)}, running for <span data-since="${cur.s}">${timerText(now() - cur.s)}</span>.</p>
      <div class="ovopts">${opt("ovl-switch", "", "check", "Stop it and switch", `${nm(cur)} stops at ${clock(now())}, then ${nm(nx)} starts`)}
      ${opt("ovl-both", "", "layers", "Keep both running", `${nm(cur)} and ${nm(nx)} both count until you stop each one`)}</div>
      ${remember}<div class="ovf"><button type="button" class="btn" data-a="ovl-back">Cancel</button></div>`;
  }
  const P = ovPlan(o), d = o.data, all = [d, ...o.others];
  const lo = Math.min(...all.map(x => x.s)), hi = Math.max(...all.map(x => x.e)), pc = v => (v - lo) / Math.max(1, hi - lo) * 100;
  const zoneOf = y => [Math.max(d.s, y.s), Math.min(d.e, y.e)];
  const zones = o.others.map(zoneOf).filter(([a, b]) => b > a);
  const zone = ([a, b]) => `<i class="ovz2" style="left:${pc(a).toFixed(2)}%;width:${(pc(b) - pc(a)).toFixed(2)}%"></i>`;
  const bar = (x, mine) => { const Pj = PROJ[x.proj] || PROJ.None;
    return `<div class="ovr${mine ? " mine" : ""}"><p><i class="ovd" style="background:${mine ? "var(--plum)" : Pj.dot}"></i><b>${esc(tname(x))}</b>${mine ? `<span class="ovnew">${o.kind === "tstart" ? "Running" : o.id ? "Edited" : "New"}</span>` : x.timer ? `<span class="ovrun">Running</span>` : ""}<span>${clock(x.s)} – ${x.timer ? "now" : clock(x.e)}</span></p>
      <div class="ovt2"><span class="ovb" style="left:${pc(x.s).toFixed(2)}%;width:${(pc(x.e) - pc(x.s)).toFixed(2)}%;background:${mine ? "var(--plum)" : Pj.dot}"></span>${(mine ? zones : [zoneOf(x)].filter(([a, b]) => b > a)).map(zone).join("")}</div></div>`; };
  const tickStep = hi - lo > 360 ? 120 : 60, ticks = [];
  for (let t = Math.ceil(lo / tickStep) * tickStep; t <= hi; t += tickStep) ticks.push(t);
  const axis = `<div class="ovax">${ticks.map(t => `<span style="left:${pc(t).toFixed(2)}%">${clock(t).replace(":00", "")}</span>`).join("")}</div>`;
  const cap = zones.map(([a, b]) => `${clock(a)} – ${clock(b)}`).join(", ");
  const ov = o.others.reduce((a, y) => a + Math.max(0, Math.min(d.e, y.e) - Math.max(d.s, y.s)), 0);
  const one = o.others.length === 1 ? o.others[0] : null;
  const lead = m === "one" ? `You set overlaps to Don't allow, so ${o.kind === "tstart" ? "the timer can't start this early" : "this can't be saved as it is"}: ${dShort(ov)} would count twice. Choose what gives way.` : `${dShort(ov)} is counted twice. Were you really doing both?`;
  const what = t => t.x.timer ? `${nm(t.x)} ${t.stopAt != null ? `stops at ${clock(t.stopAt)}` : `starts at ${clock(t.startAt)}`}` : t.label === "removed" ? `${nm(t.x)} is removed` : t.label === "split around it" ? `${nm(t.x)} is split around it` : `${nm(t.x)} becomes ${t.label}`;
  const opts = [
    P.shorten && o.kind === "tstart" ? opt("ovl-pick", "shorten", "clock", `Start the timer after ${one ? esc(tname(one)) : "them"}`, `It starts at ${clock(P.shorten[0][0])}`) :
    P.shorten ? opt("ovl-pick", "shorten", "clock", P.shorten.length > 1 ? "Cut out the overlaps" : "Shorten this entry", P.shorten.length > 1 ? `It becomes ${P.shorten.length} entries: ${P.shorten.map(([a, b]) => `${clock(a)} – ${clock(b)}`).join(", ")}` : `It becomes ${clock(P.shorten[0][0])} – ${clock(P.shorten[0][1])}`) : "",
    P.canTrim ? opt("ovl-pick", "trim", "edit", one ? `Trim ${tb(one)}` : "Trim the others", one ? (w => w.charAt(0).toUpperCase() + w.slice(1))(what(P.trims[0]).replace(nm(one) + " ", "")) : P.trims.map(what).join(" · ")) : "",
    opt("ovl-pick", "keep", "layers", m === "one" ? "Keep both, just this once" : "Keep both", m === "one" ? "Both count this time. Your setting stays the same" : "I really did both. Both count"),
  ].join("");
  return `<h2 id="ovt">${o.kind === "tstart" ? "The timer would overlap " + (one ? esc(tname(one)) : `${o.others.length} entries`) : one ? `This overlaps ${esc(tname(one))}` : `This overlaps ${o.others.length} entries`}</h2><p class="sub">${lead}</p>
    <div class="ovtl">${bar(d, true)}${o.others.map(x => bar(x, false)).join("")}${axis}<p class="ovcap"><i></i>Counted twice: ${cap}</p></div>
    <div class="ovopts">${opts}</div>
    ${remember}<div class="ovf"><button type="button" class="btn" data-a="ovl-back">${o.back && o.back.prev ? "Put it back" : "Back to editing"}</button>${m === "one" ? `<button type="button" class="lnk2" data-a="ovl-allow">I often overlap: allow overlaps</button>` : ""}</div>`;
}
/* first sign-in: one question about how they work */
const WEL_OPTS = [
  ["one", "One at a time", "One thing at a time", "Starting a timer stops the one that's running. If entries overlap, Toggl asks you to fix them."],
  ["both", "Allow overlaps", "Sometimes two things at once", "Timers can run together, like a call while a build runs. Overlapping entries are saved as they are."],
  // onboarding only: not sure yet starts them on the default (Allow); Settings has just Allow / Don't allow
  ["ask", "Allow overlaps", "Not sure yet", "Overlaps are allowed for now. Change it any time in Settings."],
];
function welcomeBody() {
  const pick = S.welcome && S.welcome.pick;
  const vis = k => k === "ask" ? `<span class="wv ask">?</span>` : `<span class="wv ${k}"><i></i><i></i></span>`;
  return `<p class="welk">Welcome to Toggl Track</p><h2 id="welt">How do you usually work?</h2>
    <p class="sub">This decides what happens when two things overlap. You can change it any time in Settings.</p>
    <div class="welopts" role="radiogroup" aria-labelledby="welt">${WEL_OPTS.map(([k, , t, d]) => `<button type="button" class="welo" role="radio" aria-checked="${pick === k}" data-a="wel-pick" data-v="${k}">${vis(k)}<span><b>${t}</b><small>${d}</small></span><span class="rd"></span></button>`).join("")}</div>
    <button type="button" class="btn p welgo" data-a="wel-go" ${pick ? "" : "disabled"}>${pick ? "Continue" : "Pick one to continue"}</button>`;
}
/* when this scenario's own reminder is switched off, say so inside the app, not only in the guide */
function silentKey() { return { 1: "start", 2: "end", 3: "recap" }[S.idx]; }
function silentNote(cls = "") {
  const k = silentKey(); if (!k || S.settings[k] || S.notif) return "";
  const n = { start: "When a planned task starts", end: "When a planned task ends", recap: "Check my day" }[k];
  return `<div class="silentn ${cls}" role="status">${ic("sound", 16)}<span><b>${n}</b> is off in Settings, so Toggl stays quiet here.</span><button type="button" class="btn p" data-a="silent-on">Turn on</button></div>`;
}
/* keep scrolled panels where they were when the screen redraws */
const SCROLL_SEL = ".panel,.set,.side,.bs,.body,.picker,.obm,.anchor";
function scrollKeys(root) { const seen = {}; return [...root.querySelectorAll(SCROLL_SEL)].map(el => { const k = el.className.split(" ")[0] + "|" + (el.dataset.anim || ""); seen[k] = (seen[k] || 0) + 1; return [k + "|" + seen[k], el]; }); }
function snapScroll(root) { const m = {}; scrollKeys(root).forEach(([k, el]) => { if (el.scrollTop) m[k] = el.scrollTop; }); return m; }
function restoreScroll(root, m) { scrollKeys(root).forEach(([k, el]) => { if (m[k] != null) el.scrollTop = m[k]; }); }
function fire(ev) { S.event = ev; S.evn = (S.evn || 0) + 1; }
function toast(msg) { S.toast = msg; S.toastN = (S.toastN || 0) + 1; clearTimeout(toast.t); toast.t = setTimeout(() => { S.toast = null; APP.render(); }, 2600); }
const CORE = {
  scenario: d => startScenario(+d.i),
  /* guide switch (mobile): the same moment as a lock-screen notification, or as the app shows it when it's open */
  see: d => { S.sheet = null; S.edit = null; if (d.v === "phone") { S.locked = true; } else { S.locked = false; S.view = "timer"; } fire(d.v === "phone" ? "see-phone" : "see-app"); },
  "silent-on": () => { const k = { 1: "start", 2: "end", 3: "recap" }[S.idx]; if (!k) return; S.settings[k] = true; saveSettings(); const v = S.view; startScenario(S.idx, true); S.view = v; toast("Turned back on. Replaying the scenario"); },
  ff: d => { S.ff += +d.m; checkSnooze() || checkPlans(); },
  "notif-start-timer": d => { const p = S.plans.find(x => x.id === (d.id || S.notifPlan)) || planNow(); if (!p || (S.timer && S.timer.desc === p.desc && planStarted(p))) return; (S.started = S.started || {})[p.id] = true; S.snoozed = null; S.edit = null; S.locked = false; startTimer({ desc: p.desc, proj: p.proj, s: Math.floor(now()) }, "start-timer"); },
  "recheck-keep": () => { S.recheckFrom = Math.floor(now()); S.recheckAt = S.recheckFrom + 60; delete S.fired.recheck; S.notif = null; toast(`OK. Toggl will check again at ${clock(S.recheckAt)}`); fire("recheck-keep"); },
  "notif-keep": () => { const t = S.timer, nx = nextPlanFor(t); if (!nx) return; t.through = nx.e; (S.started = S.started || {})[nx.id] = true; S.notif = null; S.snoozed = null; S.sheet = null; toast(`Keep going: ${t.desc} now runs into your ${clock(nx.s)} – ${clock(nx.e)} block`); fire("keep-going"); },
  "notif-stop-plan": () => { const end = planEndFor(S.timer) ?? now(); S.entries.push({ id: "e" + Date.now(), desc: S.timer.desc || "(no description)", proj: S.timer.proj, s: S.timer.s, e: end }); S.timer = null; S.notif = null; S.snoozed = null; S.sheet = null; fire("stop-plan"); },
  "never-end": () => { S.settings.end = false; saveSettings(); S.notif = null; S.snoozed = null; S.sheet = null; fire("never-end"); toast("End-of-plan check-ins are off. Turn them on again in Settings."); },
  "stop-custom": d => { S.stopCustom = d.v; S.stopPick = "custom"; },
  "stop-at": () => { const c = stopCustomInfo(); if (!c.ok || !S.timer) return; S.entries.push({ id: "e" + Date.now(), desc: S.timer.desc || "(no description)", proj: S.timer.proj, s: S.timer.s, e: c.at }); S.timer = null; S.notif = null; S.snoozed = null; S.sheet = null; fire("stop-custom"); },
  "stop-now": () => { if (!S.timer) return; S.entries.push({ id: "e" + Date.now(), desc: S.timer.desc || "(no description)", proj: S.timer.proj, s: S.timer.s, e: now() }); const wasOver = overBy() > 0; S.timer = null; S.notif = null; S.snoozed = null; S.sheet = null; fire(wasOver ? "stop-now" : "timer-stop"); },
  "snooze-open": d => { const kind = d.kind || S.notif || "end"; S.snooze = { kind, pick: (SNOOZE_OPTS[kind] || []).includes(30) ? 30 : null, custom: "" }; S.sheet = "snooze"; fire("snooze-open"); },
  "snooze-pick": d => { S.snooze.pick = d.v; if (d.v === "custom" && !S.snooze.custom) S.snooze.custom = hhmm(Math.ceil((now() + 60) / 5) * 5); },
  "snooze-close": () => { S.sheet = null; S.snooze = null; },
  "snooze-confirm": () => {
    const z = S.snooze; let until;
    if (z.pick === "custom") { const [h, m] = (z.custom || "18:00").split(":").map(Number); until = dayOf(now()) * DAY + h * 60 + m; if (until <= now()) until += DAY; }
    else until = now() + Number(z.pick);
    S.snoozed = { kind: z.kind, until }; S.notif = null; S.sheet = null; S.snooze = null;
    toast(`We'll ask again at ${clock(until)}`); fire("snoozed");
  },
  "morning-later": () => { S.notif = null; fire("later"); },
  answer: d => { S.review.draft = { ...S.review.draft, [d.q]: d.v }; if (+d.q === 3 && d.v === "custom" && S.review.draft.customAt == null) S.review.draft.customAt = Math.max(RUNAWAY.s + 5, Math.min(T(3, 18), r5(Math.floor(now()) - 5))); fire("answer"); },
  "review-save": () => { applyReview(); fire("saved"); },
  undo: d => { undoAnswer(+d.q); fire("undo"); },
  "recap-at": d => { if (!d.v) return; S.settings.recapAt = d.v; S.settings.recapWhen = "Custom"; saveSettings(); fire("setting"); },
  set: d => { const v = d.v === "true" ? true : d.v === "false" ? false : d.v; S.settings[d.k] = v; saveSettings(); fire("setting"); },
  toggle: d => { S.settings[d.k] = !S.settings[d.k]; saveSettings(); fire("setting"); },
  "onb-on": () => { S.onboarding = false; fire("onb-on"); saveSettings(); toast("Reminders are on"); },
  "onb-off": () => { S.onboarding = false; Object.assign(S.settings, { start: false, end: false, recap: false }); saveSettings(); fire("onb-off"); },
  "onb-toggle": d => { S.settings[d.k] = !S.settings[d.k]; },
  "custom-at": d => { if (!d.v) return; const [h, m] = d.v.split(":").map(Number); let at = T(3, h, m) + (h < 12 ? DAY : 0); if (at > now()) { at = Math.floor(now()); toast(`Can't stop in the future, so it's set to ${clock(at)}`); } if (at <= RUNAWAY.s) { at = RUNAWAY.s + 5; toast(`The timer started at ${clock(RUNAWAY.s)}, so it's set to ${clock(at)}`); } S.review.draft = { ...S.review.draft, 3: "custom", customAt: at }; fire("answer"); },
  "other-proj": d => { S.review.draft = { ...S.review.draft, 2: "other", otherProj: d.v, otherDesc: { Internal: "Admin", Research: "Research", Design: "Design work", Acme: "Client work" }[d.v] }; fire("answer"); },
  "snooze-custom": d => { S.snooze.custom = d.v; S.snooze.pick = "custom"; },
  "review-open": () => { S.review.open = true; S.notif = null; S.locked = false; fire("review-open"); },
  "review-close": () => { S.review.open = false; },
  nope: () => toast("Coming soon"),
  tp: (d, el) => { const v = readPicker(el, d.ap); const box = el.closest(".tpk"); if (d.ap) box.dataset.ap = d.ap; if (!v) return; const t = box.dataset.target; (APP.actions[t] || CORE[t])({ v }); },
  /* ---------- adding and editing time ---------- */
  "ed-new": d => { openEditor(d.k || "entry", null, d); },
  edit: d => { openEditor(d.k, d.id, d); },
  "ed-type": d => { syncEdit(); S.edit.k = d.v; if (S.ghost) S.ghost.k = d.v; },
  "ed-pick": d => { syncEdit(); S.edit.pick = S.edit.pick === d.v ? null : d.v; },
  "ed-proj": d => { syncEdit(); S.edit.proj = d.v; S.edit.pick = null; },
  "ed-pick-close": () => { syncEdit(); S.edit.pick = null; },
  "ed-tag": d => { syncEdit(); const t = S.edit.tags; const i = t.indexOf(d.v); if (i < 0) t.push(d.v); else t.splice(i, 1); },
  "ed-bill": () => { syncEdit(); S.edit.bill = !S.edit.bill; },
  "ed-close": () => { S.edit = null; S.ghost = null; },
  "ed-save": () => { if (!editDirty(true)) return; saveEditor(); },
  "ed-delete": () => {
    const x = S.edit;
    if (x.k === "timer") { S.timer = null; S.notif = null; }
    else { const list = x.k === "plan" ? S.plans : S.entries; const i = list.findIndex(e => e.id === x.id); if (i >= 0) list.splice(i, 1); }
    S.edit = null; toast(x.k === "plan" ? "Plan deleted" : x.k === "timer" ? "Timer discarded" : "Time entry deleted"); fire("deleted");
  },
  "ed-continue": () => { syncEdit(); const x = S.edit; S.edit = null; startTimer({ desc: x.desc || "(no description)", proj: x.proj, s: Math.floor(now()) }); },
  "ovl-switch": () => { const o = S.ovl; if (!o) return; const note = o.remember && ovMode() === "ask" ? (S.settings.overlap = "One at a time", saveSettings(), " · Saved as your setting: One at a time") : ""; S.ovl = null; switchTimer(o.next, false, note); },
  "ovl-both": () => { const o = S.ovl; if (!o) return; const note = o.remember && ovMode() === "ask" ? (S.settings.overlap = "Allow overlaps", saveSettings(), " · Saved as your setting: Allow overlaps") : ""; S.ovl = null; switchTimer(o.next, true, note); },
  "ovl-pick": d => applyOverlap(d.v),
  "wel-pick": d => { S.welcome.pick = d.v; },
  "wel-go": () => { const w = WEL_OPTS.find(o => o[0] === S.welcome.pick); if (!w) return; S.settings.overlap = w[1]; saveSettings(); S.welcome = null;
    toast(w[0] === "ask" ? "No problem. Overlaps are allowed for now. Change it any time in Settings" : `Saved: ${w[2]}. Change it any time in Settings`); fire("wel-" + w[0]); },
  "ovl-remember": (d, el) => { if (S.ovl) S.ovl.remember = el.checked; },
  "ovl-allow": () => { S.ovForce = null; S.settings.overlap = "Allow overlaps"; saveSettings(); applyOverlap("keep"); toast("Kept both · Overlaps are now allowed. Change it in Settings"); },
  "ovl-back": () => { const o = S.ovl; if (!o) return; S.ovl = null;
    if (o.kind === "tstart") { if (S.timer) S.timer.s = o.back.prev.s; toast("Start time put back"); return; }
    if (o.kind === "entry" && o.back && o.back.prev) { const ex = S.entries.find(e => e.id === o.id); if (ex) { ex.s = o.back.prev.s; ex.e = o.back.prev.e; } toast("Put back where it was"); }
    else if (o.kind === "entry" && o.back && o.back.edit) { S.edit = o.back.edit; S.ghost = o.back.ghost || null; }
    else if (o.kind === "entry" && o.back && o.back.ed2) S.ed2 = o.back.ed2; },
  "also-stop": d => stopAlso(+d.i),
  "ed-log": () => { syncEdit(); const x = S.edit; const [s, e] = editTimes(x);
    const data = { desc: x.desc || "(no description)", proj: x.proj, tags: x.tags, bill: x.bill, s, e };
    if (checkOverlap(data, null, { edit: { ...x } })) return;
    S.entries.push({ id: "e" + Date.now(), ...data }); S.edit = null;
    toast(`Logged ${data.desc}, ${clock(s)} – ${clock(e)}${S.ovlNote ? `. ${S.ovlNote}` : ""}`); S.ovlNote = null; fire("entry-added"); },
  "ed-start-plan": () => { const x = S.edit; CORE["notif-start-timer"]({ id: x.id }); },
  "ed-stop": () => { S.edit = null; CORE["stop-now"](); },
};
const hm = m => `${pad(Math.floor((((m % DAY) + DAY) % DAY) / 60))}:${pad(Math.round(m) % 60)}`;
const snap = (m, q = 15) => Math.round(m / q) * q;
function openEditor(k, id, d = {}) {
  let item;
  if (k === "timer") item = S.timer;
  else if (id) item = (k === "plan" ? S.plans : S.entries).find(e => e.id === id);
  if (id && !item) return;
  const n = now();
  const s = item ? item.s : d.s != null ? +d.s : k === "plan" ? Math.ceil(n / 60) * 60 : snap(n - 60);
  const e = item ? (item.e ?? n) : d.e != null ? +d.e : k === "plan" ? s + 60 : snap(n);
  S.edit = { k, id: id || null, isNew: !item, desc: item ? item.desc : "", proj: item ? item.proj : "None", tags: item && item.tags ? [...item.tags] : [], bill: !!(item && item.bill), pick: null, d: dayOf(s), st: hm(s), et: hm(e), x: d.x, y: d.y };
  S.edit.orig = editSig(S.edit);
  S.ghost = null; S.notif = S.notif === "morning" ? S.notif : S.notif;
}
function parseTime(v, fallback) {
  const m = String(v).trim().toLowerCase().match(/^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a|p)?$/);
  if (!m) return fallback;
  let h = +m[1], mi = +(m[2] || 0); const ap = m[3];
  if (mi > 59 || h > 23) return fallback;
  if (ap) { if (h > 12 || h === 0) return fallback; if (ap[0] === "p" && h < 12) h += 12; if (ap[0] === "a" && h === 12) h = 0; }
  return `${pad(h)}:${pad(mi)}`;
}
const hmLabel = t => { const [h, m] = t.split(":").map(Number); return clock(h * 60 + m); };
function editSig(x, live) {
  const v = id => live && document.getElementById(id);
  const desc = v("ed-desc") ? v("ed-desc").value.trim() : x.desc;
  const d = v("ed-day") ? v("ed-day").value : x.d;
  const st = v("ed-st") ? parseTime(v("ed-st").value, x.st) : x.st, et = v("ed-et") ? parseTime(v("ed-et").value, x.et) : x.et;
  return JSON.stringify([desc === "(no description)" ? "" : desc, +d, st, et, x.proj, (x.tags || []).join(","), !!x.bill]);
}
function editDirty(live) { const x = S.edit; return !!x && (x.isNew || x.k === "timer" || editSig(x, live) !== x.orig); }
function syncDirty() {
  const b = document.querySelector('[data-a="ed-save"]'); if (!b || !S.edit || S.edit.isNew) return;
  const on = editDirty(true); b.disabled = !on; b.title = on ? "Save your changes" : "Change something to save";
}
function syncEdit() {
  const x = S.edit; if (!x) return;
  const v = id => document.getElementById(id);
  if (v("ed-desc")) x.desc = v("ed-desc").value.trim();
  if (v("ed-day")) x.d = +v("ed-day").value;
  if (v("ed-st")) x.st = parseTime(v("ed-st").value, x.st);
  if (v("ed-et")) x.et = parseTime(v("ed-et").value, x.et);
}
function editTimes(x) {
  const toM = t => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
  const s = x.d * DAY + toM(x.st); let e = x.d * DAY + toM(x.et); if (e <= s) e += DAY;
  return [s, e];
}
function onbP() { return S.onbPlan || { desc: "Client work", s: T(3, 13), e: T(3, 15) }; }
// how to name the first plan in the reminder setup, even if it has no name
function firstPlan() { const p = onbP(), P = PROJ[p.proj] || PROJ.Acme;
  return `<div class="fplan"><p class="fk">${ic("check", 12, "currentColor", 2.8)}You just planned your first task</p><div class="fb" style="background:${P.tint};box-shadow:inset 3px 0 0 ${P.dot}"><b>${onbName("chip")}</b><span>${p.proj && PROJ[p.proj] ? PROJ[p.proj].label + " · " : ""}Today, ${clock(p.s)} – ${clock(p.e)}</span></div></div>`; }
function onbName(where) { const d = onbP().desc, none = !d || d === "(no description)" || d === "Planned time"; if (!none) return esc(d); return where === "chip" ? "a task" : where === "start" ? "Your planned task" : "your planned task"; }
function saveEditor() {
  syncEdit();
  const x = S.edit; let [s, e] = editTimes(x);
  if (x.k === "timer") {
    if (!S.timer) { S.edit = null; return; }
    const td = dayOf(S.timer.s); s = s - x.d * DAY + td * DAY; if (s > now()) s -= DAY;
    const prevS = S.timer.s;
    Object.assign(S.timer, { desc: x.desc || "(no description)", proj: x.proj, tags: x.tags, bill: x.bill, s });
    S.edit = null; if (checkTimerStart(prevS)) return; toast("Timer updated"); fire("timer-edit"); return;
  }
  const list = x.k === "plan" ? S.plans : S.entries;
  const data = { desc: x.desc || "(no description)", proj: x.proj, tags: x.tags, bill: x.bill, s, e };
  if (x.k === "entry" && checkOverlap(data, x.id, { edit: { ...x }, ghost: S.ghost })) return;
  let id = x.id;
  if (id) Object.assign(list.find(i => i.id === id), data);
  else { id = (x.k === "plan" ? "p" : "e") + Date.now(); list.push({ id, ...data }); }
  if (x.k === "plan" && s - leadMin() > now()) delete S.fired["s" + id];
  S.edit = null; S.ghost = null;
  // the first plan someone makes is the moment to offer reminders
  if (x.isNew && x.k === "plan" && S.onbPending) { S.onbPending = false; S.onbPlan = { desc: data.desc, s, e }; S.onboarding = true; fire("onb-show"); return; }
  toast((x.isNew ? (x.k === "plan" ? `Planned ${data.desc}, ${clock(s)} – ${clock(e)}` : `Added ${dur(e - s)}`) : `${x.k === "plan" ? "Plan" : "Entry"} updated · ${data.desc}, ${clock(s)} – ${clock(e)}`) + (S.ovlNote ? `. ${S.ovlNote}` : "")); if (S.ovlNote) { S.ovlNote = null; fire("ovl-allowed"); return; }
  fire(x.k === "plan" ? (x.isNew ? "plan-added" : "plan-saved") : (x.isNew ? "entry-added" : "entry-saved"));
}
function editorForm(device) {
  const x = S.edit, isPlan = x.k === "plan", isTimer = x.k === "timer";
  const [s, e] = editTimes(x);
  const descs = [...new Set([...S.entries, ...S.plans].map(i => i.desc))].filter(d => d && d !== "(no description)").sort();
  const P = PROJ[x.proj] || PROJ.None;
  const title = x.isNew ? (isPlan ? "Plan time" : "Log time") : isTimer ? "Running timer" : isPlan ? "Planned time" : "Time entry";
  const tip = isPlan ? "Planned time is what you intend to do. It isn't counted as tracked." : "Logged time counts as tracked time.";
  const typeSwitch = x.isNew && device === "mobile" ? `<div class="seg wide kseg ${isPlan ? "is-plan" : "is-log"}" role="group" aria-label="What to add"><button type="button" aria-pressed="${!isPlan}" data-a="ed-type" data-v="entry">${ic("clock", 14)} Log time</button><button type="button" aria-pressed="${isPlan}" data-a="ed-type" data-v="plan">${ic("cal", 14)} Plan time</button></div>` : "";
  const projChip = x.proj === "None"
    ? `<button type="button" class="chip2 dash" data-a="ed-pick" data-v="proj" aria-expanded="${x.pick === "proj"}">${ic("plus", 15)} Project or task</button>`
    : `<button type="button" class="chip2" data-a="ed-pick" data-v="proj" aria-expanded="${x.pick === "proj"}" style="color:${P.tx};background:${P.tint}"><span class="dot" style="background:${P.dot}"></span>${P.label}</button>`;
  const tagChip = `<button type="button" class="chip2 ${x.tags.length ? "" : "dash"}" data-a="ed-pick" data-v="tags" aria-expanded="${x.pick === "tags"}">${ic("tag", 15)} ${x.tags.length ? esc(x.tags.join(", ")) : "Tags"}</button>`;
  const billChip = `<button type="button" class="chip2 ${x.bill ? "on" : "dash"} sq" data-a="ed-bill" aria-pressed="${x.bill}" aria-label="Billable" title="Billable">${ic("dollar", 15)}</button>`;
  const pick = x.pick === "proj"
    ? `<div class="picker" role="listbox" aria-label="Project">${Object.keys(PROJ).map(k => `<button type="button" role="option" aria-selected="${k === x.proj}" data-a="ed-proj" data-v="${k}"><span class="dot" style="background:${PROJ[k].dot}"></span>${PROJ[k].label}${k === x.proj ? `<span class="ck">${ic("check", 15)}</span>` : ""}</button>`).join("")}</div>`
    : x.pick === "tags" ? `<div class="picker" role="listbox" aria-multiselectable="true" aria-label="Tags">${TAGS.map(t => `<button type="button" role="option" aria-selected="${x.tags.includes(t)}" data-a="ed-tag" data-v="${t}">${ic("tag", 14)}${t}${x.tags.includes(t) ? `<span class="ck">${ic("check", 15)}</span>` : ""}</button>`).join("")}<div class="pfoot"><span>${x.tags.length ? `${x.tags.length} selected` : "Pick any"}</span><button type="button" class="pdone" data-a="ed-pick-close">Done</button></div></div>` : "";
  const days = DAYS.map(([n, w], i) => `<option value="${i}" ${i === x.d ? "selected" : ""}>${w}, Dec ${n}</option>`).join("");
  const timeRow = `<div class="edrow"><label class="sr" for="ed-day">Day</label><select id="ed-day" class="plain" ${isTimer ? "disabled" : ""}>${days}</select>
    <span class="tr"><label class="sr" for="ed-st">Start</label><input type="text" inputmode="text" id="ed-st" class="plain tm" value="${hmLabel(x.st)}" size="8">${isTimer ? "" : `<span aria-hidden="true">→</span><label class="sr" for="ed-et">End</label><input type="text" inputmode="text" id="ed-et" class="plain tm" value="${hmLabel(x.et)}" size="8">`}</span>
    <span class="edd">${ic("clock", 15, "currentColor", 2.4)} <b id="ed-dur" ${isTimer && S.timer ? `data-since="${S.timer.s}"` : ""}>${isTimer && S.timer ? timerText(now() - S.timer.s) : dShort(e - s)}</b></span></div>`;
  const sec = [];
  // copy the plan into the Logged column as a time entry; the plan stays
  if (isPlan && !x.isNew) sec.push(`<button type="button" class="btn ghost" data-a="ed-log">${ic("clock", 14, "var(--plum)", 2.4)} Log time</button>`);
  if (isPlan && !x.isNew && !(S.timer && S.timer.desc === x.desc)) sec.push(`<button type="button" class="btn ghost" data-a="ed-start-plan">${playIcon(10, "var(--plum)")} Start timer</button>`);
  if (x.k === "entry" && !x.isNew) sec.push(`<button type="button" class="btn ghost" data-a="ed-continue">${playIcon(10, "var(--plum)")} Continue</button>`);
  if (isTimer) sec.push(`<button type="button" class="btn ghost" data-a="ed-stop">${stopIcon(11, "var(--stop)")} Stop</button>`);
  const primary = x.isNew ? `${title} <span class="bul">•</span> <span id="ed-pdur">${dShort(e - s)}</span>` : "Save changes";
  const kind = isPlan ? "k-plan" : "k-log";
  const sub = isPlan ? "Goes in the Planned column · not counted as tracked" : isTimer ? "Counting now · goes in the Logged column" : "Goes in the Logged column · counts as tracked";
  return `<div class="edkind ${kind}" aria-hidden="true"></div><div class="edh ${kind}"><span class="kt">${ic(isPlan ? "cal" : "clock", 17, "currentColor", 2.2)}</span><span class="edt"><span>${title.toUpperCase()} <span class="tip" title="${tip}" aria-label="${tip}" role="img">${ic("info", 15)}</span></span><small>${sub}</small></span>
      ${x.isNew ? "" : `<button type="button" class="icx" data-a="ed-delete" aria-label="${isTimer ? "Discard timer" : "Delete"}" title="${isTimer ? "Discard" : "Delete"}">${ic("trash", 18)}</button>`}<button type="button" class="icx" data-a="ed-close" aria-label="Close">${ic("close", 18)}</button></div>
    ${typeSwitch}
    <label class="sr" for="ed-desc">Description</label><input id="ed-desc" class="eddesc" list="ed-dl" value="${esc(x.desc === "(no description)" ? "" : x.desc)}" placeholder="Add description" autocomplete="off"><datalist id="ed-dl">${descs.map(d => `<option value="${esc(d)}">`).join("")}</datalist>
    <div class="chips">${projChip}${tagChip}${billChip}</div>${pick}
    ${timeRow}
    <div class="edact">${sec.join("")}<span style="flex:1"></span><button type="button" class="btn p go ${kind}" data-a="ed-save" ${x.isNew || isTimer || editDirty() ? "" : 'disabled title="Change something to save"'}>${isPlan ? ic("cal", 15, "currentColor", 2.2) : ic("clock", 15, "currentColor", 2.2)} ${primary} <span class="kbd">${ic("enter", 14, "currentColor", 2.2)}</span></button></div>`;
}

/* hour : minute AM/PM picker, used wherever a custom time is asked for */
const TP_AP = {};
/* the "Another time" stop option: a time after the start and not in the future */
function stopCustomInfo() {
  const t = S.timer, v = S.stopCustom; if (!t || !v) return { ok: false, msg: "" };
  const [h, m] = v.split(":").map(Number); let at = dayOf(t.s) * DAY + h * 60 + m;
  if (at <= t.s && at + DAY <= now()) at += DAY;
  if (at <= t.s) return { ok: false, at, msg: `Pick a time after ${clock(t.s)}, when it started` };
  if (at > now() + 0.5) return { ok: false, at, msg: `That's in the future. It's ${clock(now())} now` };
  return { ok: true, at, msg: `Keeps ${dShort(at - t.s)} in total` };
}
function stopOptions(opt, end, n, over) {
  const c = stopCustomInfo(), pick = S.stopPick || "plan";
  const picker = pick === "custom" ? timePicker("stc", S.stopCustom || "", "stop-custom", "Stopped at") + (c.msg ? `<p class="stphint${c.ok ? "" : " bad"}" role="status">${c.msg}</p>` : "") : "";
  return opt("plan", "At the planned end", `Drops the extra ${dShort(over)}`, clock(end)) + opt("now", "Now", `Keeps the extra ${dShort(over)}`, clock(n)) + opt("custom", "Another time", "Pick when you really finished", c.ok ? clock(c.at) : "") + picker;
}
function stopButton(end, n) {
  const pick = S.stopPick || "plan", c = stopCustomInfo();
  if (pick === "custom") return { a: c.ok ? "stop-at" : "", label: c.ok ? `Stop at ${clock(c.at)}` : "Pick a time", off: !c.ok };
  return { a: "stop-confirm", label: `Stop at ${clock(pick === "plan" ? end : n)}`, off: false };
}

/* a "pick a time" option opens already set to a likely time, never on an empty "Hour" */
const r5 = t => Math.round(t / 5) * 5;
const hhmm = t => `${pad(Math.floor(((t % DAY) + DAY) % DAY / 60))}:${pad(((t % 60) + 60) % 60)}`;
function defaultStopAt() {
  const t = S.timer; if (!t) return null; const n = Math.floor(now()), e = planEndFor(t);
  let at = e && e < n ? r5((e + n) / 2) : r5(n - 15);
  if (at > n) at -= 5; if (at <= t.s) at = Math.min(n, t.s + 5);
  return hhmm(at);
}
function timePicker(id, val, target, label) {
  let h24 = null, mi = null;
  if (val) [h24, mi] = val.split(":").map(Number);
  const ap = h24 != null ? (h24 >= 12 ? "PM" : "AM") : (TP_AP[id] || "PM");
  const h12 = h24 != null ? (h24 + 11) % 12 + 1 : "";
  const mins = Array.from({ length: 12 }, (_, i) => i * 5); if (mi != null && mi % 5) mins.push(mi), mins.sort((a, b) => a - b);
  return `<div class="tpk" data-id="${id}" data-target="${target}" data-ap="${ap}" role="group" aria-label="${label}">
    <select data-c="tp" data-part="h" aria-label="Hour"><option value="">--</option>${Array.from({ length: 12 }, (_, i) => i + 1).map(h => `<option ${h === h12 ? "selected" : ""}>${h}</option>`).join("")}</select>
    <span class="col" aria-hidden="true">:</span>
    <select data-c="tp" data-part="m" aria-label="Minute">${mins.map(m => `<option value="${pad(m)}" ${m === (mi ?? 0) ? "selected" : ""}>${pad(m)}</option>`).join("")}</select>
    <span class="seg" role="group" aria-label="AM or PM">${["AM", "PM"].map(x => `<button type="button" data-a="tp" data-ap="${x}" aria-pressed="${x === ap}">${x}</button>`).join("")}</span></div>`;
}
function readPicker(el, apOverride) {
  const box = el.closest(".tpk"); const ap = apOverride || box.dataset.ap;
  TP_AP[box.dataset.id] = ap;
  const h = box.querySelector('[data-part="h"]').value, m = box.querySelector('[data-part="m"]').value || "00";
  if (!h) return null;
  return `${pad(+h % 12 + (ap === "PM" ? 12 : 0))}:${m}`;
}

function checkSnooze() {
  if (S.snoozed && now() >= S.snoozed.until) {
    S.notif = S.snoozed.kind; S.snoozed = null; fire("reask");
    if (S.notif === "end" && !S.timer) S.notif = null;
    if (S.notif === "start" && S.timer) S.notif = null;
    return true;
  }
  return false;
}

/* ---------- boot ---------- */
const APP = { render() { } };
function boot(device, render, actions) {
  APP.actions = actions;
  /* motion: only things that are new since the last draw animate, so nothing replays on every tap */
  const autoKeys = () => {
    document.querySelectorAll(".sw:not([data-anim])").forEach(el => { el.dataset.anim = `sw-${(el.closest("[data-k]") || el).dataset.k || ""}-${el.getAttribute("aria-checked")}`; el.dataset.at = "sw"; });
    document.querySelectorAll(".radio:not([data-anim])").forEach(el => { el.dataset.anim = `r-${el.dataset.q || ""}-${el.dataset.v}-${el.getAttribute("aria-checked")}`; el.dataset.at = "radio"; });
    document.querySelectorAll(".prog i:not([data-anim])").forEach((el, i) => { el.dataset.anim = `pg-${i}-${el.className}`; el.dataset.at = "bar"; });
    document.querySelectorAll(".toast:not([data-anim])").forEach(el => { el.dataset.anim = `t-${S.toastN || 0}`; el.dataset.at = "toast"; });
  };
  let drawn = false;
  APP.render = () => {
    const prev = new Set([...document.querySelectorAll("[data-anim]")].map(e => e.dataset.anim));
    render();
    autoKeys();
    if (drawn && !APP.still) document.querySelectorAll("[data-anim]").forEach(el => { if (!prev.has(el.dataset.anim)) el.classList.add("anim-" + (el.dataset.at || "fade")); });
    drawn = true;
  };
  const fromHash = () => { const i = SCENARIOS.findIndex(s => s.id === location.hash.slice(1)); return i < 0 ? ORDER[0] : i; };
  startScenario(fromHash());
  addEventListener("hashchange", () => { const i = fromHash(); if (i !== S.idx) { startScenario(i); APP.render(); } });
  document.addEventListener("click", e => {
    // an open project or tag list closes when you click anywhere outside it
    if (S.edit && S.edit.pick && !e.target.closest(".picker") && !e.target.closest('[data-a="ed-pick"]')) {
      syncEdit(); S.edit.pick = null;
      if (!e.target.closest("[data-a]")) { APP.render(); return; }
    }
    const el = e.target.closest("[data-a]"); if (!el) return;
    const fn = actions[el.dataset.a] || CORE[el.dataset.a]; if (!fn) return;
    e.preventDefault();
    fn(el.dataset, el, e);
    APP.render();
  });
  document.addEventListener("keydown", e => {
    if (!S.edit) return;
    if (e.key === "Escape") { if (S.edit.pick) { syncEdit(); S.edit.pick = null; } else { S.edit = null; S.ghost = null; } APP.render(); }
    else if (e.key === "Enter" && e.target.closest(".editor") && e.target.tagName === "INPUT") { e.preventDefault(); saveEditor(); APP.render(); }
  });
  document.addEventListener("focusout", e => { if (S.edit && /^ed-(st|et)$/.test(e.target.id)) { syncEdit(); e.target.value = hmLabel(e.target.id === "ed-st" ? S.edit.st : S.edit.et); } });
  document.addEventListener("input", e => {
    if (!S.edit || !e.target.closest || !e.target.closest(".editor") || !/ed-(st|et|day)/.test(e.target.id)) return;
    syncEdit(); const [s, en] = editTimes(S.edit);
    if (S.edit.k !== "timer") { const a = document.getElementById("ed-dur"); if (a) a.textContent = dShort(en - s); }
    const b = document.getElementById("ed-pdur"); if (b) b.textContent = dShort(en - s);
    if (S.ghost) { S.ghost = { ...S.ghost, d: S.edit.d, s, e: en }; if (APP.ghostOnly) APP.ghostOnly(); }
  });
  document.addEventListener("input", () => syncDirty());
  document.addEventListener("change", e => {
    const el = e.target.closest("[data-c]"); if (!el) return;
    const fn = actions[el.dataset.c] || CORE[el.dataset.c]; if (fn) { fn({ ...el.dataset, v: el.value }, el); APP.render(); }
  });
  setInterval(() => {
    if (checkSnooze() || checkPlans()) { APP.render(); return; }
    document.querySelectorAll("[data-since]").forEach(el => { el.textContent = timerText(now() - Number(el.dataset.since)); });
    document.querySelectorAll("[data-ago]").forEach(el => { const t = agoLabel(Number(el.dataset.ago)); if (el.textContent !== t) el.textContent = t; });
    document.querySelectorAll("[data-late]").forEach(el => { const t = lateLabel(Number(el.dataset.late)); if (el.textContent !== t) el.textContent = t; });
    document.querySelectorAll("[data-short]").forEach(el => { const x = Math.max(0, Math.floor((now() - Number(el.dataset.short)) * 60)), h = Math.floor(x / 3600), m = Math.floor(x % 3600 / 60), sc = x % 60; el.textContent = h ? `${h}h ${m}m` : m ? `${m}m ${sc}s` : `${sc}s`; });
    document.querySelectorAll("[data-hand]").forEach(el => { el.setAttribute("transform", `rotate(${(now() - Number(el.dataset.hand)) * 6} 160 160)`); });
    document.querySelectorAll("[data-clock]").forEach(el => { el.textContent = `${LONGDAY[dayOf(now())].slice(0, 3)} ${clock(now())}`; });
  }, 1000);
  APP.render();
}

/* ---------- guide: optional side panel; the app works fully without it ---------- */

/* mobile: ?see=app opens the timer moments inside the open app instead of on the lock screen */
if (EMAIL_Q.get("see") === "app") setTimeout(() => { if (S && S.locked) { S.locked = false; S.view = "timer"; APP.render(); } }, 400);
