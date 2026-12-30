/* The client space: what coaching clients see. One-off programme clients get a simple page with their programme.
   Who has coaching is decided by the database (has_coaching), and it protects the recipes, words and notes too.
   Everything shown is plain data in Supabase, kept apart from these screens, so a later app can use the same tables. */
(() => {
const PHONE = "447799150827", EMAIL = "estelleschwarz74@gmail.com", COACHING = /^coaching_/;
const MEALS = { All: null, Breakfast: ["breakfast"], "Lunch or dinner": ["lunch", "dinner"], Snack: ["snacks"] };
const TAGS = ["Quick", "One pan", "Meal prep", "Something sweet", "Extra hungry", "Cheap"];
const RATINGS = [["energy", "How has your energy been?"], ["mood", "How has your mood been?"], ["confidence", "How confident have you felt?"], ["consistency", "How consistent have your habits felt?"]];
const REFLECT = [["what_went_well", "What has gone well over the last four weeks?"], ["proud_of", "What are you most proud of?"], ["challenging", "What has felt challenging, or where would you like support?"], ["next_focus", "What would you like to focus on next?"]];
const $ = q => document.querySelector(q);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : "";
const local = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
const day = (t, long) => new Date(String(t).length === 10 ? t + "T12:00:00" : t).toLocaleDateString("en-GB", { day: "numeric", month: long ? "long" : "short" });
const count = (n, word) => n + " " + word + (n === 1 ? "" : "s");
const monday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d; };
const wa = `https://wa.me/${PHONE}?text=${encodeURIComponent("Hi Estelle!")}`;

let db, user, preview = false, loadedAt = 0, busy = null;
let me = null; // Everything read from the database.
let ui = { meal: "All", tags: [], mix: [], flavour: [], list: [], fields: {}, open: {} }; // What they've tapped or typed.
const listKey = () => "reframe-list-" + user.id;
const keepList = () => { if (!preview) try { localStorage.setItem(listKey(), JSON.stringify(ui.list)); } catch { /* Private browsing: it lasts while the page is open. */ } };

/* ---------- small drawings ---------- */
const star = (x, y, k) => `<path transform="translate(${x} ${y}) scale(${k})" fill="#A98B57" stroke="none" d="M0-13C1.500-4 4-1.500 13 0 4 1.500 1.500 4 0 13-1.500 4-4 1.500-13 0-4-1.500-1.500-4 0-13z"/>`;
const ring = (inside = "", cls = "") => `<svg ${cls} viewBox="0 0 230 230" fill="none" stroke="#A98B57" stroke-width="2" aria-hidden="true"><path d="M196 70A92 92 0 1 0 205 128"/><path d="M186 78A81 81 0 1 0 193 132"/>${star(197, 99, 1)}${inside}</svg>`;
const jar = n => { const shown = Math.min(n, 60), gap = Math.min(22, 62 / Math.sqrt(shown || 1)), size = Math.min(1, gap / 13 + .25); return ring(Array.from({ length: shown }, (_, i) => { const a = i * 2.4, r = gap * Math.sqrt(i); return star((112 + r * Math.cos(a)).toFixed(1), (116 + r * Math.sin(a)).toFixed(1), ((.7 + i % 3 * .14) * size).toFixed(2)); }).join(""), 'class="jar"'); };
const COLOURS = ["#8C4A55", "#B8682F", "#C98463", "#A9803F", "#B5562B", "#5A3A2A"];
const plate = i => `<svg viewBox="0 0 96 118" aria-hidden="true"><ellipse cx="50" cy="66" rx="40" ry="39" fill="#cfc4a8"/><circle cx="48" cy="59" r="39" fill="#fff"/><circle cx="48" cy="59" r="29" fill="${COLOURS[i % COLOURS.length]}"/><path d="M24 52c8-14 24-20 38-14-10 0-26 4-38 14z" fill="#fff" opacity=".22"/><circle cx="42" cy="64" r="7" fill="#fff" opacity=".3"/><circle cx="58" cy="54" r="5" fill="#D9CFB4" opacity=".7"/><path d="M54 74c5-5 11-5 14-1-4 4-10 5-14 1z" fill="#71804f"/></svg>`;

/* ---------- what to show ---------- */
const failed = "<p>I couldn’t load this just now. Please refresh the page to try again.</p>";
const sessions = () => me.programme?.sessions || [];
const lastDone = name => me.workouts.findLast(w => w.session_name === name);
const nextUp = () => { const list = sessions(), i = list.findIndex(s => s.name === me.workouts.at(-1)?.session_name); return list[(i + 1) % list.length]; };
const weekly = () => { const start = local(monday()), today = local(new Date()), sunday = new Date().getDay() === 0, started = !!me.start && today >= me.start, done = me.checkins.some(c => c.week_start === start); return { start, done, due: sunday && started && !done, started }; };
const time = r => { const n = (Number(r.prep_minutes) || 0) + (Number(r.cook_minutes) || 0); return n ? n + " min" : ""; };
const questionnaire = '<a class="btn main" href="onboarding.html" style="margin-top:24px">Complete your questionnaire</a>';
const hero = () => {
  const hi = me.name ? `Hi ${esc(me.name)}` : "Hi";
  if (sessions().length) {
    const s = nextUp(), later = me.start && local(new Date()) < me.start;
    return `<div class="hero">${ring()}<p>${hi}, ${later ? `you start on ${day(me.start, true)}. First up is` : "next up is"}</p><h1>${esc(s.name)}</h1><p>${count(s.exercises.length, "exercise")}${me.programme.time ? ", " + esc(me.programme.time) : ""}</p><a class="btn main" href="workout.html" style="margin-top:24px">Start workout</a></div>`;
  }
  if (me.ready) {
    const text = me.finding ? "I’m just finding it for you…" : me.sheet ? "It’s in your spreadsheet for now. If you can’t open it, please let me know." : me.lost ? "I couldn’t open it just now. Please try again in a few minutes, or use the link in the email I sent you." : "I’ll email it to you. If you haven’t got it yet, please let me know.";
    return `<div class="hero">${ring()}<p>${hi},</p><h1>your programme is ready</h1><p role="status">${text}</p></div>`;
  }
  if (me.todo) return `<div class="hero">${ring()}<p>${hi}, let’s get started</p><h1>tell me about you</h1><p>Your answers help me shape your programme around you and your life.</p>${questionnaire}</div>`;
  if (me.form) return `<div class="hero">${ring()}<p>${hi},</p><h1>your programme is taking shape</h1><p>Thank you for sharing your answers. I’m putting your programme together, and I’ll let you know as soon as it’s ready.</p></div>`;
  return `<div class="hero">${ring()}<p>${hi},</p><h1>welcome to your space</h1><p>If you’ve just joined and can’t see your programme, please let me know.</p></div>`;
};
const says = list => `<div class="says">${list.map(m => `<button type="button" data-do="moment" data-v="${esc(m.id)}">${esc(m.say)}</button>`).join("")}</div>`;
const moments = () => me.content?.mindset?.moments || [];
const pick = ids => ids.map(id => moments().find(m => m.id === id)).filter(Boolean);
const note = () => me.note ? `<div class="box sand"><h3>A note to you from your coach</h3><p class="note">${esc(me.note)}</p><p class="soft">Estelle</p></div>` : "";
const again = () => me.todo && me.ready ? `<div class="box"><h3>One more thing</h3><p>Your new plan needs its own questionnaire, so I can shape it around you.</p>${questionnaire}</div>` : "";
const sessionList = () => sessions().length ? `<section><h2>your sessions</h2>${sessions().map(s => { const l = lastDone(s.name); return `<a class="row" href="workout.html" style="text-decoration:none"><span><b>${esc(cap(s.name))}</b><span class="soft">${s.exercises.map(e => esc(e.name)).join(", ")}</span></span><span class="pill">${l ? "Last done " + day(l.finished_at) : "New"}</span></a>`; }).join("")}</section>` : "";
const sheet = () => me.sheet ? `<p style="margin-top:22px"><a href="${esc(me.sheet)}" target="_blank" rel="noopener noreferrer">Open the spreadsheet</a> <span class="soft">if you’d rather see it all at once.</span></p>` : "";
const recipeRow = () => { const list = (me.recipes || []).filter(r => MEALS["Lunch or dinner"].includes(r.category)); if (!list.length) return ""; const r = list[Math.floor(Date.now() / 864e5) % list.length]; return `<button type="button" class="row" data-do="recipe" data-v="${esc(r.id)}"><span><b>Something for dinner</b><span class="soft">${esc(r.title)}</span></span><span class="pill">${time(r)}</span></button>`; };
const checkinRow = () => { const w = weekly(), [small, pill] = w.done ? ["Thank you, I’ve got it", "Done"] : w.due ? ["I read every one and write back", "Ready for you"] : w.started ? ["I read every one and write back", "Due Sunday"] : ["These begin once your programme does", ""]; return `<button type="button" class="row" data-do="tab" data-v="checkin"><span><b>Your Sunday check-in</b><span class="soft">${small}</span></span><span class="pill">${pill}</span></button>`; };
const history = () => me.checkins.length ? `<section><h2>your check-ins</h2>${me.checkins.map(c => `<details id="c-${c.week_start}"><summary><b>Week of ${day(c.week_start, true)}</b><span class="pill">${c.coach_feedback ? "I’ve replied" : "Read it"}</span></summary><p class="soft">Energy ${c.energy}, mood ${c.mood}, confidence ${c.confidence}, consistency ${c.consistency}, out of five</p>${c.wins ? `<p>Proud of: ${esc(c.wins)}</p>` : ""}${c.support_needed ? `<p>Support wanted: ${esc(c.support_needed)}</p>` : ""}${c.coach_feedback ? `<div class="box sand"><h3>From me</h3><p>${esc(c.coach_feedback)}</p></div>` : ""}</details>`).join("")}</section>` : "";
const reviews = () => me.reviews.length ? `<section><h2>your four-week reviews</h2>${me.reviews.map(r => {
  const mine = me.reflections.find(x => x.period_start === r.period_start) || {}, id = r.period_start;
  return `<details id="r-${id}"><summary><b>${day(r.period_start, true)} to ${day(r.period_end, true)}</b><span class="pill">Read it</span></summary>${[["How it’s gone", r.progress_summary], ["Wins", r.wins], ["Challenges", r.challenges], ["The next four weeks", r.next_goals]].filter(x => x[1]).map(([a, b]) => `<h3 style="margin-top:14px">${a}</h3><p>${esc(b)}</p>`).join("")}${r.coach_feedback ? `<div class="box sand"><h3>From me</h3><p>${esc(r.coach_feedback)}</p></div>` : ""}
  <form data-form="reflect" data-v="${id}" class="box"><h3>Your side of it</h3>${REFLECT.map(([k, l]) => `<label>${l}<textarea id="f-${id}-${k}" name="${k}" rows="3" maxlength="3000">${esc(mine[k])}</textarea></label>`).join("")}<button class="main" style="margin-top:16px">Save my reflection</button><p class="soft" role="status" id="m-${id}" style="margin-top:8px"></p></form></details>`; }).join("")}</section>` : "";
const lifts = () => {
  const by = new Map();
  for (const w of me.workouts) { const top = new Map(); for (const s of w.sets) if (s.kg != null) top.set(s.performed_as, Math.max(top.get(s.performed_as) || 0, s.kg)); for (const [n, kg] of top) by.set(n, [...(by.get(n) || []), kg]); }
  return [...by].map(([n, a]) => [n, a[0], a.at(-1)]).filter(([, a, b]) => b > a && a > 0).sort((x, y) => y[2] / y[1] - x[2] / x[1]).slice(0, 5);
};
const chip = (d, t, on) => `<button type="button" data-do="${d}" data-v="${esc(t)}" aria-pressed="${on}">${esc(t)}</button>`;

const views = {
today: () => `${hero()}${again()}
${moments().length ? `<section><h2>how are you feeling today?</h2><p class="soft">Tap the one that sounds like you.</p>${says(moments().slice(0, 4))}<button type="button" class="plain" data-do="tab" data-v="mindset">See them all</button></section>` : ""}
<div class="two"><section><h2>this week</h2>${sessions().length ? (() => { const n = me.workouts.filter(w => new Date(w.finished_at) >= monday()).length, all = sessions().length; return `<div class="week">${Array.from({ length: all }, (_, i) => `<i class="${i < n ? "on" : ""}"></i>`).join("")}</div><p>${n > all ? count(n, "session") : `${n} of ${count(all, "session")}`} done. ${n >= all ? "Lovely work!" : "Pick the days that suit you."}</p>`; })() : ""}${recipeRow()}${checkinRow()}</section><section>${note()}</section></div>`,

train: () => `${hero()}${sessionList()}${sheet()}
<section><h2>not feeling it?</h2>${says(pick(["motivation", "time", "tired"]))}</section>`,

mindset: () => `<div class="hero dark">${ring()}<p>For the part of training that isn’t training</p><h1>the reframe</h1><p>Real moments, a different way to look at them, and one small thing to do next.</p></div>
<section><h2>what’s on your mind?</h2><p class="soft">Tap the one that sounds like you.</p>${moments().length ? says(moments()) : failed}</section>
<section>${note()}<p class="soft" style="margin-top:22px">I’m a coach and a psychology student, not a therapist. If things feel heavier than a hard week, please speak to your GP or someone you trust.</p></section>`,

kitchen: () => {
  const list = (me.recipes || []).filter(r => (!MEALS[ui.meal] || MEALS[ui.meal].includes(r.category)) && ui.tags.every(t => (r.tags || []).includes(t)));
  return `<h1 style="margin-top:20px">the reframe kitchen</h1><p style="margin-top:10px">Food is meant to be enjoyed and loved. Here are some of my favourite recipes that I actually make.</p>
${me.recipes?.length ? `<div class="meals" role="group" aria-label="Meal">${Object.keys(MEALS).map(m => chip("meal", m, m === ui.meal)).join("")}</div><div class="chips" role="group" aria-label="What sort of day is it?">${TAGS.map(t => chip("tag", t, ui.tags.includes(t))).join("")}</div>` : ""}
${!me.recipes ? `<div class="box">${failed}</div>` : !me.recipes.length ? '<div class="box"><p>My recipes are on their way.</p></div>' : list.length ? `<div class="food">${list.map(r => `<button type="button" data-do="recipe" data-v="${esc(r.id)}">${r.photo ? `<img class="pic" src="${esc(r.photo)}" alt="" loading="lazy">` : plate(me.recipes.indexOf(r))}<span><b>${esc(r.title)}</b><span class="soft">${time(r)}</span></span></button>`).join("")}</div>` : `<div class="box"><p>Nothing matches all of those yet.</p><button type="button" class="plain" data-do="clear">Clear my filters</button></div>`}
<div class="two"><section id="shop"><h2>your shopping list</h2><p class="soft">Open a recipe and add what you need. Your list stays on this device.</p>
<div class="box">${ui.list.length ? ui.list.map((x, i) => `<label class="item"><input type="checkbox" id="it-${i}" data-item="${i}" ${x.done ? "checked" : ""}><span>${esc(x.t)}</span></label>`).join("") : "<p>Your list is empty. Add a recipe to start it.</p>"}
<label>Add something else<input id="add" maxlength="80" placeholder="Milk" enterkeyhint="done"></label>
<div class="acts"><button type="button" data-do="add">Add</button>${ui.list.length ? '<button type="button" class="main" data-do="save">Save my list</button><button type="button" class="plain" data-do="empty">Clear it</button>' : ""}</div><p id="saved" class="soft" role="status"></p></div></section>
<section><h2>bit stuck?</h2><p class="soft">Not many ingredients in, or no idea what to make?</p><div class="box sand"><h3>Start with what you’ve got</h3><p>My guides to putting together a good, balanced meal, even when the fridge looks empty.</p><button type="button" class="main" data-do="tab" data-v="stuck" style="margin-top:18px">Help me out</button></div></section></div>`; },

stuck: () => {
  const k = me.content?.kitchen;
  // Used for the bowl and for the flavour builder: pick one from each row, and see it put together.
  const builder = (which, rows) => { const chosen = i => ui[which][i] ?? rows[i][1][0], plain = rows.map((_, i) => { const x = chosen(i).replace(" (budget option)", ""); return i ? x.toLowerCase() : x; });
    return `<div class="two">${rows.map(([n, a], i) => `<div><h3 style="margin-top:20px">${esc(n)}</h3><div class="chips" style="margin:10px 0 0" role="group" aria-label="${esc(n)}">${a.map(x => `<button type="button" data-do="${which}" data-v="${i}|${esc(x)}" aria-pressed="${chosen(i) === x}">${esc(x)}</button>`).join("")}</div></div>`).join("")}</div>
<div class="box sand" role="status"><h3>${esc(plain[0])} with ${esc(plain.slice(1, -1).join(", "))} and ${esc(plain.at(-1))}</h3>`; };
  return `<button type="button" class="plain" data-do="tab" data-v="kitchen">Back to the kitchen</button><h1>bit stuck?</h1>${!k ? failed : `<p style="margin-top:10px">You’ve probably got more dinners in than you think.</p>
<section><h2>build a bowl</h2><p class="soft">It’s what I do when I don’t know what to eat. Pick one of each from what you’ve got in.</p>${builder("mix", k.mix)}<p>Cook it your way. Check the packets if you have an allergy.</p><button type="button" class="plain" data-do="flavours">Stuck for flavours?</button></div></section>
<section id="flavours" style="scroll-margin-top:70px"><h2>the flavour builder</h2><p class="soft">Pick one of each, mix, taste, then add a bit more of whatever it needs.</p>${builder("flavour", k.flavours)}<p>Tastes a bit flat? Add something sharp. Too sharp? Add something creamy.</p></div></section>
<section><h2>estelle’s favourite spices</h2><ul>${k.spices.map(([n, x]) => `<li><h3 style="margin:4px 0">${esc(n)}</h3><p>${esc(x)}</p></li>`).join("")}</ul><p class="soft" style="margin-top:14px">Spice mixes can contain things like mustard or celery, so check the label if you have an allergy.</p></section>
<section><h2>my guides</h2>${k.guides.map((g, i) => `<button type="button" class="row" data-do="guide" data-v="${i}"><span><b>${esc(cap(g.title))}</b></span><span class="pill">Read it</span></button>`).join("")}<p class="soft" style="margin-top:18px">There are more food ideas on my Instagram, <a href="https://www.instagram.com/estelle.yummyfood" target="_blank" rel="noopener">@estelle.yummyfood</a>.</p></section>`}`; },

progress: () => { const up = lifts(), energy = me.checkins.filter(c => c.energy).slice(0, 8).reverse();
  return `<h1 style="margin-top:20px">look how far you’ve come</h1>
<div class="two"><section><h2>your small wins</h2><p class="soft">Every one adds a star. They can be tiny. I can see them too, so I can cheer you on.</p><div style="margin:18px 0">${jar(me.wins?.length || 0)}</div><label>What went well?<input id="win" maxlength="200" placeholder="I carried all the shopping in one go" enterkeyhint="done"></label><button type="button" class="main" data-do="win" style="margin-top:12px;width:100%">Add my win</button><p id="won" class="soft" role="status" style="margin-top:8px"></p></section>
<section><h2>${me.wins?.length ? count(me.wins.length, "win") + " so far" : "your first star"}</h2>${!me.wins ? failed : me.wins.length ? `<ul class="wins">${[...me.wins].reverse().slice(0, ui.allWins ? 999 : 8).map(w => `<li><span>${esc(w.win)}</span><button type="button" class="plain" data-do="drop" data-v="${esc(w.id)}" aria-label="Remove: ${esc(w.win)}">Remove</button></li>`).join("")}</ul>${me.wins.length > 8 && !ui.allWins ? '<button type="button" class="plain" data-do="allwins">See them all</button>' : ""}` : "<p>Got to the gym? Drank more water? Went to bed on time? Write it down.</p>"}</section>
<section><h2>stronger than when you started</h2>${up.length ? up.map(([n, a, b]) => `<div class="bar"><span>${esc(n)}</span><i style="width:${Math.max(4, Math.round(a / b * 100))}%;background:var(--sand)"></i><span class="soft">${a} kg then</span></div><div class="bar" style="margin-top:-8px"><span></span><i style="width:100%"></i><span>${b} kg now</span></div>`).join("") : "<p>Your weights will show here as they go up. An extra rep or better form counts too.</p>"}<p><a href="workout.html#progress">See all my weights</a></p></section>
<section><h2>your energy</h2><p class="soft">From your Sunday check-ins, out of five.</p>${energy.length ? energy.map(c => `<div class="bar"><span>${day(c.week_start)}</span><i style="width:${c.energy * 20}%"></i><span>${c.energy}</span></div>`).join("") : "<p>It’ll show here after your first check-in.</p>"}<button type="button" style="margin-top:16px" data-do="tab" data-v="checkin">My check-in</button></section></div>${reviews()}${history()}`; },

checkin: () => { const w = weekly();
  return `<button type="button" class="plain" data-do="tab" data-v="today">Back to today</button><h1>your check-in</h1>${w.due ? `<p style="margin-top:10px">A little pause to notice how you’re feeling. There are no perfect answers.</p>
<form data-form="checkin" style="max-width:620px">${RATINGS.map(([k, l]) => `<fieldset><legend>${l}</legend><div class="rate">${[1, 2, 3, 4, 5].map(n => `<label><input type="radio" name="${k}" value="${n}" required aria-label="${n} out of 5"><span>${n}</span></label>`).join("")}</div><div class="ends" aria-hidden="true"><span>Low</span><span>Great</span></div></fieldset>`).join("")}
<label style="margin-top:24px">What are you proud of this week? It doesn’t have to be about training.<textarea id="ci-wins" name="wins" rows="3" maxlength="2000"></textarea></label><label>What would you like support with?<textarea id="ci-support" name="support_needed" rows="3" maxlength="2000"></textarea></label><button class="main" style="margin-top:20px">Send my check-in</button><p role="status" id="m-checkin" class="soft" style="margin-top:10px"></p></form>`
  : `<div class="box"><p>${w.done ? "Thank you for this week’s check-in. I’ll read it and write back, and your next one is ready on Sunday." : w.started ? "Your next check-in is ready on Sunday. If something comes up before then, just message me." : "Your check-ins begin once your programme starts."}</p></div>`}${history()}`; },

/* One-off programmes, and clients whose coaching has finished. */
simple: () => `${hero()}${again()}${me.hadCoaching ? '<section><p>Your coaching has finished, and your programme and past workouts are still here for you. It’s been lovely working with you!</p></section>' : ""}${sessionList()}${sheet()}
<section><h2>need a hand?</h2><p>If something isn’t clear or won’t open, email me at <a href="mailto:${EMAIL}">${EMAIL}</a> and I’ll help.</p></section>${reviews()}${history()}`
};

/* ---------- drawing ---------- */
let shown = "";
function draw() {
  const h = location.hash.slice(1), v = !me.coaching ? "simple" : views[h] && h !== "simple" ? h : "today";
  document.body.classList.toggle("simple", !me.coaching);
  $("nav").hidden = !me.coaching;
  $("#contact").innerHTML = me.coaching ? `<a href="${wa}" target="_blank" rel="noopener">Message Estelle</a>` : `<a href="mailto:${EMAIL}">Email me</a>`;
  $("#app").innerHTML = views[v]();
  $("#foot").hidden = false;
  $("#foot").innerHTML = `${me.form ? '<a href="onboarding.html">My questionnaire</a>' : ""}${me.sixMonth ? '<a href="end-my-plan.html">End my plan</a>' : ""}<a href="privacy.html">Privacy</a><a href="terms.html">Terms</a>${preview ? "" : '<button type="button" class="plain" data-do="out">Sign out</button>'}`;
  const tab = { stuck: "kitchen", checkin: "progress" }[v] || v;
  document.querySelectorAll("nav a").forEach(a => a.hash === "#" + tab ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  // Put back anything half written, so a redraw never loses it.
  for (const [id, value] of Object.entries(ui.fields)) { const el = id.startsWith("r:") ? document.querySelector(`input[name="${id.slice(2)}"][value="${value}"]`) : document.getElementById(id); if (el) id.startsWith("r:") ? el.checked = true : el.value = value; }
  for (const id of Object.keys(ui.open)) { const el = document.getElementById(id); if (el) el.open = ui.open[id]; }
  shown = v;
}
const redraw = () => { const y = scrollY, at = document.activeElement, d = at?.dataset?.do, v = at?.dataset?.v, id = at?.id; draw(); scrollTo(0, y); (d ? [...document.querySelectorAll("[data-do]")].find(b => b.dataset.do === d && b.dataset.v === v) : id && id !== "app" ? document.getElementById(id) : null)?.focus({ preventScroll: true }); };
const pop = html => { const d = $("#pop"); d.innerHTML = html; if (!d.open) d.showModal(); d.scrollTop = 0; };
const shut = '<button type="button" data-do="close">Close</button>';
const put = t => { if (!ui.list.some(x => x.t.toLowerCase() === t.toLowerCase())) ui.list.push({ t, done: false }); };
const wrong = "That didn’t save. Please check your signal and try again.";

const act = {
tab: v => { $("#pop").close(); location.hash = v; },
close: () => $("#pop").close(),
meal: v => { ui.meal = v; redraw(); },
tag: v => { ui.tags = ui.tags.includes(v) ? ui.tags.filter(x => x !== v) : [...ui.tags, v]; redraw(); },
clear: () => { ui.meal = "All"; ui.tags = []; redraw(); },
mix: v => { const [i, x] = v.split("|"); ui.mix[i] = x; redraw(); },
flavour: v => { const [i, x] = v.split("|"); ui.flavour[i] = x; redraw(); },
flavours: () => $("#flavours").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" }),
put: v => { me.recipes.find(r => String(r.id) === v).ingredients.forEach(put); keepList(); draw(); $("#putted").textContent = "Added to your shopping list."; },
add: () => { const t = $("#add").value.trim(); if (t) { put(t); ui.fields.add = ""; keepList(); redraw(); } $("#add").focus({ preventScroll: true }); },
empty: () => { ui.list = []; keepList(); redraw(); },
save: async () => {
  const text = "Shopping list\n" + ui.list.filter(x => !x.done).map(x => "- " + x.t).join("\n"); let m = "Copied. Paste it into your notes or a message.";
  try { if (navigator.share && matchMedia("(pointer:coarse)").matches) { await navigator.share({ title: "Shopping list", text }); m = "Saved."; } else throw 0; }
  catch (e) { if (e?.name === "AbortError") return; try { await navigator.clipboard.writeText(text); } catch { m = "That didn’t copy here. Take a screenshot for now."; } }
  $("#saved").textContent = m;
},
moment: v => { const m = moments().find(x => x.id === v), go = m.go && (m.go[0] === "message" ? `<a class="btn main" href="${wa}" target="_blank" rel="noopener">${esc(m.go[1])}</a>` : `<button type="button" class="main" data-do="tab" data-v="${esc(m.go[0])}">${esc(m.go[1])}</button>`);
  pop(`<p class="thought"><s>${esc(m.thought)}</s></p><p class="re">${esc(m.reframe)}</p><p>${esc(m.text)}</p><div class="box sand"><h3 style="margin-top:0">Try this now</h3><p>${esc(m.now)}</p></div>${m.more ? `<p class="soft" style="margin-top:14px">${esc(m.more)}</p>` : ""}<div class="acts">${go || ""}${shut}</div>`); },
recipe: v => { const r = me.recipes.find(x => String(x.id) === v), facts = [r.calories && r.calories + " kcal", r.protein && r.protein + "g protein", r.carbohydrates && r.carbohydrates + "g carbs", r.fat && r.fat + "g fat"].filter(Boolean).join(", ");
  pop(`${r.photo ? `<img class="photo" src="${esc(r.photo)}" alt="">` : ""}<h2 style="text-transform:none">${esc(r.title)}</h2>${r.description ? `<p style="margin-top:8px">${esc(r.description)}</p>` : ""}<p class="soft" style="margin-top:6px">${time(r)}</p><h3>What you need</h3><ul>${(r.ingredients || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul><h3>How I make it</h3><ol>${(r.instructions || []).map(x => `<li>${esc(x)}</li>`).join("")}</ol><div class="box"><p><b style="font-weight:500">Allergens:</b> ${esc(r.allergens || "I haven’t listed these yet, so please ask me.")}</p>${r.swap ? `<p><b style="font-weight:500">Swap:</b> ${esc(r.swap)}</p>` : ""}</div><p class="soft" style="margin-top:14px">If you have an allergy, always check the packets too.${facts ? ` Roughly, per serving: ${esc(facts)}.` : ""}</p><p id="putted" role="status"></p><div class="acts"><button type="button" class="main" data-do="put" data-v="${esc(r.id)}">Add to my shopping list</button>${shut}</div>`); },
guide: v => { const g = me.content.kitchen.guides[v]; pop(`<h2>${esc(g.title)}</h2>${g.text.map(t => `<p style="margin-top:14px">${esc(t)}</p>`).join("")}<p class="soft" style="margin-top:16px">This is general information. If you have a medical condition, an allergy or a history of difficulties with food, please speak to your GP or a registered dietitian.</p><div class="acts">${shut}</div>`); },
allwins: () => { ui.allWins = true; redraw(); },
win: async b => {
  const win = $("#win").value.trim(), button = $('[data-do="win"]');
  if (!win) { $("#won").textContent = "Write something first. Tiny is fine."; $("#win").focus(); return; }
  if (button.disabled) return; button.disabled = true;
  const { data, error } = preview ? { data: { id: "p" + Date.now(), win } } : await db.from("client_wins").insert({ win }).select("id,win,created_at").single();
  if (error) { console.error("Could not save a win:", error.message); button.disabled = false; $("#won").textContent = wrong; return; }
  (me.wins ||= []).push(data); ui.fields.win = ""; redraw(); const m = $("#won"); if (m) m.textContent = "Added. Well done!";
},
drop: v => { const w = me.wins.find(x => x.id === v); pop(`<h2>remove this win?</h2><p style="margin-top:12px">${esc(w.win)}</p><p id="dropped" class="soft" role="status"></p><div class="acts"><button type="button" class="main" data-do="gone" data-v="${esc(v)}">Remove it</button><button type="button" data-do="close">Keep it</button></div>`); },
gone: async v => { const { error } = preview ? {} : await db.from("client_wins").delete().eq("id", v); if (error) { $("#dropped").textContent = wrong; return; } me.wins = me.wins.filter(x => x.id !== v); $("#pop").close(); redraw(); },
retry: () => location.reload(),
out: async () => {
  await db.auth.signOut({ scope: "local" }).catch(() => {});
  // Clear their things from this device. Only workouts still waiting to send are kept.
  try { Object.keys(localStorage).forEach(k => { if (k.startsWith("reframe-list-")) localStorage.removeItem(k); if (!k.startsWith("reframe-workout-")) return; const waiting = JSON.parse(localStorage.getItem(k))?.waiting || []; if (waiting.length) localStorage.setItem(k, JSON.stringify({ waiting })); else localStorage.removeItem(k); }); } catch { /* Nothing kept, or private browsing. */ }
  location.replace("client-hub.html");
}
};
const forms = {
async checkin(form) {
  const w = weekly(), v = Object.fromEntries(new FormData(form)), row = { user_id: user.id, week_start: w.start, wins: v.wins.trim(), support_needed: v.support_needed.trim() };
  RATINGS.forEach(([k]) => row[k] = Number(v[k]));
  if (!w.due) return draw(); // Midnight passed, or it was sent from another device.
  const { error } = preview ? {} : await db.from("client_checkins").upsert(row, { onConflict: "user_id,week_start" });
  if (error) throw error;
  me.checkins.unshift(row); for (const k of Object.keys(ui.fields)) if (/^(ci-|r:)/.test(k)) delete ui.fields[k];
  draw(); scrollTo(0, 0); $("#app").focus({ preventScroll: true });
},
async reflect(form) {
  const row = { user_id: user.id, period_start: form.dataset.v, updated_at: new Date().toISOString() }, v = new FormData(form);
  REFLECT.forEach(([k]) => row[k] = v.get(k).trim());
  const { error } = preview ? {} : await db.from("client_progress_reflections").upsert(row, { onConflict: "user_id,period_start" });
  if (error) throw error;
  me.reflections = [...me.reflections.filter(x => x.period_start !== row.period_start), row]; $("#m-" + form.dataset.v).textContent = "Saved. Thank you, I’ll read it.";
}
};

/* ---------- reading the data ---------- */
async function load() {
  const own = (table, columns) => db.from(table).select(columns).eq("user_id", user.id);
  const need = async q => { const { data, error } = await q; if (error) throw error; return data; };
  // These can fail on their own without stopping the page.
  const maybe = (q, other) => need(q).catch(error => { console.error("Could not load part of the space:", error?.message || error); return other; });
  const [coaching, bought, formRows, ready, schedule] = await Promise.all([
    need(db.rpc("has_coaching")),
    need(own("client_purchases", "id,product_key,payment_status,created_at").order("created_at", { ascending: false })),
    need(own("client_onboarding", "id,purchase_id,submitted_at").order("submitted_at", { ascending: false })),
    need(own("client_programme_readiness", "purchase_id,is_ready")),
    need(own("client_programme_schedules", "programme_start_date").maybeSingle())
  ]);
  const none = Promise.resolve(null), start = schedule?.programme_start_date || "";
  const [workouts, checkins, reviewRows, reflections, wins, noteRow, content, recipes] = await Promise.all([
    maybe(own("client_workouts", "session_name,finished_at,sets").order("finished_at", { ascending: false }).limit(200), []),
    maybe(own("client_checkins", "week_start,energy,mood,confidence,consistency,wins,support_needed,coach_feedback").order("week_start", { ascending: false }).limit(12), []),
    maybe(own("client_progress_reviews", "period_start,period_end,progress_summary,wins,challenges,next_goals,coach_feedback").order("period_start", { ascending: false }).limit(12), []),
    maybe(own("client_progress_reflections", "period_start,what_went_well,proud_of,challenging,next_focus"), []),
    coaching ? maybe(own("client_wins", "id,win,created_at").order("created_at"), null) : none,
    coaching ? maybe(own("client_notes", "note").maybeSingle(), null) : none,
    coaching ? maybe(db.from("client_content").select("key,body"), null) : none,
    coaching ? readRecipes(maybe) : none
  ]);
  const paid = bought.filter(p => ["paid", "active"].includes(p.payment_status)), open = new Set(ready.filter(r => r.is_ready).map(r => r.purchase_id));
  const readyForm = formRows.find(f => open.has(f.purchase_id)), old = me;
  me = {
    coaching: !!coaching, hadCoaching: !coaching && paid.concat(bought).some(p => COACHING.test(p.product_key)) && !!readyForm,
    sixMonth: paid.some(p => p.product_key === "coaching_6_month" && p.payment_status === "active"),
    // Matched to the newest plan they've paid for, since a client may have older ones.
    todo: !!paid[0] && !formRows.some(f => f.purchase_id === paid[0].id), form: !!formRows.length, ready: !!readyForm, start,
    workouts: workouts.reverse(), checkins, reviews: reviewRows.filter(r => !start || r.period_start >= start), reflections,
    wins, note: noteRow?.note || "", content: content && Object.fromEntries(content.map(c => [c.key, c.body])), recipes,
    name: old?.name || "", programme: old?.programme || null, sheet: old?.sheet || "", finding: !!readyForm
  };
  // The phone workout page keeps a copy, so the next session can show straight away.
  try { const kept = JSON.parse(localStorage.getItem("reframe-workout-" + user.id)); if (readyForm && kept?.info?.onboarding_id === readyForm.id) { me.programme ||= kept.info.programme; me.name ||= kept.info.first_name; } if (kept?.waiting?.length) me.workouts.push(...kept.waiting); } catch { /* Nothing kept. */ }
  if (me.name === "Client") me.name = "";
  loadedAt = Date.now();
  if (readyForm) findProgramme(readyForm.id);
}
async function readRecipes(maybe) {
  const rows = await maybe(db.from("recipes").select("id,title,description,category,ingredients,instructions,image_url,prep_minutes,cook_minutes,calories,protein,carbohydrates,fat,tags,allergens,swap").eq("is_published", true).order("created_at", { ascending: false }), null);
  const paths = (rows || []).map(r => r.image_url).filter(Boolean);
  if (paths.length) { const signed = await maybe(db.storage.from("client-resources").createSignedUrls(paths, 14400), []); const by = new Map(signed.map(s => [s.path, s.signedUrl])); rows.forEach(r => r.photo = by.get(r.image_url)); }
  return rows;
}
async function findProgramme(id) {
  const ask = async action => { const { data, error } = await db.functions.invoke("google-drive-oauth", { body: { action, onboarding_id: id } }); if (error) throw error; return data; };
  const mine = me, [programme, copy] = await Promise.allSettled([ask("get-client-programme"), ask("get-client-copy")]);
  if (mine !== me) return;
  if (programme.value) { me.programme = programme.value.programme; me.name = programme.value.first_name === "Client" ? "" : programme.value.first_name || me.name; }
  if (copy.value) me.sheet = copy.value.copy?.drive_file_url || "";
  me.lost = programme.status === "rejected" && copy.status === "rejected"; me.finding = false;
  if (["today", "train", "simple"].includes(shown)) redraw();
}
const refresh = () => busy ||= load().then(() => redraw()).catch(error => console.error("Could not refresh:", error?.message || error)).finally(() => busy = null);
const previewData = async () => { // For Estelle: real recipes and words, a made-up client.
  const [recipes, content] = await Promise.all([readRecipes(async (q, other) => { const { data, error } = await q; return error ? other : data; }), db.from("client_content").select("key,body")]);
  const ago = n => new Date(Date.now() - n * 864e5), mon = k => { const d = monday(); d.setDate(d.getDate() - 7 * k); return local(d); };
  const ex = (name, a) => ({ name, exercises: a.map(n => ({ name: n })) }), done = (n, session_name, kg) => ({ session_name, finished_at: ago(n).toISOString(), sets: Object.entries(kg).map(([performed_as, k]) => ({ performed_as, kg: k })) });
  return { coaching: true, form: true, ready: true, start: mon(3), name: "Maya", sheet: "", reviews: [], reflections: [], recipes, content: content.data && Object.fromEntries(content.data.map(c => [c.key, c.body])),
    note: "This is where a note from you shows. If you haven’t written one, there’s no box.",
    programme: { time: "about 45 minutes", sessions: [ex("lower body 1", ["Hip thrust", "Leg press", "Seated hamstring curl", "Calf raise"]), ex("upper body", ["Machine shoulder press", "Seated cable row", "Lat pulldown"]), ex("lower body 2", ["RDL", "Goblet squat", "Leg extension"])] },
    workouts: [done(18, "lower body 1", { "Hip thrust": 40, "Leg press": 60 }), done(9, "lower body 1", { "Hip thrust": 42.5, "Leg press": 65 }), done(1, "lower body 2", { "Hip thrust": 45, "Leg press": 70 })],
    checkins: [[1, 4], [2, 3], [3, 2]].map(([k, energy], i) => ({ week_start: mon(k), energy, mood: 4, confidence: 3, consistency: 4, wins: "Went on my own for the first time", support_needed: "", coach_feedback: i ? "Going on your own is huge. Well done!" : "" })),
    wins: ["Took the stairs without thinking about it", "Asked someone how a machine worked", "Slept through the night"].map((win, i) => ({ id: "w" + i, win })) };
};

document.addEventListener("click", e => { const b = e.target.closest("[data-do]"); if (b) act[b.dataset.do](b.dataset.v); else if (e.target === $("#pop")) $("#pop").close(); });
document.addEventListener("change", e => { const i = e.target.dataset?.item; if (i !== undefined) { ui.list[i].done = e.target.checked; keepList(); } });
document.addEventListener("input", e => { const t = e.target; if (t.type === "radio") ui.fields["r:" + t.name] = t.value; else if (t.id && t.type !== "checkbox") ui.fields[t.id] = t.value; });
document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches?.("#win,#add")) { e.preventDefault(); act[e.target.id](); } });
document.addEventListener("toggle", e => { if (e.target.id) ui.open[e.target.id] = e.target.open; }, true);
document.addEventListener("submit", async e => {
  const f = e.target, kind = f.dataset.form; if (!kind) return; e.preventDefault();
  const b = f.querySelector("button"); b.disabled = true;
  try { await forms[kind](f); } catch (error) { console.error("Could not save:", error?.message || error); $("#m-" + (f.dataset.v || kind)).textContent = wrong; } finally { b.disabled = false; }
});
addEventListener("hashchange", () => { if (!me) return; if ($("#pop").open) $("#pop").close(); draw(); scrollTo(0, 0); $("#app").focus({ preventScroll: true }); });
// Coming back to an open page picks up a new note, reply or workout.
const back = () => { if (me && !preview && document.visibilityState === "visible" && Date.now() - loadedAt > 60000 && !$("#pop").open) refresh(); };
document.addEventListener("visibilitychange", back);
addEventListener("pageshow", e => { if (e.persisted) { loadedAt = 0; back(); } });

