import Stripe from "npm:stripe@latest";
import { createClient } from "npm:@supabase/supabase-js@2";

const allowedOrigins = new Set([
  "https://www.reframelifecoaching.co.uk",
  "https://reframelifecoaching.co.uk",
  "https://stellebelle-design.github.io",
]);
const corsHeadersFor = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin && allowedOrigins.has(origin)
    ? origin
    : "https://www.reframelifecoaching.co.uk",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});

const products = {
  personalised_programme: { priceEnv: "STRIPE_PRICE_PERSONALISED_PROGRAMME", mode: "payment" },
  coaching_4_week: { priceEnv: "STRIPE_PRICE_COACHING_4_WEEK", mode: "payment" },
  coaching_8_week: { priceEnv: "STRIPE_PRICE_COACHING_8_WEEK", mode: "payment" },
  coaching_12_week: { priceEnv: "STRIPE_PRICE_COACHING_12_WEEK", mode: "payment" },
  coaching_6_month: { priceEnv: "STRIPE_PRICE_COACHING_6_MONTH", mode: "subscription" },
} as const;

type ProductKey = keyof typeof products;

// Must match TERMS_VERSION in checkout.js.
const TERMS_VERSION = "2026-12-26";

const januaryOfferUnavailable =
  "The January price isn't available for this order. Please email estelleschwarz74@gmail.com and I'll help.";

// January offer: £20 off either plan. The coupon in Stripe holds the limits
// (five redemptions in total, ends 31 January 2027), so both plans share them.
const januaryOfferProducts = new Set<ProductKey>(["coaching_4_week", "coaching_8_week"]);

// January price for the one-off programme: £5 off for the first ten sales. Its own
// coupon holds the limits (ten redemptions, ends 31 January 2027).
const programmeOfferStarts = Date.UTC(2027, 0, 1);
const programmeOfferEnds = Date.UTC(2027, 1, 1);

// In Stripe test mode the offer works before January too, so it can be tried out.
async function programmeOfferAvailable(stripe: Stripe, testMode: boolean, couponId?: string) {
  if (!couponId || (!testMode && Date.now() < programmeOfferStarts) || Date.now() >= programmeOfferEnds) return false;
  try {
    return (await stripe.coupons.retrieve(couponId)).valid === true;
  } catch (error) {
    if ((error as { code?: string }).code === "resource_missing") return false; // the coupon was deleted
    throw error;
  }
}

// The page showed a different price from the one we'd charge, so nothing is started.
const programmePriceChanged = (available: boolean, headers: Record<string, string>) =>
  Response.json({
    programmeOffer: available,
    error: available
      ? "The January price is available, so this programme is £25. You haven't been charged. Please continue again at the new price."
      : "The January price has ended, so this programme is now £30. You haven't been charged. Please continue again if you'd like to go ahead.",
  }, { status: 409, headers });

