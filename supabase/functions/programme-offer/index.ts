import Stripe from "npm:stripe@17.7.0";

// Tells the website whether the £25 January price for the one-off programme is still
// available. Anyone can call it, and it only ever answers yes or no.
// The coupon in Stripe holds the limits: £5 off, ten sales, ends 31 January 2027.
// create-checkout-session makes the same check again before anyone pays.

const offerStarts = Date.UTC(2027, 0, 1);
const offerEnds = Date.UTC(2027, 1, 1); // midnight UK time at the end of 31 January 2027
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

// Remembered briefly, so a busy page doesn't ask Stripe every time.
let remembered = { available: false, until: 0 };

async function isAvailable() {
  const couponId = Deno.env.get("STRIPE_PROGRAMME_COUPON")?.trim();
  // In Stripe test mode the offer works before January too, so it can be tried out.
  const testMode = /^[a-z]+_test_/.test(Deno.env.get("STRIPE_SECRET_KEY") ?? "");
  if (!couponId || (!testMode && Date.now() < offerStarts) || Date.now() >= offerEnds) return false;
  if (Date.now() < remembered.until) return remembered.available;

  const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, { httpClient: Stripe.createFetchHttpClient() });
  const coupon = await stripe.coupons.retrieve(couponId);
  remembered = { available: coupon.valid === true, until: Date.now() + 30_000 };
  return remembered.available;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "GET") return Response.json({ error: "Method not allowed." }, { status: 405, headers });
  try {
    return Response.json({ available: await isAvailable() }, { headers });
  } catch (error) {
    console.error("The programme offer could not be checked:", error);
    return Response.json({ error: "The offer couldn't be checked." }, { status: 503, headers });
  }
});
