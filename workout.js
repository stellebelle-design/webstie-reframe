/* Phone version of a client's programme.
   Programme: read from their Google spreadsheet by the google-drive-oauth function ("get-client-programme").
   Finished workouts: saved in the client_workouts table.
   Both are plain data, kept apart from the screens, so a later app can use the same function and table. */
(() => {
const PHONE = "447799150827", EMAIL = "estelleschwarz74@gmail.com", STEP = 1.25;
const $ = q => document.querySelector(q);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const day = t => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const kgText = k => k == null ? "no weight" : k + " kg";
const first = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const previewId = new URLSearchParams(location.search).get("preview");
const config = window.REFRAME_SUPABASE_CONFIG;
let db = null, userId = "", problem = "", checkedAt = 0, checking = false;
/* What is kept on the phone, so a workout survives poor signal or closing the page:
   info (the programme), workouts (saved ones), waiting (finished, not sent yet), now (in progress). */
let st = { info: null, workouts: [], waiting: [], now: null, restEnd: 0, look: "" };
const key = () => "reframe-workout-" + userId;
const keep = () => { if (previewId || !userId) return; try { localStorage.setItem(key(), JSON.stringify(st)); } catch { /* Private browsing: it still works while the page is open. */ } };

const sessions = () => st.info?.programme?.sessions || [];
const coaching = () => st.info?.product_key !== "personalised_programme";
const all = () => [...st.workouts, ...st.waiting].sort((a, b) => new Date(a.finished_at) - new Date(b.finished_at));
const lastFor = name => { for (const w of all().reverse()) { const sets = w.sets.filter(s => s.performed_as === name); if (sets.length) return { at: w.finished_at, sets }; } return null; };
const assisted = name => /\bassist/i.test(name); // On an assisted machine more kg means more help, so less is the win.
/* What they beat last time, in a few words, or "" if they didn't. Lifting the same or less never says anything.
   Weight comes first, then all their reps at the same weight, then their best set at it. */
const winFor = (name, sets) => {
  const before = lastFor(name)?.sets, done = sets.filter(s => s.done);
  if (!before || !done.length) return "";
  const best = list => { const kgs = list.map(s => s.kg).filter(k => k != null); return kgs.length ? Math[assisted(name) ? "min" : "max"](...kgs) : null; };
  const now = best(done), was = best(before);
  if (now !== was) {
    if (now == null || was == null || (now > was) === assisted(name)) return "";
    return `${Math.round(Math.abs(now - was) * 100) / 100} kg ${assisted(name) ? "less help" : "more"} than last time`;
  }
  const reps = list => list.filter(s => s.kg === now).map(s => s.reps), a = reps(done).filter(n => n != null), z = reps(before);
  if (!a.length || z.includes(null)) return "";
  const sum = list => list.reduce((t, n) => t + n, 0), extra = sum(a) - sum(z), top = Math.max(...a), old = Math.max(...z), at = now ? ` at ${now} kg` : "";
  return extra > 0 ? `${count(extra, "more rep")}${at || " than last time"}` : top > old ? `${count(top, "rep")}${at}, up from ${old}` : "";
};
const nextUp = () => { const list = sessions(), last = all().at(-1), i = list.findIndex(s => s.name === last?.session_name); return list[(i + 1) % list.length]; };
const setsFor = (e, name) => { const l = lastFor(name); return Array.from({ length: e.sets }, (_, i) => { const p = l?.sets[i] || l?.sets.at(-1); return { kg: p?.kg ?? null, reps: p?.reps ?? null, done: false }; }); };
/* The session is copied in, so a change to the spreadsheet can't move things about mid-workout. */
const start = name => { const s = sessions().find(x => x.name === name); st.now = { session: s, started_at: new Date().toISOString(), note: "", open: 0, how: -1, items: s.exercises.map(e => ({ as: e.name, sets: setsFor(e, e.name) })) }; };
const newId = () => crypto.randomUUID?.() || "10000000-1000-4000-8000-100000000000".replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
const wa = text => `https://wa.me/${PHONE}?text=${encodeURIComponent(text)}`;
const askMe = (text, label, main) => coaching()
  ? `<a class="btn${main ? " main" : ""}" href="${wa(text)}" target="_blank" rel="noopener">${label}</a>`
  : `<a class="btn${main ? " main" : ""}" href="mailto:${EMAIL}?subject=${encodeURIComponent("My programme")}">Email me</a>`;

const tick = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg>';
const star = '<svg class="star" viewBox="0 0 26 26" aria-hidden="true"><path d="M13 0c1.500 9 4 11.500 13 13-9 1.500-11.500 4-13 13-1.500-9-4-11.500-13-13 9-1.500 11.500-4 13-13z"/></svg>';
const arcs = '<svg viewBox="0 0 230 230" fill="none" stroke="#A98B57" stroke-width="2" aria-hidden="true"><path d="M196 70A92 92 0 1 0 205 128"/><path d="M186 78A81 81 0 1 0 193 132"/><path d="M197 86c1.500 9 4 11.500 13 13-9 1.500-11.500 4-13 13-1.500-9-4-11.500-13-13 9-1.500 11.500-4 13-13z" fill="#A98B57" stroke="none"/></svg>';
const top = right => `<div class="top"><span>reframe life coaching</span><span>${right}</span></div>`;
const lines = list => list.map(x => `<p>${esc(x)}</p>`).join("");
const count = (n, word) => n + " " + word + (n === 1 ? "" : "s");
const foot = () => `<p class="note"><a href="client-space.html" style="color:inherit">Back to your client space</a></p>`;

const views = {
  today() {
    const p = st.info?.programme, list = sessions();
    if (!list.length) return top("Today") + `<h1>your programme</h1><section class="gap"><p>${esc(problem || "Your programme isn’t here just yet. I’ll let you know as soon as it’s ready.")}</p><a class="btn main" href="client-space.html">Go to your client space</a></section>`;
    const s = st.now ? st.now.session : nextUp(), monday = new Date(); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
    const done = all(), week = done.filter(w => new Date(w.finished_at) >= monday).length;
    return top(new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })) +
      `<div class="hero">${arcs}<p>Hi${st.info.first_name && st.info.first_name !== "Client" ? " " + esc(st.info.first_name) : ""}, ${st.now ? "carry on with" : "next up is"}</p><h1>${esc(s.name)}</h1><p class="lead">${count(s.exercises.length, "exercise")}${p.time ? ", " + esc(p.time) : ""}</p><button type="button" class="main" data-do="start" data-name="${esc(s.name)}">${st.now ? "Carry on" : "Start workout"}</button></div>` +
      (st.waiting.length ? `<p class="warn" style="margin:16px 0 0">${count(st.waiting.length, "workout")} saved on this phone and waiting to send. Open this page again when you have signal.</p>` : "") +
      `<section><h2>this week</h2><div class="week">${list.map((_, i) => `<i class="${i < week ? "on" : ""}"></i>`).join("")}</div><p class="soft">${week ? `You’ve done ${count(week, "session")} so far. Lovely work!` : "Pick the days that suit you."}</p>${lines(p.week)}</section>` +
      `<section><h2>your sessions</h2>${list.map(x => { const l = [...done].reverse().find(w => w.session_name === x.name); return `<button type="button" class="row" data-do="pick" data-name="${esc(x.name)}"><span><b>${esc(first(x.name))}</b><span class="soft">${x.exercises.map(e => esc(e.name)).join(", ")}</span></span><span class="pill">${l ? "Last done " + day(l.finished_at) : "New"}</span></button>`; }).join("")}</section>` +
      (p.notes.length ? `<section class="gap"><h2>before you start</h2>${lines(p.notes)}</section>` : "") + foot();
  },
  workout() {
    if (!st.now) { location.replace("#today"); return ""; }
    const s = st.now.session, sets = st.now.items.flatMap(i => i.sets), n = sets.filter(x => x.done).length;
    return top(`<a href="#today" style="color:inherit">Back to today</a>`) + `<h1>${esc(s.name)}</h1><p class="soft" style="margin:8px 0 18px">${n} of ${sets.length} sets done</p><div class="gap">${s.exercises.map(card).join("")}</div>` +
      `<section class="gap"><h2>how did it feel?</h2><textarea id="note" maxlength="2000" aria-label="How did it feel?" placeholder="${coaching() ? "Anything you’d like me to know, like a weight that felt too easy" : "Anything you’d like to remember for next time"}">${esc(st.now.note)}</textarea><button type="button" class="main" data-do="finish" ${n ? "" : "disabled"}>Finish workout</button>${n ? "" : '<p class="soft">Tick at least one set to finish.</p>'}</section>`;
  },
  progress() {
    const done = all(), names = [...new Set(done.flatMap(w => w.sets.map(x => x.performed_as)))];
    if (!names.length) return top("Progress") + `<h1>your progress</h1><section class="gap"><p>Your weights will show here once you’ve finished your first workout.</p></section>` + foot();
    const k = names.includes(st.look) ? st.look : names[0];
    const points = done.map(w => ({ at: w.finished_at, sets: w.sets.filter(s => s.performed_as === k && s.kg != null) })).filter(p => p.sets.length).map(p => ({ at: p.at, kg: Math.max(...p.sets.map(s => s.kg)) })).slice(-8);
    const max = Math.max(...points.map(p => p.kg), 1), up = points.length > 1 ? Math.round((points.at(-1).kg - points[0].kg) * 100) / 100 : 0;
    return top("Progress") + `<h1>${esc(k)}</h1><div class="chips">${names.map(x => `<button type="button" data-do="look" data-name="${esc(x)}" aria-pressed="${x === k}">${esc(x)}</button>`).join("")}</div>` +
      `<section><h2>${up > 0 ? `up ${up} kg since ${day(points[0].at)}` : "your heaviest sets"}</h2>${points.length ? points.map(p => `<div class="bar"><span>${day(p.at)}</span><i style="width:${Math.max(p.kg / max * 100, 3)}%"></i><span>${p.kg} kg</span></div>`).join("") : "<p>No weights saved for this one yet.</p>"}</section>` +
      `<section class="gap"><p>Progress isn’t always more weight. An extra rep or better form counts too, and some weeks will feel harder than others.</p></section>` +
      `<section><h2>past workouts</h2>${[...done].reverse().slice(0, 30).map(w => `<details class="past"><summary><span>${esc(first(w.session_name))}</span><span class="pill">${day(w.finished_at)}</span></summary>${summary(w)}${w.note ? `<p style="margin-top:8px">${esc(w.note)}</p>` : ""}${previewId ? "" : `<button type="button" class="plain" data-do="remove" data-id="${esc(w.id)}">Remove this workout</button>`}</details>`).join("")}</section>` + foot();
  },
  help() {
    return top("Help") + `<h1>i’m here to help</h1><section class="gap">${coaching()
      ? `<p>If a machine is taken, something doesn’t feel right or you’ve forgotten how to do an exercise, message me. I’ll reply as soon as I can.</p>${askMe("Hi Estelle! I have a question about my programme.", "Message me on WhatsApp", true)}<p class="soft">07799 150827</p>`
      : `<p>If something in your programme isn’t clear or won’t open, email me and I’ll help.</p>${askMe("", "", true)}<p class="soft">${EMAIL}</p>`}</section>
     <section class="gap"><h2>what it all means</h2><p><b style="font-weight:500">Reps and sets.</b> A rep is one full movement. A set is a group of reps.</p><p><b style="font-weight:500">Rest.</b> The timer starts when you tick a set. You can add time or skip it.</p><p><b style="font-weight:500">Finding your weight.</b> The last couple of reps should feel hard, but your form should stay the same.</p></section>
     <section class="gap"><h2>keep it on your home screen</h2><p>On an iPhone, open this page in Safari, tap the share button, then “Add to Home Screen”. On Android, open it in Chrome, tap the three dots, then “Add to Home screen”. You may need to sign in once more the first time.</p></section>
     <section class="gap"><h2>stay safe</h2><p>Stop if anything hurts, or if you feel dizzy or unwell, and speak to your GP before you carry on. In an emergency, call 999.</p></section>` + foot();
  }
};
const summary = w => { const by = new Map(); for (const s of w.sets) by.set(s.performed_as, [...(by.get(s.performed_as) || []), s]); return [...by].map(([n, sets]) => `<p class="soft">${esc(n)}: ${sets.map(s => (s.kg == null ? "" : s.kg + " kg") + (s.reps == null ? (s.kg == null ? "done" : "") : (s.kg == null ? s.reps + " reps" : " × " + s.reps))).join(", ")}</p>`).join(""); };
function card(e, x) {
  const it = st.now.items[x], open = st.now.open === x, n = it.sets.filter(s => s.done).length, l = lastFor(it.as), swapped = it.as !== e.name, win = winFor(it.as, it.sets);
  const rows = it.sets.map((s, i) => `<div class="set"><span>${i + 1}</span><div class="kg"><button type="button" data-do="less" data-x="${x}" data-i="${i}" aria-label="Set ${i + 1}, ${STEP} kg less">−</button><input id="kg-${x}-${i}" data-f="kg" data-x="${x}" data-i="${i}" inputmode="decimal" autocomplete="off" value="${s.kg ?? ""}" placeholder="kg" aria-label="Set ${i + 1} weight in kg"><button type="button" data-do="more" data-x="${x}" data-i="${i}" aria-label="Set ${i + 1}, ${STEP} kg more">+</button></div><input class="reps" id="reps-${x}-${i}" data-f="reps" data-x="${x}" data-i="${i}" inputmode="numeric" autocomplete="off" value="${s.reps ?? ""}" placeholder="${parseInt(e.reps) || ""}" aria-label="Set ${i + 1} reps"><button type="button" class="tick" data-do="tick" data-x="${x}" data-i="${i}" aria-pressed="${s.done}" aria-label="Set ${i + 1} done">${tick}</button></div>`).join("");
  return `<article class="ex ${n === it.sets.length ? "done" : ""}" id="ex-${x}"><button type="button" data-do="open" data-x="${x}" aria-expanded="${open}"><span><b>${esc(it.as)}</b>${win && !open && n === it.sets.length ? `<span class="soft win">${star}${win}</span>` : `<span class="soft">${count(e.sets, "set")}${e.reps ? " of " + esc(e.reps) : ""}${e.rest ? ", rest " + esc(e.rest) : ""}${swapped ? ", instead of " + esc(e.name) : ""}</span>`}</span><span class="pill">${n === it.sets.length ? "Done" : n + " of " + it.sets.length}</span></button>${open ? `<div class="in">
    <p class="last${win ? " win" : ""}">${win ? `${star}${win}. Well done!` : l ? `Last time: ${kgText(l.sets[0].kg)}${l.sets[0].reps ? " for " + l.sets[0].reps + " reps" : ""}, ${day(l.at)}` : "First time! Start light and find a weight that suits you."}</p>
    <div class="set hd" aria-hidden="true"><span>Set</span><span>Weight (kg)</span><span>Reps</span><span>Done</span></div>${rows}
    <div class="acts">${e.how ? `<button type="button" data-do="how" data-x="${x}" aria-expanded="${st.now.how === x}">How to do it</button>` : ""}<button type="button" data-do="swap" data-x="${x}">Need a swap?</button></div>
    ${window.reframeWorking?.(it.as) ? `<button type="button" class="plain working" data-do="working" data-x="${x}">What’s this working?</button>` : ""}
    ${st.now.how === x ? `<p class="how">${swapped ? `These notes are for ${esc(e.name)}. ` : ""}${esc(e.how)}</p>` : ""}</div>` : ""}</article>`;
}

