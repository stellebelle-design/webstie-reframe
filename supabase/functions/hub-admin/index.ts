import Stripe from "npm:stripe@17.7.0";
import { createClient } from "npm:@supabase/supabase-js@2";

// Facts for Estelle's hub that its page can't read for itself. Admins only.
// "income": every payment (including each £99 monthly one), full and part refunds, and
//   Stripe's fees. These come from Stripe, because the database holds no amounts.
// "people": clients' names and emails, and which accepted applications have been paid for.

const allowedOrigins = new Set([
  "https://www.reframelifecoaching.co.uk",
  "https://reframelifecoaching.co.uk",
]);
const corsHeadersFor = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin && allowedOrigins.has(origin)
    ? origin
    : "https://www.reframelifecoaching.co.uk",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});

type Entry = { amount: number; fee: number; created: number; reporting_category: string };
type Month = { month: string; received: number; refunded: number; fees: number };

// Amounts are in pence. Bank payouts are left out: they move money already counted.
function addUp(entries: Entry[]): Month[] {
  const londonMonth = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit" });
  const months = new Map<string, Month>();
  for (const entry of entries) {
    const kind = entry.reporting_category;
    const isPayment = kind === "charge";
    const isRefund = ["refund", "refund_failure", "partial_capture_reversal", "dispute", "dispute_reversal"].includes(kind);
    const isFee = kind === "fee";
    if (!isPayment && !isRefund && !isFee) continue;

    const parts = londonMonth.formatToParts(new Date(entry.created * 1000));
    const part = (type: string) => parts.find((item) => item.type === type)!.value;
    const key = `${part("year")}-${part("month")}`;
    const month = months.get(key) ?? { month: key, received: 0, refunded: 0, fees: 0 };
    if (isPayment) month.received += entry.amount;
    if (isRefund) month.refunded -= entry.amount;
    month.fees += entry.fee - (isFee ? entry.amount : 0);
    months.set(key, month);
  }
  return [...months.values()].sort((a, b) => b.month.localeCompare(a.month));
}

type Purchase = { user_id: string; created_at: string };
type Application = { id: string; name: string; email: string; status: string; created_at: string };

// The website form and the client's login are only linked by email address.
function matchPeople(users: { id: string; email?: string }[], purchases: Purchase[], applications: Application[]) {
  const clean = (email = "") => email.trim().toLowerCase();
  const buyers = new Set(purchases.map((item) => item.user_id));
  const clients = users.filter((user) => buyers.has(user.id)).map((user) => ({
    user_id: user.id,
    email: user.email ?? "",
    name: applications.find((item) => clean(item.email) === clean(user.email))?.name.trim() ?? "",
  }));
  return {
    clients,
    applications: applications.filter((item) => item.status === "accepted").map((item) => {
      const userId = clients.find((client) => clean(client.email) === clean(item.email))?.user_id;
      return {
        id: item.id,
        paid: purchases.some((bought) => bought.user_id === userId && Date.parse(bought.created_at) > Date.parse(item.created_at)),
      };
    }),
  };
}

async function findPeople(admin: ReturnType<typeof createClient>) {
  const users: { id: string; email?: string }[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    users.push(...data.users);
    if (data.users.length < 1000) break;
  }
  const [purchases, applications] = await Promise.all([
    admin.from("client_purchases").select("user_id,created_at"),
    admin.from("enquiries").select("id,name,email,status,created_at").order("created_at", { ascending: false }),
  ]);
  if (purchases.error) throw purchases.error;
  if (applications.error) throw applications.error;
  return matchPeople(users, purchases.data as Purchase[], applications.data as Application[]);
}

Deno.serve(async (req) => {
  const headers = corsHeadersFor(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return Response.json({ error: "Method not allowed." }, { status: 405, headers });

  try {
    const admin = createClient(Deno.env.get("PROJECT_URL")!, Deno.env.get("PROJECT_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!jwt) return Response.json({ error: "Sign-in required." }, { status: 401, headers });
    const { data: userData, error: userError } = await admin.auth.getUser(jwt);
    if (userError || !userData.user) return Response.json({ error: "Sign-in required." }, { status: 401, headers });
    const { data: adminRow, error: adminError } = await admin.from("admin_users")
      .select("user_id").eq("user_id", userData.user.id).maybeSingle();
    if (adminError || !adminRow) return Response.json({ error: "Administrator access required." }, { status: 403, headers });

    const body = await req.json().catch(() => ({}));
    if (body?.action === "people") return Response.json(await findPeople(admin), { headers });
    if (body?.action !== "income") return Response.json({ error: "Unknown request." }, { status: 400, headers });

    const secretKey = Deno.env.get("STRIPE_SECRET_KEY")!;
    const stripe = new Stripe(secretKey, { httpClient: Stripe.createFetchHttpClient() });
    const entries: Entry[] = [];
    for await (const entry of stripe.balanceTransactions.list({ limit: 100, currency: "gbp" })) entries.push(entry);

    // Each coupon counts the January places that have been paid for.
    const places = async (secretName: string) => {
      const couponId = Deno.env.get(secretName)?.trim();
      if (!couponId) return null;
      try {
        const coupon = await stripe.coupons.retrieve(couponId);
        return { used: coupon.times_redeemed, max: coupon.max_redemptions };
      } catch (error) {
        console.error(`${secretName} could not be read:`, error);
        return null;
      }
    };
    const [january, programme] = await Promise.all([
      places("STRIPE_JANUARY_COUPON"), // 4 and 8 weeks of coaching
      places("STRIPE_PROGRAMME_COUPON"), // One-off programme
    ]);

    return Response.json({ live: /^[a-z]+_live_/.test(secretKey), months: addUp(entries), january, programme }, { headers });
  } catch (error) {
    console.error("Business summary failed:", error);
    return Response.json({ error: "The figures couldn't be loaded." }, { status: 500, headers });
  }
});