Deno.serve(async (req) => {
  const corsHeaders = corsHeadersFor(req.headers.get("origin"));
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed." }, { status: 405, headers: corsHeaders });
  }

  let buyingProgramme = false;
  try {
    const secretKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!secretKey) {
      return Response.json({ error: "Stripe has not been configured yet." }, { status: 500, headers: corsHeaders });
    }

    const authorization = req.headers.get("authorization") || "";
    const bearer = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!bearer) {
      return Response.json({ error: "Please sign in before starting checkout." }, { status: 401, headers: corsHeaders });
    }

    const supabase = createClient(Deno.env.get("PROJECT_URL")!, Deno.env.get("PROJECT_SERVICE_ROLE_KEY")!);
    const { data: { user }, error: authError } = await supabase.auth.getUser(bearer);
    if (authError) console.error("Sign-in check failed:", authError.status, authError.message);
    // 401 means Supabase refused our own key, so signing in again wouldn't help.
    if (authError?.status === 401) {
      return Response.json({ error: "We couldn't check your sign-in because of a problem on our side. Please contact Reframe Life." }, { status: 500, headers: corsHeaders });
    }
    if (!user?.email) {
      return Response.json({ error: "We couldn't verify your sign-in. Please sign out and sign in again." }, { status: 401, headers: corsHeaders });
    }

    const body = await req.json();
    const productKey = body?.productKey as ProductKey;
    if (!productKey || !Object.hasOwn(products, productKey)) {
      return Response.json({ error: "Please choose a valid Reframe Life product." }, { status: 400, headers: corsHeaders });
    }
    if (body?.termsAccepted !== true || body?.termsVersion !== TERMS_VERSION) {
      return Response.json({ error: "Please read and accept the current Terms & Conditions before continuing." }, { status: 400, headers: corsHeaders });
    }
    if (body?.ageConfirmed !== true) {
      return Response.json({ error: "Please confirm that you're 18 or over before continuing." }, { status: 400, headers: corsHeaders });
    }
    const januaryOffer = body?.januaryOffer === true;
    const januaryCoupon = Deno.env.get("STRIPE_JANUARY_COUPON")?.trim();
    if (januaryOffer && (!januaryOfferProducts.has(productKey) || !januaryCoupon)) {
      return Response.json({ error: januaryOfferUnavailable }, { status: 400, headers: corsHeaders });
    }
    const earlyServiceStartRequested = body?.earlyServiceStartRequested === true;
    const earlyDigitalSupplyConsent = body?.earlyDigitalSupplyConsent === true;
    const digitalCancellationRightAcknowledged = body?.digitalCancellationRightAcknowledged === true;
    if (earlyDigitalSupplyConsent !== digitalCancellationRightAcknowledged) {
      return Response.json({ error: "The digital-content consent and acknowledgement must both be confirmed." }, { status: 400, headers: corsHeaders });
    }
    const consentRecordedAt = new Date().toISOString();
    const consentMetadata = {
      terms_accepted: "true",
      terms_version: TERMS_VERSION,
      terms_accepted_at: consentRecordedAt,
      age_confirmed: "true",
      january_offer: String(januaryOffer),
      early_service_start: String(earlyServiceStartRequested),
      early_digital_supply: String(earlyDigitalSupplyConsent),
      digital_cancel_ack: String(digitalCancellationRightAcknowledged),
    };

    const product = products[productKey];
    const priceId = Deno.env.get(product.priceEnv)?.trim();
    if (!priceId || !priceId.startsWith("price_")) {
      return Response.json({ error: "The selected product price has not been configured yet." }, { status: 500, headers: corsHeaders });
    }

    const stripe = new Stripe(secretKey, {
      apiVersion: "2026-03-25.dahlia" as never,
    });

    buyingProgramme = productKey === "personalised_programme";
    const programmeCoupon = Deno.env.get("STRIPE_PROGRAMME_COUPON")?.trim();
    const programmeOffer = buyingProgramme && await programmeOfferAvailable(stripe, /^[a-z]+_test_/.test(secretKey), programmeCoupon);
    if (buyingProgramme && programmeOffer !== (body?.programmeOffer === true)) {
      return programmePriceChanged(programmeOffer, corsHeaders);
    }
    const coupon = januaryOffer ? januaryCoupon : programmeOffer ? programmeCoupon : undefined;

    const origin = req.headers.get("origin");
    const site = origin && allowedOrigins.has(origin) ? origin : "https://www.reframelifecoaching.co.uk";
    const returnUrl = `${site}/order-confirmed.html?programme=${productKey}&session_id={CHECKOUT_SESSION_ID}`;

    const sessionParams = {
      ui_mode: "form",
      mode: product.mode,
      line_items: [{ price: priceId, quantity: 1 }],
      ...(coupon ? { discounts: [{ coupon }] } : {}),
      // An unpaid £25 checkout closes after about half an hour, the shortest Stripe allows.
      ...(programmeOffer ? { expires_at: Math.floor(Date.now() / 1000) + 31 * 60 } : {}),
      // Only used if a payment method sends the buyer to another site and back.
      return_url: returnUrl,
      client_reference_id: user.id,
      customer_email: user.email,
      metadata: {
        supabase_user_id: user.id,
        product_key: productKey,
        ...consentMetadata,
      },
      ...(product.mode === "subscription"
        ? {
            subscription_data: {
              metadata: {
                supabase_user_id: user.id,
                product_key: productKey,
                ...consentMetadata,
              },
            },
          }
        : {
            payment_intent_data: {
              metadata: {
                supabase_user_id: user.id,
                product_key: productKey,
                ...consentMetadata,
              },
            },
          }),
    } as unknown as Stripe.Checkout.SessionCreateParams;

    const session = await stripe.checkout.sessions.create(sessionParams);
    if (!session.client_secret) {
      throw new Error("Stripe did not return a Checkout form client secret.");
    }

    return Response.json({ client_secret: session.client_secret }, { headers: corsHeaders });
  } catch (error) {
    console.error("Stripe Checkout session creation failed:", error);
    // Stripe refuses a coupon that has reached its limit or passed its end date.
    const stripeError = error as { code?: string; param?: string };
    if (stripeError?.code === "coupon_expired" || stripeError?.param?.startsWith("discounts")) {
      if (buyingProgramme) return programmePriceChanged(false, corsHeaders);
      return Response.json({ error: januaryOfferUnavailable }, { status: 400, headers: corsHeaders });
    }
    return Response.json({ error: "We couldn't start secure checkout. Please try again or contact Reframe Life." }, { status: 500, headers: corsHeaders });
  }
});