let shown = "";
function render() {
  const h = location.hash.slice(1), v = views[h] ? h : "today", html = views[v]();
  if (!html) return;
  $("#app").innerHTML = html; $("nav").hidden = !sessions().length;
  document.querySelectorAll("nav a").forEach(a => a.hash === "#" + (v === "workout" ? "today" : v) ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  if (shown !== v) scrollTo(0, 0);
  shown = v; keep(); clock();
}
function clock() { const l = Math.ceil((st.restEnd - Date.now()) / 1000); $("#rest").hidden = !st.restEnd || l < -20; $("#clock").textContent = l > 0 ? "Rest " + Math.floor(l / 60) + ":" + String(l % 60).padStart(2, "0") : "Ready when you are"; }
const sheet = html => { const d = $("#sheet"); d.innerHTML = html; if (!d.open) d.showModal(); };
const shut = () => $("#sheet").close();
const number = (v, whole) => { const n = parseFloat(String(v).replace(",", ".")); return Number.isFinite(n) && n >= 0 && n <= 1000 ? (whole ? Math.round(n) : Math.round(n * 100) / 100) : null; };
const focusBack = b => document.querySelector(`[data-do="${b.dataset.do}"][data-x="${b.dataset.x}"]` + (b.dataset.i ? `[data-i="${b.dataset.i}"]` : ""))?.focus({ preventScroll: true });
const step = (b, d) => { const s = st.now.items[b.dataset.x].sets[b.dataset.i]; s.kg = Math.min(1000, Math.max(0, Math.round(((s.kg ?? 0) + d) * 100) / 100)); $(`#kg-${b.dataset.x}-${b.dataset.i}`).value = s.kg; keep(); };
const use = (x, name) => { const e = st.now.session.exercises[x], it = st.now.items[x]; if (it.as !== name) { it.as = name; const fresh = setsFor(e, name); it.sets = fresh; } shut(); render(); };

const act = {
  start(b) { if (!st.now) start(b.dataset.name); location.hash = "workout"; render(); },
  pick(b) {
    const s = sessions().find(x => x.name === b.dataset.name);
    if (st.now?.session.name === s.name) return act.start(b);
    sheet(`<h2>${esc(s.name)}</h2><p>${s.exercises.map(e => `${esc(e.name)}, ${count(e.sets, "set")}${e.reps ? " of " + esc(e.reps) : ""}`).join("<br>")}</p><div class="gap" style="margin-top:20px">${st.now ? `<p class="soft">You’re part way through ${esc(st.now.session.name)}. Starting this one will clear the sets you’ve ticked.</p>` : ""}<button type="button" class="main" data-do="begin" data-name="${esc(s.name)}">Start this one</button><button type="button" data-do="close">Not now</button></div>`);
  },
  begin(b) { shut(); st.now = null; st.restEnd = 0; act.start(b); },
  open(b) { const x = +b.dataset.x; st.now.open = st.now.open === x ? -1 : x; render(); focusBack(b); },
  how(b) { const x = +b.dataset.x; st.now.how = st.now.how === x ? -1 : x; render(); focusBack(b); },
  working(b) { const as = st.now.items[b.dataset.x].as, w = window.reframeWorking(as); sheet(`<h2>${esc(as)}</h2><p>${esc(w.text)}</p><div class="body">${w.drawing()}</div><button type="button" class="main" data-do="close">Back to my workout</button>`); },
  less(b) { step(b, -STEP); }, more(b) { step(b, STEP); },
  tick(b) {
    const x = +b.dataset.x, i = +b.dataset.i, it = st.now.items[x], s = it.sets[i], rest = st.now.session.exercises[x].rest_seconds;
    s.done = !s.done;
    if (s.done) { const next = it.sets[i + 1]; if (next && !next.done && s.kg != null && (next.kg == null || next.kg < s.kg)) next.kg = s.kg; }
    st.restEnd = s.done && rest ? Date.now() + rest * 1000 : 0;
    if (s.done && it.sets.every(y => y.done)) {
      const n = st.now.items.findIndex(y => !y.sets.every(z => z.done));
      // If they've just beaten last time, keep that card in view above the next one.
      st.now.open = n; render(); (n < 0 ? $("#note") : $("#ex-" + (n === x + 1 && winFor(it.as, it.sets) ? x : n))).scrollIntoView({ block: n < 0 ? "center" : "start" }); return;
    }
    render(); focusBack(b);
  },
  swap(b) {
    const x = +b.dataset.x, e = st.now.session.exercises[x], it = st.now.items[x], started = it.sets.some(s => s.done);
    sheet(`<h2>swap ${esc(e.name)}</h2><p>Is the machine taken, or not one for you today? ${e.swaps.length ? "Try one of these. " : ""}If something hurts, stop and ${coaching() ? "message me" : "speak to your GP"} instead.</p>${e.swap_note ? `<p style="margin-top:12px">${esc(e.swap_note)}</p>` : ""}${started ? '<p class="soft" style="margin-top:12px">Swapping clears the sets you’ve ticked for this one.</p>' : ""}<div class="gap" style="margin-top:18px">${[e.name, ...e.swaps].map((n, i) => `<button type="button" class="opt" data-do="use" data-x="${x}" data-name="${esc(i ? first(n) : n)}" aria-pressed="${(i ? first(n) : n) === it.as}">${esc(first(n))}${i ? "" : " (your usual)"}</button>`).join("")}<label class="soft" for="other">Doing something else? Write it here</label><input id="other" class="other" maxlength="80" autocomplete="off"><button type="button" data-do="other" data-x="${x}">Use this instead</button>${coaching() ? askMe(`Hi Estelle! Could you suggest a swap for ${e.name}?`, "Ask me for another idea") : ""}<button type="button" class="plain" data-do="close">Close</button></div>`);
  },
  use(b) { use(+b.dataset.x, b.dataset.name); },
  other(b) { const v = first($("#other").value.replace(/\s+/g, " ").trim()); if (v) use(+b.dataset.x, v); else $("#other").focus(); },
  finish() {
    const left = st.now.items.flatMap(i => i.sets).filter(s => !s.done).length;
    if (!left) return finish();
    sheet(`<h2>all finished?</h2><p>${left === 1 ? "There’s 1 set" : `There are ${left} sets`} you haven’t ticked. That’s fine if you’ve had enough for today.</p><div class="gap" style="margin-top:20px"><button type="button" class="main" data-do="yes">Finish here</button><button type="button" data-do="close">Go back</button></div>`);
  },
  yes() { shut(); finish(); }, close: shut,
  "rest+"() { st.restEnd = Math.max(st.restEnd, Date.now()) + 30000; keep(); clock(); },
  restx() { st.restEnd = 0; keep(); clock(); },
  look(b) { st.look = b.dataset.name; const x = $(".chips").scrollLeft; render(); $(".chips").scrollLeft = x; },
  remove(b) { sheet(`<h2>remove this workout?</h2><p>It will be deleted for good, and won’t show in your progress.</p><div class="gap" style="margin-top:20px"><button type="button" class="main" data-do="gone" data-id="${esc(b.dataset.id)}">Remove it</button><button type="button" data-do="close">Keep it</button></div>`); },
  async gone(b) {
    const id = b.dataset.id;
    // One still waiting may already have reached the database, so both places are cleared.
    b.disabled = true;
    const { error } = await db.from("client_workouts").delete().eq("id", id);
    if (error) { sheet(`<h2>that didn’t work</h2><p>I couldn’t remove it just now. Please try again when you have signal.</p><div class="gap" style="margin-top:20px"><button type="button" class="main" data-do="close">OK</button></div>`); return; }
    st.workouts = st.workouts.filter(w => w.id !== id); st.waiting = st.waiting.filter(w => w.id !== id); shut(); render();
  }
};
function finish() {
  const n = st.now, sets = [], better = [];
  n.session.exercises.forEach((e, x) => {
    const it = n.items[x], done = it.sets.map((s, i) => ({ ...s, set: i + 1 })).filter(s => s.done), win = winFor(it.as, it.sets);
    if (win) better.push(`${esc(it.as)}: ${win.replace(" than last time", "")}`);
    for (const s of done) sets.push({ exercise: e.name, performed_as: it.as, set: s.set, kg: s.kg, reps: s.reps });
  });
  st.waiting.push({ id: newId(), onboarding_id: st.info.onboarding_id, session_name: n.session.name, started_at: n.started_at, finished_at: new Date().toISOString(), note: n.note.trim().slice(0, 2000), sets });
  st.now = null; st.restEnd = 0; location.hash = "today"; render();
  const well = saved => sheet(`<h2>well done${st.info.first_name && st.info.first_name !== "Client" ? ", " + esc(st.info.first_name) : ""}!</h2><p id="saved" role="status">${saved}</p>${better.length ? `<p style="margin-top:14px">You did more than last time:</p><p>${better.join("<br>")}</p>` : ""}<div class="gap" style="margin-top:20px"><button type="button" class="main" data-do="close">Done</button></div>`);
  if (previewId) { st.workouts.push(st.waiting.pop()); render(); well("This is a preview, so it wasn’t saved."); return; }
  well("Saving…");
  send().then(() => { const p = $("#saved"); if (p) p.textContent = st.waiting.length ? "It’s safe on this phone, and will send next time you open this page with signal." : `${count(sets.length, "set")} saved.`; });
}

let sending = null;
/* Sends anything waiting. The id is made on the phone, so sending twice never saves twice. */
function send() {
  if (previewId || !db) return Promise.resolve();
  return sending ||= (async () => {
    for (const w of [...st.waiting]) {
      const { error } = await db.from("client_workouts").insert(w);
      if (error && error.code !== "23505") { console.error("Could not save a workout yet:", error.code || error.message); break; }
      st.waiting = st.waiting.filter(x => x.id !== w.id);
      if (!st.workouts.some(x => x.id === w.id)) st.workouts.push(w);
      keep();
    }
  })().catch(error => console.error("Could not save a workout yet:", error)).finally(() => { sending = null; });
}
async function loadProgramme() {
  let id = previewId;
  if (!id) {
    const [forms, ready] = await Promise.all([
      db.from("client_onboarding").select("id,purchase_id,submitted_at").eq("user_id", userId).order("submitted_at", { ascending: false }),
      db.from("client_programme_readiness").select("purchase_id,is_ready").eq("user_id", userId)
    ]);
    if (forms.error || ready.error) throw forms.error || ready.error;
    const open = new Set(ready.data.filter(r => r.is_ready).map(r => r.purchase_id));
    id = forms.data.find(f => open.has(f.purchase_id))?.id;
    if (!id) { st.info = null; return; }
  }
  const { data, error } = await db.functions.invoke("google-drive-oauth", { body: { action: "get-client-programme", onboarding_id: id } });
  if (error) throw error;
  if (data?.programme === undefined) throw new Error("The programme reader isn’t switched on yet.");
  st.info = data.programme ? data : null;
  if (!data.programme?.sessions.length) problem = "Your programme isn’t in the phone version yet. You can open it from your client space, or email me at " + EMAIL + ".";
}
async function loadWorkouts() {
  let query = db.from("client_workouts").select("id,onboarding_id,session_name,started_at,finished_at,note,sets").order("finished_at", { ascending: false }).limit(200);
  query = previewId ? query.eq("onboarding_id", previewId) : query.eq("user_id", userId);
  const { data, error } = await query;
  if (error) throw error;
  st.workouts = data.reverse();
}
const signIn = () => { try { sessionStorage.setItem("reframe-after-sign-in", "workout.html"); } catch { /* They can come back from the client space. */ } location.replace("client-hub.html"); };
let ready = false;
async function boot() {
  try { db = window.supabase.createClient(config.url, config.publishableKey); } catch { /* No signal: handled below. */ }
  let session = null;
  if (db) session = (await db.auth.getSession()).data?.session;
  if (db && !session) return signIn();
  userId = session?.user?.id || "";
  if (!userId) { problem = "This page couldn’t load. Please check your signal and try again."; return render(); }
  $("#previewBanner").hidden = !previewId;
  if (!previewId) try { const old = JSON.parse(localStorage.getItem(key())); if (old) st = { ...st, ...old }; } catch { /* Start fresh. */ }
  if (st.info) render(); // Show the last copy straight away, then check for changes.
  await send();
  const [programme, workouts] = await Promise.allSettled([loadProgramme(), loadWorkouts()]);
  if (programme.status === "rejected") { console.error("Could not load the programme:", programme.reason); problem = "I couldn’t open your programme just now. Please try again in a few minutes, or open it from your client space."; }
  if (workouts.status === "rejected") console.error("Could not load past workouts:", workouts.reason);
  checkedAt = programme.status === "rejected" ? 0 : Date.now();
  ready = true;
  // Don't redraw while someone is typing.
  if (!document.activeElement?.matches("input,textarea") && !$("#sheet").open) render(); else keep();
}
// Coming back to a page that was left open picks up any change to the programme. A workout in progress is left alone.
async function back() {
  if (!ready || checking || st.now || $("#sheet").open || document.visibilityState !== "visible" || Date.now() - checkedAt < 60000) return;
  checking = true;
  const before = st.info;
  try {
    await send();
    await Promise.all([loadProgramme(), loadWorkouts()]);
    checkedAt = Date.now();
    // They tapped something while it was loading, so leave what they're looking at. The next visit checks again.
    if (st.now || $("#sheet").open) { st.info = before; checkedAt = 0; keep(); } else render();
  } catch (error) { st.info = before; console.error("Could not check for changes:", error?.message || error); }
  checking = false;
}
document.addEventListener("visibilitychange", back);
addEventListener("pageshow", ev => { if (ev.persisted) back(); });
document.addEventListener("click", ev => { const b = ev.target.closest("[data-do]"); if (b) act[b.dataset.do](b); else if (ev.target === $("#sheet")) shut(); });
document.addEventListener("input", ev => { const t = ev.target; if (!st.now) return; if (t.id === "note") { st.now.note = t.value; keep(); } else if (t.dataset.f) { st.now.items[t.dataset.x].sets[t.dataset.i][t.dataset.f] = number(t.value, t.dataset.f === "reps"); keep(); } });
document.addEventListener("focusin", ev => { if (ev.target.dataset?.f) ev.target.select(); });
document.addEventListener("focusout", ev => { const t = ev.target; if (t.dataset?.f && st.now && t.isConnected) t.value = st.now.items[t.dataset.x].sets[t.dataset.i][t.dataset.f] ?? ""; });
addEventListener("hashchange", render);
addEventListener("online", () => { if (st.waiting.length) send().then(() => { if (shown === "today") render(); }); });
setInterval(clock, 500);
boot();
})();
