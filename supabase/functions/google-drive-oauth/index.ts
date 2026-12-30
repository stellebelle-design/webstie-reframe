import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("PROJECT_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("PROJECT_SERVICE_ROLE_KEY")!;
const GOOGLE_CLIENT_ID = Deno.env.get("GOOGLE_DRIVE_CLIENT_ID")!;
const GOOGLE_CLIENT_SECRET = Deno.env.get("GOOGLE_DRIVE_CLIENT_SECRET")!;
const GOOGLE_PICKER_API_KEY = Deno.env.get("GOOGLE_PICKER_API_KEY")!;
const GOOGLE_CLOUD_PROJECT_NUMBER = Deno.env.get("GOOGLE_CLOUD_PROJECT_NUMBER")!;
const REDIRECT_URI = "https://mzzujnceyspsvlbllzst.supabase.co/functions/v1/google-drive-oauth";
const APP_RETURN_URL = "https://www.reframelifecoaching.co.uk/client-hub.html";
const MASTER_SPREADSHEET_ID = "1Llt5o78wC7RX1fzu-HpWRMqLf7yU9N16NqfoI2W-gL8";
// The live website and the preview both use this function.
const allowedOrigins = ["https://www.reframelifecoaching.co.uk", "https://stellebelle-design.github.io"];
const cors = {
  "Access-Control-Allow-Origin": allowedOrigins[0],
  "Vary": "Origin",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(message: string, status = 400) {
  return new Response(message, { status, headers: { ...cors, "Content-Type": "text/plain; charset=utf-8" } });
}
function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

// A working Google access token, or null if Google Drive needs connecting again.
// deno-lint-ignore no-explicit-any
async function googleAccessToken(admin: any): Promise<string | null> {
  const { data: connection, error } = await admin.from("google_drive_connections")
    .select("refresh_token,access_token,access_token_expires_at").eq("id", 1).maybeSingle();
  if (error || !connection?.refresh_token) return null;
  const expiresAt = connection.access_token_expires_at ? new Date(connection.access_token_expires_at).getTime() : 0;
  if (connection.access_token && expiresAt >= Date.now() + 60000) return connection.access_token;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID, client_secret: GOOGLE_CLIENT_SECRET,
      refresh_token: connection.refresh_token, grant_type: "refresh_token",
    }),
  });
  const tokens = await response.json();
  if (!response.ok || !tokens.access_token) {
    console.error("Google access-token refresh failed:", tokens.error || response.status);
    return null;
  }
  await admin.from("google_drive_connections").update({
    access_token: tokens.access_token,
    access_token_expires_at: new Date(Date.now() + Number(tokens.expires_in || 3600) * 1000).toISOString(),
  }).eq("id", 1);
  return tokens.access_token;
}

// Turns a client's "Programme" tab into plain data for the phone screens (workout.html, or a later app).
// Columns are found by their headings, so rows and sessions can be added or removed freely.
function readProgramme(rows: unknown[][]) {
  const cell = (row: number, column: number) => column < 0 ? "" : String(rows[row]?.[column] ?? "").replace(/\s+/g, " ").trim();
  const label = (row: number) => cell(row, 1).toLowerCase();
  const find = (text: string) => rows.findIndex((_, row) => label(row) === text);
  const beside = (text: string) => { const row = find(text); return row < 0 ? "" : cell(row, 2); };
  const headers = rows.map((_, row) => row).filter((row) => label(row) === "exercise");
  // A session's name is the last thing written above its headings.
  const nameRow = headers.map((row) => { let above = row - 1; while (above >= 0 && !cell(above, 1)) above--; return above; });
  const between = (from: number, to: number) => {
    const lines: string[] = [];
    if (from >= 0) for (let row = from + 1; row < to; row++) if (cell(row, 1)) lines.push(cell(row, 1));
    return lines;
  };
  const sessions = headers.map((header, index) => {
    const column = (start: string) => (rows[header] || []).findIndex((value) => String(value ?? "").trim().toLowerCase().startsWith(start));
    const at = { sets: column("sets"), reps: column("reps"), rest: column("rest"), how: column("how"), swap: column("if you need") };
    const exercises = [];
    for (let row = header + 1; row < (nameRow[index + 1] ?? rows.length); row++) {
      const name = cell(row, 1);
      if (!name || name.includes("@")) continue; // An empty row, or the contact line at the bottom.
      const counts = (cell(row, at.sets).match(/\d+/g) || []).map(Number);
      const rest = cell(row, at.rest);
      const swap = cell(row, at.swap);
      const swaps = readSwaps(swap);
      exercises.push({
        name: name.slice(0, 120), sets: Math.min(Math.max(...counts, 1), 12), reps: cell(row, at.reps).slice(0, 60),
        rest: rest.slice(0, 60), rest_seconds: readRest(rest), how: cell(row, at.how).slice(0, 2000),
        swaps, swap_note: swaps.length ? "" : swap.slice(0, 1000),
      });
    }
    return { name: cell(nameRow[index], 1).slice(0, 80) || "Session " + (index + 1), exercises };
  }).filter((session) => session.exercises.length);
  const start = find("before you start");
  const week = find("your week");
  return {
    aim: beside("aim"), time: beside("time"), equipment: beside("equipment"),
    week: between(week, start > week ? start : nameRow[0] ?? rows.length),
    // Weights are saved on the phone screens, so the spreadsheet's weight log tip isn't needed there.
    notes: between(start, nameRow[0] ?? rows.length).filter((line) => !/weight log/i.test(line)),
    sessions,
  };
}
// "~3 min", "2 to 3 min", "90 sec", "1 min 30" or "1:30" as seconds. 0 means no timer.
function readRest(text: string): number {
  const value = text.toLowerCase().replace(/,/g, ".");
  const clock = value.match(/(\d+):(\d{2})/);
  const minutes = value.match(/(\d+(?:\.\d+)?)\s*(?:(?:-|–|to)\s*\d+(?:\.\d+)?\s*)?m/);
  const seconds = value.match(/(\d+)\s*(?:(?:-|–|to)\s*\d+\s*)?s/) || (minutes && value.match(/m[a-z]*\s*(\d+)/));
  const plain = value.match(/\d+(?:\.\d+)?/);
  let total = 0;
  if (clock) total = Number(clock[1]) * 60 + Number(clock[2]);
  else if (minutes || seconds) total = Number(minutes?.[1] || 0) * 60 + Number(seconds?.[1] || 0);
  else if (plain) total = Number(plain[0]) * (Number(plain[0]) < 10 ? 60 : 1);
  return Math.min(Math.round(total), 1200);
}
// A list of swaps becomes one button each. Anything written as a sentence is kept whole, as a note.
function readSwaps(text: string): string[] {
  const parts = text.split(/[,;\n]|\.\s|\s+or\s+/i).map((part) => part.replace(/^(or|and)\s+/i, "").replace(/\.$/, "").trim()).filter(Boolean);
  const isList = !/^(if|you|use|try|do|just|any)\b/i.test(text) && parts.length <= 8 && parts.every((part) => part.length <= 45 && part.split(" ").length <= 6);
  return isList ? parts : [];
}

