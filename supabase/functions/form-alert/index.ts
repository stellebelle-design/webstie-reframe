import { createClient } from "npm:@supabase/supabase-js@2";

// Emails Estelle when someone sends a form on the website.
//
// The database calls this for every new row in public.enquiries and
// public.plan_end_requests (supabase/migrations/20261229_form_alerts.sql), with only
// the table's name and the row's id. An email goes out only if that row really exists
// and has just arrived, so nobody can set off emails by calling this address.
// The email never contains the person's details, so those stay in Supabase.
//
// Secrets: RESEND_API_KEY and ALERT_EMAIL, plus PROJECT_URL and
// PROJECT_SERVICE_ROLE_KEY, which the other functions already use.
// Until a domain is verified in Resend, ALERT_EMAIL must be the address the
// Resend account was opened with.
const alerts: Record<string, { subject: string; text: string }> = {
  enquiries: {
    subject: "New Reframe Life enquiry",
    text: "Someone has filled in your “Tell me about you” form. You promise a reply within two working days.\n\nRead it in Applications in your admin hub: https://www.reframelifecoaching.co.uk/client-hub.html",
  },
  plan_end_requests: {
    subject: "Reply within 24 hours: someone has asked to end their plan",
    text: "Someone has used your “End my plan” form. You promise to confirm their end date by email within 24 hours.\n\nRead it in Supabase: Table Editor, then plan_end_requests.",
  },
};

const isId = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const body = await req.json().catch(() => null);
  const table = String(body?.table ?? "");
  const id = String(body?.id ?? "");
  if (!Object.hasOwn(alerts, table) || !isId.test(id)) {
    return new Response("Nothing to send", { status: 200 });
  }

  const apiKey = Deno.env.get("RESEND_API_KEY")?.trim();
  const alertEmail = Deno.env.get("ALERT_EMAIL")?.trim();
  if (!apiKey || !alertEmail) {
    console.error("RESEND_API_KEY or ALERT_EMAIL is missing.");
    return new Response("Not set up", { status: 500 });
  }

  const supabase = createClient(Deno.env.get("PROJECT_URL")!, Deno.env.get("PROJECT_SERVICE_ROLE_KEY")!);
  const { data: row, error } = await supabase
    .from(table)
    .select("id")
    .eq("id", id)
    .gte("created_at", new Date(Date.now() - 10 * 60_000).toISOString())
    .maybeSingle();
  if (error) {
    console.error("The new form entry could not be checked:", error.message);
    return new Response("Check failed", { status: 500 });
  }
  if (!row) return new Response("Nothing to send", { status: 200 });

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + apiKey,
      "Content-Type": "application/json",
      // One email for each form entry, even if this is called twice.
      "Idempotency-Key": "form-alert-" + id,
    },
    body: JSON.stringify({
      from: "Reframe Life website <onboarding@resend.dev>",
      to: [alertEmail],
      ...alerts[table],
    }),
  });
  if (!response.ok) {
    console.error("Form alert email failed:", response.status, await response.text());
    return new Response("Email failed", { status: 502 });
  }
  return new Response("Sent", { status: 200 });
});