(async () => {
  try {
    db = window.supabase.createClient(window.REFRAME_SUPABASE_CONFIG.url, window.REFRAME_SUPABASE_CONFIG.publishableKey);
    const { data: { session } } = await db.auth.getSession();
    if (!session) return location.replace("client-hub.html");
    user = session.user;
    const [access, admin] = await Promise.all([db.from("client_access").select("status").eq("user_id", user.id).maybeSingle(), db.from("admin_users").select("user_id").eq("user_id", user.id).maybeSingle()]);
    if (access.error) throw access.error;
    if (access.data?.status !== "active") return location.replace("client-hub.html"); // It explains, and signs them out.
    preview = !!admin.data; $("#previewBanner").hidden = !preview;
    try { ui.list = JSON.parse(localStorage.getItem(listKey())) || []; } catch { /* Start fresh. */ }
    if (preview) me = await previewData(); else await load();
    draw();
  } catch (error) {
    console.error("Could not open the client space:", error?.message || error);
    $("#app").innerHTML = `<h1 style="margin-top:20px">that didn’t load</h1><p style="margin:14px 0 20px">Please check your signal and try again. If it keeps happening, email me at <a href="mailto:${EMAIL}">${EMAIL}</a>.</p><button type="button" class="main" data-do="retry">Try again</button>`;
  }
})();
})();
