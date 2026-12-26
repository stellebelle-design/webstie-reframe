// Emails Estelle when someone sends a form on the website.
//
// Called by a Supabase Database Webhook on INSERT for public.enquiries and
// public.plan_end_requests, which must send the header
//   x-form-alert-secret: <the FORM_ALERT_SECRET value>
// The email never contains the person's details, so those stay in Supabase.
//
// Secrets: FORM_ALERT_SECRET, RESEND_API_KEY, ALERT_EMAIL.
// Until a domain is verified in Resend, ALERT_EMAIL must be the address the
// Resend account was opened with.
const alerts: Record<string, { subject: string; text: string }> = {
  enquiries: {
    subject: "New Reframe Life enquiry",
    text: "Someone has filled in your “Tell me about you” form. You promise a reply within two working days.\n\nRead it in Applications in your admin hub: https://stellebelle-design.github.io/reframe-life-preview/client-hub.html",
  },
  plan_end_requests: {
    subject: "Reply within 24 hours: someone has asked to end their plan",
    text: "Someone has used your “End my plan” form. You promise to confirm their end date by email within 24 hours.\n\nRead it in Supabase: Table Editor, then plan_end_requests.",
  },
};

Deno.serve(async (req) => {
  const secret = Deno.env.get("FORM_ALERT_SECRET");
  if (!secret || req.headers.get("x-form-alert-secret") !== secret) {
    return new Response("Not allowed", { status: 401 });
  }

  const payload = await req.json().catch(() => null);
  const table = String(payload?.table ?? "");
  if (payload?.type !== "INSERT" || !Object.hasOwn(alerts, table)) {
    return new Response("Nothing to send", { status: 200 });
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + Deno.env.get("RESEND_API_KEY"),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: "Reframe Life website <onboarding@resend.dev>",
      to: [Deno.env.get("ALERT_EMAIL")],
      ...alerts[table],
    }),
  });
  if (!response.ok) {
    console.error("Form alert email failed:", response.status, await response.text());
    return new Response("Email failed", { status: 502 });
  }
  return new Response("Sent", { status: 200 });
});
