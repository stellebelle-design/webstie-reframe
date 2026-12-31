/* Admin: the workouts a client has saved on their phone (workout.html), shown with their programme.
   Loaded only when Estelle opens that client. With a userId (their own page), it shows everything they've ever saved. */
window.adminClientWorkouts = (onboardingId, row, userId) => {
  const db = window.reframeSupabaseClient;
  const el = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text) node.textContent = text; return node; };
  const box = el("div", "admin-workouts"), title = el("h4", null, "Their workouts"), list = el("div"), actions = el("div", "admin-actions");
  const preview = el("a", "admin-row-button", "See their phone version");
  preview.href = "workout.html?preview=" + encodeURIComponent(onboardingId); preview.target = "_blank"; preview.rel = "noopener";
  const more = el("button", "admin-row-button", "Show older workouts"); more.type = "button"; more.hidden = true;
  actions.append(preview, more); if (!userId) box.append(title);
  box.append(list, actions);
  let limit = 5, loaded = false;
  const setText = s => (s.kg == null ? "" : s.kg + " kg") + (s.reps == null ? (s.kg == null ? "done" : "") : (s.kg == null ? s.reps + " reps" : " × " + s.reps));
  async function load() {
    more.disabled = true;
    const { data, error } = await db.from("client_workouts").select("id,session_name,finished_at,note,sets").eq(userId ? "user_id" : "onboarding_id", userId || onboardingId).order("finished_at", { ascending: false }).limit(limit + 1);
    more.disabled = false;
    if (error) { console.error("Could not load a client's workouts:", error); list.replaceChildren(el("p", "admin-status", "Their workouts couldn’t load just now.")); return; }
    loaded = true; more.hidden = data.length <= limit;
    if (!data.length) { list.replaceChildren(el("p", "admin-status", "Nothing saved yet. Each workout shows here once they finish it on their phone.")); return; }
    list.replaceChildren(...data.slice(0, limit).map(workout => {
      const item = el("details", "admin-workout"), summary = el("summary"), date = new Date(workout.finished_at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
      summary.append(el("strong", null, workout.session_name), el("small", null, date + (workout.note ? " · left a note" : "")));
      item.append(summary);
      if (workout.note) item.append(el("p", "admin-workout-note", "“" + workout.note + "”"));
      const exercises = new Map();
      for (const set of workout.sets) { const name = set.performed_as + (set.performed_as === set.exercise ? "" : " (instead of " + set.exercise + ")"); exercises.set(name, [...(exercises.get(name) || []), setText(set)]); }
      for (const [name, sets] of exercises) { const line = el("p"); line.append(el("strong", null, name + ": "), sets.join(", ")); item.append(line); }
      return item;
    }));
  }
  more.addEventListener("click", () => { limit += 10; load(); });
  if (userId) load(); else row.addEventListener("toggle", () => { if (row.open && !loaded) load(); });
  return box;
};