Deno.serve(async (req) => {
  const response = await handle(req);
  const origin = req.headers.get("Origin") || "";
  if (req.method === "GET" || !allowedOrigins.includes(origin)) return response;
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", origin);
  return new Response(response.body, { status: response.status, headers });
});

async function handle(req: Request): Promise<Response> {
  let diagnosticStage = "request-start";
  try {
  diagnosticStage = "request-method";
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  diagnosticStage = "configuration-check";
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
    return reply("Google Drive connection is not configured yet.", 503);
  }
  diagnosticStage = "supabase-client-initialisation";
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (req.method === "POST") {
    const authHeader = req.headers.get("Authorization") || "";
    const jwt = authHeader.replace(/^Bearer\s+/i, "");
    if (!jwt) return reply("Sign-in required.", 401);
    diagnosticStage = "verify-signed-in-user";
    const { data: userData, error: userError } = await admin.auth.getUser(jwt);
    if (userError || !userData.user) return reply("Sign-in required.", 401);
    let body: { action?: string; onboarding_id?: string; share?: boolean; link?: boolean } = {};
    try { body = await req.json(); } catch { /* OAuth start may send an empty body. */ }

    // For the client themselves, once their programme is shared, or for Estelle.
    if (body.action === "get-client-copy" || body.action === "get-client-programme") {
      const onboardingId = typeof body.onboarding_id === "string" ? body.onboarding_id : "";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(onboardingId)) {
        return reply("A valid questionnaire reference is required.", 400);
      }
      const { data: submission, error: submissionError } = await admin.from("client_onboarding")
        .select("id,purchase_id,user_id,product_key").eq("id", onboardingId).maybeSingle();
      if (submissionError || !submission) return reply("The programme could not be found.", 404);
      const { data: adminRow } = await admin.from("admin_users")
        .select("user_id").eq("user_id", userData.user.id).maybeSingle();
      const isOwner = submission.user_id === userData.user.id;
      if (!isOwner && !adminRow) return reply("You do not have access to this programme.", 403);
      if (isOwner) {
        const { data: readiness, error: readinessError } = await admin.from("client_programme_readiness")
          .select("is_ready").eq("purchase_id", submission.purchase_id).eq("user_id", userData.user.id).maybeSingle();
        if (readinessError || !readiness?.is_ready) return reply("Your programme is not available yet.", 403);
      }
      const { data: copy, error: copyError } = await admin.from("client_programme_copies")
        .select("drive_file_url,spreadsheet_name,drive_file_id,client_name").eq("onboarding_id", onboardingId).maybeSingle();
      if (copyError) return reply("Could not load the programme link.", 500);
      if (body.action === "get-client-programme") {
        diagnosticStage = "read-client-programme";
        if (!copy?.drive_file_id) return json({ programme: null });
        const accessToken = await googleAccessToken(admin);
        if (!accessToken) return reply("Google access needs reconnecting. Please reconnect Google Drive in Settings.", 503);
        const sheetResponse = await fetch("https://sheets.googleapis.com/v4/spreadsheets/" + copy.drive_file_id + "/values/" + encodeURIComponent("'Programme'!A1:J300"), {
          headers: { Authorization: "Bearer " + accessToken },
        });
        const sheet = await sheetResponse.json().catch(() => ({}));
        if (!sheetResponse.ok) {
          console.error("Could not read a client's programme:", sheetResponse.status, sheet.error?.status);
          return reply("The programme spreadsheet could not be read just now.", 502);
        }
        return json({
          onboarding_id: submission.id, product_key: submission.product_key,
          first_name: String(copy.client_name || "").trim().split(/\s+/)[0],
          programme: readProgramme(sheet.values || []),
        });
      }
      if (copy) { delete copy.drive_file_id; delete copy.client_name; }
      return json({ copy: copy || null });
    }

    diagnosticStage = "verify-admin-access";
    const { data: adminRow, error: adminError } = await admin.from("admin_users")
      .select("user_id").eq("user_id", userData.user.id).maybeSingle();
    if (adminError || !adminRow) return reply("Administrator access required.", 403);

    if (body.action === "calendar-connect-start") {
      diagnosticStage = "create-oauth-state";
      const state = crypto.randomUUID() + crypto.randomUUID();
      const { error: stateError } = await admin.from("google_drive_oauth_states").insert({
        state, user_id: userData.user.id, expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      });
      if (stateError) {
        console.error("Calendar OAuth state insert failed:", { code: stateError.code, message: stateError.message, details: stateError.details, hint: stateError.hint });
        return reply("Could not start the secure Google Calendar connection (database step failed).", 500);
      }
      diagnosticStage = "build-google-authorisation-url";
      const params = new URLSearchParams({
        client_id: GOOGLE_CLIENT_ID, redirect_uri: REDIRECT_URI, response_type: "code",
        scope: "https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/calendar.app.created",
        access_type: "offline", prompt: "select_account consent", include_granted_scopes: "true", state,
      });
      return json({ authorization_url: "https://accounts.google.com/o/oauth2/v2/auth?" + params.toString() });
    }

    if (body.action === "calendar-status") {
      const [{ data: connection, error: connectionError }, { data: calendar, error: calendarError }] = await Promise.all([
        admin.from("google_drive_connections").select("scope,connected_at").eq("id", 1).maybeSingle(),
        admin.from("google_calendar_sync_state").select("calendar_id,calendar_name,last_synced_at").eq("id", 1).maybeSingle(),
      ]);
      if (connectionError || calendarError) return reply("Could not check Google Calendar connection.", 500);
      const hasScope = (connection?.scope || "").split(/\s+/).includes("https://www.googleapis.com/auth/calendar.app.created");
      return json({ connected: !!connection?.connected_at && hasScope, calendarName: calendar?.calendar_name || "Reframe Life Coaching", lastSyncedAt: calendar?.last_synced_at || null });
    }

    if (body.action === "sync-coaching-calendar") {
      diagnosticStage = "calendar-sync-load-google-connection";
      const { data: connection, error: connectionError } = await admin.from("google_drive_connections")
        .select("refresh_token,access_token,access_token_expires_at,scope").eq("id", 1).maybeSingle();
      if (connectionError || !connection?.refresh_token) return reply("Connect Google first.", 409);
      if (!(connection.scope || "").split(/\s+/).includes("https://www.googleapis.com/auth/calendar.app.created")) {
        return reply("Please connect Google Calendar and approve calendar access first.", 409);
      }
      diagnosticStage = "calendar-sync-refresh-google-token";
      let accessToken = connection.access_token;
      const expiresAt = connection.access_token_expires_at ? new Date(connection.access_token_expires_at).getTime() : 0;
      if (!accessToken || expiresAt < Date.now() + 60000) {
        const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ client_id: GOOGLE_CLIENT_ID, client_secret: GOOGLE_CLIENT_SECRET, refresh_token: connection.refresh_token, grant_type: "refresh_token" }),
        });
        const tokens = await tokenResponse.json();
        if (!tokenResponse.ok || !tokens.access_token) return reply("Google access needs reconnecting. Please connect Google Calendar again.", 401);
        accessToken = tokens.access_token;
        await admin.from("google_drive_connections").update({
          access_token: accessToken,
          access_token_expires_at: new Date(Date.now() + Number(tokens.expires_in || 3600) * 1000).toISOString(),
          scope: tokens.scope || connection.scope,
        }).eq("id", 1);
      }
      diagnosticStage = "calendar-sync-load-calendar-settings";
      const googleHeaders = { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" };
      const { data: calendarState, error: calendarStateError } = await admin.from("google_calendar_sync_state")
        .select("calendar_id,calendar_name").eq("id", 1).maybeSingle();
      if (calendarStateError) return reply("Could not read the Reframe Life calendar settings.", 500);
      let calendarId = calendarState?.calendar_id || "";
      if (!calendarId) {
        diagnosticStage = "calendar-sync-create-calendar";
        const createResponse = await fetch("https://www.googleapis.com/calendar/v3/calendars", {
          method: "POST", headers: googleHeaders,
          body: JSON.stringify({ summary: "Reframe Life Coaching", description: "A separate calendar for coaching dates managed by Reframe Life." }),
        });
        const created = await createResponse.json();
        if (!createResponse.ok || !created.id) {
          console.error("Google Calendar API failure:", { phase: "create-calendar", httpStatus: createResponse.status, googleStatus: created.error?.status, googleCode: created.error?.code, googleMessage: created.error?.message, googleReasons: created.error?.errors?.map((item: { reason?: string }) => item.reason) });
          return reply("Google could not create the separate Reframe Life Coaching calendar (Google HTTP " + createResponse.status + "). Check the function logs for the safe diagnostic details.", 502);
        }
        calendarId = created.id;
        const { error: saveCalendarError } = await admin.from("google_calendar_sync_state").upsert({
          id: 1, calendar_id: calendarId, calendar_name: "Reframe Life Coaching", connected_at: new Date().toISOString(),
        }, { onConflict: "id" });
        if (saveCalendarError) return reply("The Google calendar was created, but Reframe Life could not save its connection.", 500);
      }

      diagnosticStage = "calendar-sync-load-client-dates";
      const { data: purchases, error: purchasesError } = await admin.from("client_purchases")
        .select("user_id,product_key,payment_status").in("product_key", ["coaching_4_week","coaching_8_week","coaching_12_week","coaching_6_month"])
        .eq("payment_status", "active");
      const { data: schedules, error: schedulesError } = await admin.from("client_programme_schedules")
        .select("user_id,programme_start_date");
      if (purchasesError || schedulesError) return reply("Could not load active client programme dates.", 500);
      const products: Record<string, { days?: number; months?: number }> = {
        coaching_4_week: { days: 28 }, coaching_8_week: { days: 56 },
        coaching_12_week: { days: 84 }, coaching_6_month: { months: 6 },
      };
      const scheduleMap = new Map((schedules || []).map((row: { user_id: string; programme_start_date: string }) => [row.user_id, row.programme_start_date]));
      const latestPurchases = new Map<string, { product_key: string }>();
      (purchases || []).forEach((row: { user_id: string; product_key: string }) => { if (row.user_id && !latestPurchases.has(row.user_id)) latestPurchases.set(row.user_id, row); });
      const isoPlus = (date: string, days: number) => { const d = new Date(date + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
      const isoMonths = (date: string, months: number) => { const d = new Date(date + "T12:00:00Z"), day = d.getUTCDate(); d.setUTCMonth(d.getUTCMonth() + months); if (d.getUTCDate() < day) d.setUTCDate(0); return d.toISOString().slice(0, 10); };
      const desired: Array<{ key: string; summary: string; description: string; date: string }> = [];
      for (const [userId, purchase] of latestPurchases) {
        const start = scheduleMap.get(userId);
        if (!start) continue;
        const product = products[purchase.product_key];
        if (!product) continue;
        const endDate = product.months ? isoMonths(start, product.months) : isoPlus(start, product.days || 0);
        const { data: authUser } = await admin.auth.admin.getUserById(userId);
        const metadata = authUser?.user?.user_metadata || {};
        const fullName = metadata.full_name || metadata.name || metadata.display_name || "Client";
        const clientName = typeof fullName === "string" ? fullName.trim() : "Client";
        const add = (type: string, label: string, date: string, suffix = "") => desired.push({
          key: userId + ":" + type + suffix, summary: clientName + " · " + label,
          description: "Reframe Life coaching date for " + clientName + ". Managed from the Reframe Life admin workspace.",
          date,
        });
        add("start", "Programme starts", start);
        const first = new Date(start + "T12:00:00Z"); first.setUTCDate(first.getUTCDate() + 27);
        while (first.getUTCDay() !== 0) first.setUTCDate(first.getUTCDate() + 1);
        let milestone = first.toISOString().slice(0, 10), count = 0;
        while (milestone <= endDate && count < 8) { add("review", "Four-week review", milestone, ":" + count); milestone = isoPlus(milestone, 28); count++; }
        add("end", "Estimated programme end", endDate);
      }
      diagnosticStage = "calendar-sync-load-event-map";
      const { data: existingMaps, error: mapError } = await admin.from("google_calendar_event_map").select("event_key,google_event_id");
      if (mapError) return reply("Could not load the event sync records.", 500);
      const existingMap = new Map((existingMaps || []).map((row: { event_key: string; google_event_id: string }) => [row.event_key, row.google_event_id]));
      const wantedKeys = new Set(desired.map(item => item.key));
      let synced = 0;
      for (const item of desired) {
        diagnosticStage = "calendar-sync-upsert-event";
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(item.key));
        const eventId = Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, "0")).join("");
        const eventBody = {
          id: eventId, summary: item.summary, description: item.description,
          start: { date: item.date }, end: { date: isoPlus(item.date, 1) },
          extendedProperties: { private: { reframeLifeManaged: "true", reframeLifeKey: item.key } },
        };
        const oldId = existingMap.get(item.key);
        const endpoint = "https://www.googleapis.com/calendar/v3/calendars/" + encodeURIComponent(calendarId) + "/events";
        const response = await fetch(endpoint + (oldId ? "/" + oldId : ""), {
          method: oldId ? "PATCH" : "POST", headers: googleHeaders, body: JSON.stringify(eventBody),
        });
        const result = await response.json();
        if (!response.ok) {
          console.error("Google Calendar API failure:", { phase: "upsert-event", httpStatus: response.status, googleStatus: result.error?.status, googleCode: result.error?.code, googleMessage: result.error?.message, googleReasons: result.error?.errors?.map((entry: { reason?: string }) => entry.reason) });
          return reply("Google Calendar could not sync a coaching event (Google HTTP " + response.status + "). Check the function logs for the safe diagnostic details.", 502);
        }
        await admin.from("google_calendar_event_map").upsert({ event_key: item.key, google_event_id: result.id || eventId, updated_at: new Date().toISOString() }, { onConflict: "event_key" });
        synced++;
      }
      diagnosticStage = "calendar-sync-remove-obsolete-events";
      for (const row of existingMaps || []) {
        if (wantedKeys.has(row.event_key)) continue;
        await fetch("https://www.googleapis.com/calendar/v3/calendars/" + encodeURIComponent(calendarId) + "/events/" + row.google_event_id, { method: "DELETE", headers: googleHeaders });
        await admin.from("google_calendar_event_map").delete().eq("event_key", row.event_key);
      }
      diagnosticStage = "calendar-sync-save-completion";
      const { error: completionError } = await admin.from("google_calendar_sync_state").update({ last_synced_at: new Date().toISOString() }).eq("id", 1);
      if (completionError) {
        console.error("Calendar sync completion save failed:", { code: completionError.code, message: completionError.message, details: completionError.details, hint: completionError.hint });
        return reply("Calendar events were synced, but Reframe Life could not save the sync time.", 500);
      }
      console.log("Calendar sync completed:", { synced });
      return json({ synced, calendarName: "Reframe Life Coaching" });
    }


    if (body.action === "get-client-copy") {
      const onboardingId = typeof body.onboarding_id === "string" ? body.onboarding_id : "";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(onboardingId)) {
        return reply("A valid questionnaire reference is required.", 400);
      }
      const { data: copy, error: copyError } = await admin.from("client_programme_copies")
        .select("drive_file_url,spreadsheet_name").eq("onboarding_id", onboardingId).maybeSingle();
      if (copyError) return reply("Could not load the client's programme link.", 500);
      return json({ copy: copy || null });
    }

    if (body.action === "create-client-copy") {
      const onboardingId = typeof body.onboarding_id === "string" ? body.onboarding_id : "";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(onboardingId)) {
        return reply("A valid questionnaire reference is required.", 400);
      }
      const { data: existing, error: existingError } = await admin.from("client_programme_copies")
        .select("drive_file_id,drive_file_url,spreadsheet_name,created_at").eq("onboarding_id", onboardingId).maybeSingle();
      if (existingError) return reply("Could not check whether this client already has a programme copy.", 500);
      const { data: submission, error: submissionError } = await admin.from("client_onboarding")
        .select("id,purchase_id,user_id,product_key,responses").eq("id", onboardingId).maybeSingle();
      if (submissionError || !submission) return reply("The client questionnaire could not be found.", 404);
      const { data: master, error: masterError } = await admin.from("google_drive_master_templates")
        .select("spreadsheet_id,spreadsheet_name").eq("id", 1).maybeSingle();
      if (masterError || !master?.spreadsheet_id) return reply("Please connect your master programme spreadsheet first.", 409);
      const { data: connection, error: connectionError } = await admin.from("google_drive_connections")
        .select("refresh_token,access_token,access_token_expires_at").eq("id", 1).maybeSingle();
      if (connectionError || !connection?.refresh_token) return reply("Connect Google Drive first.", 409);
      let accessToken = connection.access_token;
      const expiresAt = connection.access_token_expires_at ? new Date(connection.access_token_expires_at).getTime() : 0;
      if (!accessToken || expiresAt < Date.now() + 60000) {
        const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            client_id: GOOGLE_CLIENT_ID, client_secret: GOOGLE_CLIENT_SECRET,
            refresh_token: connection.refresh_token, grant_type: "refresh_token",
          }),
        });
        const tokens = await tokenResponse.json();
        if (!tokenResponse.ok || !tokens.access_token) {
          console.error("Google access-token refresh failed:", tokens.error || tokenResponse.status);
          return reply("Google access needs reconnecting. Please reconnect Google Drive.", 401);
        }
        accessToken = tokens.access_token;
        await admin.from("google_drive_connections").update({
          access_token: accessToken,
          access_token_expires_at: new Date(Date.now() + Number(tokens.expires_in || 3600) * 1000).toISOString(),
        }).eq("id", 1);
      }
      const { data: clientAuth, error: clientAuthError } = await admin.auth.admin.getUserById(submission.user_id);
      if (clientAuthError) console.error("Could not read client profile name:", clientAuthError);
      const metadata = clientAuth?.user?.user_metadata || {};
      const metadataName = metadata.full_name || metadata.name || metadata.display_name;
      const responseName = submission.responses?.name;
      const clientName = (typeof metadataName === "string" && metadataName.trim())
        ? metadataName.trim()
        : (typeof responseName === "string" && responseName.trim()) ? responseName.trim() : "Client";
      const safeName = clientName.replace(/[\\/:*?"<>|#%{}~&]/g, " ").replace(/\\s+/g, " ").trim().slice(0, 80) || "Client";
      const programmeName = "Reframe Life - " + safeName + " - Programme";
      let fileId = existing?.drive_file_id || "";
      let fileUrl = existing?.drive_file_url || "";
      let finalFileName = programmeName;

      if (fileId) {
        const renameResponse = await fetch("https://www.googleapis.com/drive/v3/files/" + fileId + "?fields=id,name,webViewLink", {
          method: "PATCH",
          headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
          body: JSON.stringify({ name: programmeName }),
        });
        const renamed = await renameResponse.json();
        if (!renameResponse.ok) return reply("The existing client spreadsheet could not be renamed: " + (renamed.error?.message || renameResponse.status), 500);
        finalFileName = renamed.name || programmeName;
        fileUrl = renamed.webViewLink || fileUrl;
      } else {
        const copyResponse = await fetch(
          "https://www.googleapis.com/drive/v3/files/" + master.spreadsheet_id + "/copy?fields=id,name,mimeType,webViewLink",
          {
            method: "POST",
            headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
            body: JSON.stringify({ name: programmeName }),
          },
        );
        const copied = await copyResponse.json();
        if (!copyResponse.ok || !copied.id) {
          const googleMessage = copied.error?.message || ("HTTP " + copyResponse.status);
          console.error("Google Drive copy failed:", copied.error?.code, googleMessage);
          if (copyResponse.status === 403) return reply("Google Drive could not copy the template. Please reconnect Google Drive and approve file access, then try again. Google said: " + googleMessage, 403);
          return reply("Google Drive could not create this client's programme copy: " + googleMessage, copyResponse.status || 500);
        }
        fileId = copied.id;
        fileUrl = copied.webViewLink || ("https://docs.google.com/spreadsheets/d/" + fileId + "/edit");
        finalFileName = copied.name || programmeName;
      }

      const nameCellResponse = await fetch(
        "https://sheets.googleapis.com/v4/spreadsheets/" + fileId + "/values/" + encodeURIComponent("'Programme'!B5") + "?valueInputOption=USER_ENTERED",
        {
          method: "PUT",
          headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
          body: JSON.stringify({ range: "'Programme'!B5", majorDimension: "ROWS", values: [[clientName]] }),
        },
      );
      const nameCellResult = await nameCellResponse.json();
      if (!nameCellResponse.ok) {
        console.error("Could not write client name into Programme!B5:", nameCellResult.error?.message || nameCellResponse.status);
        return reply("The spreadsheet was created, but the client name could not be added to Programme!B5: " + (nameCellResult.error?.message || nameCellResponse.status), 500);
      }

      if (!existing?.drive_file_id) {
        const { error: saveCopyError } = await admin.from("client_programme_copies").insert({
          onboarding_id: submission.id, user_id: submission.user_id, purchase_id: submission.purchase_id,
          product_key: submission.product_key, client_name: clientName, spreadsheet_name: finalFileName,
          drive_file_id: fileId, drive_file_url: fileUrl, created_by: userData.user.id,
        });
        if (saveCopyError) {
          console.error("Could not save client programme copy record:", saveCopyError);
          return reply("The spreadsheet copy was created, but its client link could not be saved. Please contact support before trying again.", 500);
        }
      } else {
        await admin.from("client_programme_copies").update({
          client_name: clientName, spreadsheet_name: finalFileName, drive_file_url: fileUrl,
        }).eq("onboarding_id", onboardingId);
      }
      return json({ created: !existing?.drive_file_id, existing: !!existing?.drive_file_id, file: { id: fileId, name: finalFileName, url: fileUrl } });
    }

    // Gives one client permission to open and fill in their own programme, or takes it away again.
    // Google emails them the link the first time. Only the client's sign-in email is ever used.
    // link: true also lets the link open without a Google sign-in, for clients who don't use Google.
    // "client-copy-access" only reports whether that is on.
    if (body.action === "share-client-copy" || body.action === "client-copy-access") {
      const checking = body.action === "client-copy-access";
      diagnosticStage = body.action;
      const onboardingId = typeof body.onboarding_id === "string" ? body.onboarding_id : "";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(onboardingId) ||
        (!checking && typeof body.share !== "boolean") || !["undefined", "boolean"].includes(typeof body.link)) {
        return reply("A valid questionnaire reference is required.", 400);
      }
      const { data: copy, error: copyError } = await admin.from("client_programme_copies")
        .select("drive_file_id,user_id,client_name,product_key").eq("onboarding_id", onboardingId).maybeSingle();
      if (copyError) return reply("Could not load the client's programme link.", 500);
      if (!copy?.drive_file_id) return json({ shared: false, link: false, reason: "no-copy" });
      const { data: clientAuth, error: clientAuthError } = await admin.auth.admin.getUserById(copy.user_id);
      const email = clientAuth?.user?.email;
      if (clientAuthError || !email) return reply("This client's email address could not be found.", 404);
      const accessToken = await googleAccessToken(admin);
      if (!accessToken) return reply("Google access needs reconnecting. Please reconnect Google Drive in Settings.", 401);

      const fileUrl = "https://www.googleapis.com/drive/v3/files/" + copy.drive_file_id;
      const headers = { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" };
      const listResponse = await fetch(fileUrl + "/permissions?pageSize=100&fields=permissions(id,type,role,emailAddress)", { headers });
      const listed = await listResponse.json();
      if (!listResponse.ok) {
        console.error("Could not read who can open a programme:", listResponse.status, listed.error?.errors?.[0]?.reason);
        return reply("Google couldn't open this client's spreadsheet. Check it hasn't been deleted from your Drive.", 502);
      }
      const openLinks = (listed.permissions || []).filter((item: { type?: string }) => item.type === "anyone");
      if (checking) return json({ link: openLinks.length > 0 });
      const current = (listed.permissions || []).find((item: { type?: string; emailAddress?: string }) =>
        item.type === "user" && item.emailAddress?.toLowerCase() === email.toLowerCase());

      const linkWanted = body.share && body.link === true;
      const lock = () => fetch(fileUrl + "?fields=id", { method: "PATCH", headers, body: JSON.stringify({ writersCanShare: false }) });
      // Stopping sharing always closes the link too. Sharing without saying either way leaves it alone.
      if (!body.share || body.link === false) {
        for (const item of openLinks) {
          const closed = await fetch(fileUrl + "/permissions/" + item.id, { method: "DELETE", headers });
          if (!closed.ok && closed.status !== 404) {
            console.error("Could not close a programme link:", closed.status);
            return reply("Google couldn't close the open link. Please try again.", 502);
          }
        }
      }
      // Open the link before Google emails it, so it works straight away.
      if (linkWanted && !openLinks.some((item: { role?: string }) => item.role === "writer")) {
        const locked = await lock();
        const opened = locked.ok ? await fetch(fileUrl + "/permissions?fields=id", {
          method: "POST", headers, body: JSON.stringify({ type: "anyone", role: "writer", allowFileDiscovery: false }),
        }) : locked;
        if (!opened.ok) {
          console.error("Could not open a programme link:", opened.status);
          return reply("Google couldn't make the link open without signing in. Please try again.", 502);
        }
      }

      let response: Response | null = null;
      if (!body.share) {
        if (current && current.role !== "owner") response = await fetch(fileUrl + "/permissions/" + current.id, { method: "DELETE", headers });
      } else if (!current) {
        // Clients fill in their weights, but only the owner should decide who else can see the sheet.
        const locked = await lock();
        if (!locked.ok) {
          console.error("Could not stop a programme being shared on:", locked.status);
          return reply("Google couldn't get this spreadsheet ready to share. Please try again.", 502);
        }
        const firstName = String(copy.client_name || "").trim().split(/\s+/)[0];
        const emailMessage = "Hi " + (firstName && firstName !== "Client" ? firstName : "there") + ",\n\n" +
          "Your programme is ready! It’s made to follow on your phone while you’re in the gym.\n\n" +
          "Open this on your phone and sign in to your client space:\nhttps://www.reframelifecoaching.co.uk/workout.html\n\n" +
          "How it works:\n" +
          "1. Tap “Start workout”. Your exercises are in order.\n" +
          "2. After each set, put in your weight and reps, then tap the tick. The rest timer starts by itself.\n" +
          "3. If a machine’s taken, tap “Need a swap?”. If you’ve forgotten how to do something, tap “How to do it”.\n" +
          "4. Tap “Finish workout” at the end to save it.\n\n" +
          "This guide shows you everything, with pictures:\nhttps://www.reframelifecoaching.co.uk/guides/how-to-use-your-programme" +
          (copy.product_key === "personalised_programme" ? "" : "-coaching") + ".pdf\n\n" +
          "Before your first session, read the “before you start” notes at home. The “Help” page shows you how to keep your workouts on your home screen.\n\n" +
          "If you’d like to see it on a laptop, you can open it as a spreadsheet from this email. " +
          (linkWanted ? "You don’t need a Google account. That link opens your programme for anyone who has it, so please keep it to yourself." : "") + "\n\n" +
          "If anything isn’t clear or won’t open, email me at estelleschwarz74@gmail.com.\n\nEstelle\nReframe Life Coaching";
        response = await fetch(fileUrl + "/permissions?" + new URLSearchParams({ sendNotificationEmail: "true", emailMessage, fields: "id" }), {
          method: "POST", headers, body: JSON.stringify({ type: "user", role: "writer", emailAddress: email }),
        });
      } else if (!["owner", "writer"].includes(current.role)) {
        response = await fetch(fileUrl + "/permissions/" + current.id + "?fields=id", { method: "PATCH", headers, body: JSON.stringify({ role: "writer" }) });
      }
      if (response && !response.ok) {
        const failure = await response.json().catch(() => ({}));
        console.error("Could not change who can open a programme:", response.status, failure.error?.errors?.[0]?.reason);
        return reply(body.share ? "Google couldn't give this client access. Please try again." : "Google couldn't remove this client's access. Please try again.", 502);
      }
      return json({
        shared: body.share, emailed: body.share && !current,
        link: linkWanted || (body.share && body.link === undefined && openLinks.length > 0),
      });
    }

    if (body.action === "master-status") {
      const { data: master, error } = await admin.from("google_drive_master_templates")
        .select("spreadsheet_id,spreadsheet_name,tab_names,connected_at").eq("id", 1).maybeSingle();
      if (error) return reply("Could not check the master spreadsheet.", 500);
      return json({ configured: !!master?.spreadsheet_id, master: master || null });
    }

    if (body.action === "set-master") {
      const { data: connection, error: connectionError } = await admin.from("google_drive_connections")
        .select("refresh_token,access_token,access_token_expires_at").eq("id", 1).maybeSingle();
      if (connectionError || !connection?.refresh_token) return reply("Connect Google Drive first.", 409);
      let accessToken = connection.access_token;
      const expiresAt = connection.access_token_expires_at ? new Date(connection.access_token_expires_at).getTime() : 0;
      if (!accessToken || expiresAt < Date.now() + 60000) {
        const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            client_id: GOOGLE_CLIENT_ID, client_secret: GOOGLE_CLIENT_SECRET,
            refresh_token: connection.refresh_token, grant_type: "refresh_token",
          }),
        });
        const tokens = await tokenResponse.json();
        if (!tokenResponse.ok || !tokens.access_token) {
          console.error("Google access-token refresh failed:", tokens.error || tokenResponse.status);
          return reply("Google access needs reconnecting. Please reconnect Google Drive.", 401);
        }
        accessToken = tokens.access_token;
        await admin.from("google_drive_connections").update({
          access_token: accessToken,
          access_token_expires_at: new Date(Date.now() + Number(tokens.expires_in || 3600) * 1000).toISOString(),
        }).eq("id", 1);
      }
      const sheetResponse = await fetch(
        "https://sheets.googleapis.com/v4/spreadsheets/" + MASTER_SPREADSHEET_ID +
        "?fields=spreadsheetId,properties(title),sheets.properties(title)",
        { headers: { Authorization: "Bearer " + accessToken } },
      );
      const sheet = await sheetResponse.json();
      if (!sheetResponse.ok || !sheet.spreadsheetId) {
        const googleMessage = sheet.error?.message || ("HTTP " + sheetResponse.status);
        console.error("Master spreadsheet verification failed:", sheet.error?.code, googleMessage, sheet.error?.status);
        return reply("Google Sheets API error (" + (sheet.error?.code || sheetResponse.status) + "): " + googleMessage, 403);
      }
      const tabNames = (sheet.sheets || []).map((item: { properties?: { title?: string } }) => item.properties?.title).filter(Boolean);
      const { error: saveError } = await admin.from("google_drive_master_templates").upsert({
        id: 1, spreadsheet_id: sheet.spreadsheetId, spreadsheet_name: sheet.properties?.title || "Master programme",
        tab_names: tabNames, connected_at: new Date().toISOString(),
      }, { onConflict: "id" });
      if (saveError) {
        console.error("Could not save master spreadsheet:", saveError);
        return reply("The master spreadsheet was verified, but Reframe Life could not save its details.", 500);
      }
      return json({ configured: true, master: { spreadsheet_id: sheet.spreadsheetId, spreadsheet_name: sheet.properties?.title || "Master programme", tab_names: tabNames } });
    }

    if (body.action === "connection-status") {
      const { data: connection, error } = await admin.from("google_drive_connections").select("connected_at").eq("id", 1).maybeSingle();
      if (error) return reply("Could not check Google Drive connection.", 500);
      return json({ connected: !!connection?.connected_at });
    }

    if (body.action === "picker-token") {
      if (!GOOGLE_PICKER_API_KEY || !GOOGLE_CLOUD_PROJECT_NUMBER) {
        return reply("Google Picker settings are not configured yet.", 503);
      }
      const { data: connection, error: connectionError } = await admin.from("google_drive_connections")
        .select("refresh_token,access_token,access_token_expires_at").eq("id", 1).maybeSingle();
      if (connectionError || !connection?.refresh_token) return reply("Connect Google Drive first.", 409);
      let accessToken = connection.access_token;
      const expiresAt = connection.access_token_expires_at ? new Date(connection.access_token_expires_at).getTime() : 0;
      if (!accessToken || expiresAt < Date.now() + 60000) {
        const response = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            client_id: GOOGLE_CLIENT_ID, client_secret: GOOGLE_CLIENT_SECRET,
            refresh_token: connection.refresh_token, grant_type: "refresh_token",
          }),
        });
        const tokens = await response.json();
        if (!response.ok || !tokens.access_token) {
          console.error("Google access-token refresh failed:", tokens.error || response.status);
          return reply("Google access needs reconnecting. Please reconnect Google Drive.", 401);
        }
        accessToken = tokens.access_token;
        await admin.from("google_drive_connections").update({
          access_token: accessToken,
          access_token_expires_at: new Date(Date.now() + Number(tokens.expires_in || 3600) * 1000).toISOString(),
        }).eq("id", 1);
      }
      return json({
        access_token: accessToken,
        developer_key: GOOGLE_PICKER_API_KEY,
        app_id: GOOGLE_CLOUD_PROJECT_NUMBER,
      });
    }

    const state = crypto.randomUUID() + crypto.randomUUID();
    const { error: stateError } = await admin.from("google_drive_oauth_states").insert({
      state, user_id: userData.user.id,
      expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    });
    if (stateError) {
      console.error("Could not create Google OAuth state:", stateError);
      return reply("Could not start the secure Google connection.", 500);
    }
    const params = new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID, redirect_uri: REDIRECT_URI, response_type: "code",
      scope: "https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/spreadsheets",
      access_type: "offline", prompt: "select_account consent", state,
    });
    return json({ authorization_url: "https://accounts.google.com/o/oauth2/v2/auth?" + params.toString() });
  }

  if (req.method === "GET") {
    const url = new URL(req.url);
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const googleError = url.searchParams.get("error");
    if (googleError) return Response.redirect(APP_RETURN_URL + "?google_drive=denied", 303);
    if (!code || !state) return reply("Missing Google authorisation details.");
    const { data: stateRow, error: stateError } = await admin.from("google_drive_oauth_states")
      .select("state,user_id,expires_at").eq("state", state).maybeSingle();
    if (stateError || !stateRow || new Date(stateRow.expires_at).getTime() < Date.now()) {
      return reply("This Google sign-in request has expired. Please try again.", 400);
    }
    await admin.from("google_drive_oauth_states").delete().eq("state", state);
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code, client_id: GOOGLE_CLIENT_ID, client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri: REDIRECT_URI, grant_type: "authorization_code",
      }),
    });
    const tokens = await tokenResponse.json();
    if (!tokenResponse.ok || !tokens.access_token) {
      console.error("Google token exchange failed:", tokens.error || tokenResponse.status);
      return reply("Google authorisation could not be completed. Please try again.", 400);
    }
    const { data: previous } = await admin.from("google_drive_connections")
      .select("refresh_token").eq("id", 1).maybeSingle();
    const refreshToken = tokens.refresh_token || previous?.refresh_token;
    if (!refreshToken) return reply("Google did not provide ongoing access. Please reconnect and approve access.", 400);
    const { error: saveError } = await admin.from("google_drive_connections").upsert({
      id: 1, connected_by: stateRow.user_id, refresh_token: refreshToken,
      access_token: tokens.access_token,
      access_token_expires_at: new Date(Date.now() + Number(tokens.expires_in || 3600) * 1000).toISOString(),
      scope: tokens.scope || "", connected_at: new Date().toISOString(),
    }, { onConflict: "id" });
    if (saveError) {
      console.error("Could not save Google connection:", saveError);
      return reply("Google connected, but Reframe Life could not save the connection.", 500);
    }
    const calendarApproved = (tokens.scope || "").split(/\s+/).includes("https://www.googleapis.com/auth/calendar.app.created");
    return Response.redirect(APP_RETURN_URL + (calendarApproved ? "?google_calendar=connected" : "?google_drive=connected"), 303);
  }
  return reply("Method not allowed.", 405);
  } catch (error) {
    const safeError = error instanceof Error
      ? { name: error.name, message: error.message }
      : { message: String(error) };
    console.error("google-drive-oauth unexpected failure:", { stage: diagnosticStage, ...safeError });
    return reply(`Google connection failed during ${diagnosticStage}. Please try again; the administrator can check the function logs for details.`, 500);
  }
}
