// Creates a DeployVet order through the existing create-checkout function, then
// opens that same purchase as Stripe Embedded Checkout so the customer can pay
// on deployvet.com with card, Apple Pay, or Google Pay.
//
// Secrets stay in the Supabase project, never in this repo:
//   STRIPE_SECRET_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
// Optional: STRIPE_PUBLISHABLE_KEY (returned to the browser; pk_ keys are public)
//
// Deploy: supabase functions deploy embedded-checkout --project-ref xlbjkhhcaqqxdviagymp

const cors = {
  "Access-Control-Allow-Origin": "https://deployvet.com",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

function allowedOrigin(req: Request) {
  const origin = req.headers.get("origin") || "";
  if (!origin || origin === "https://deployvet.com" || origin === "https://www.deployvet.com") return "https://deployvet.com";
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return origin;
  return "https://deployvet.com";
}

function sessionIdFromUrl(url: string) {
  const m = String(url || "").match(/(cs_(?:live|test)_[A-Za-z0-9]+)/);
  return m ? m[1] : "";
}

async function stripe(path: string, secret: string, params?: Record<string, string>, method = "POST") {
  const body = params ? new URLSearchParams(params) : undefined;
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: { Authorization: `Bearer ${secret}`, ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}) },
    body,
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Stripe request failed (${res.status})`);
    (err as Error & { status?: number }).status = res.status;
    throw err;
  }
  return data;
}

function copyMeta(prefix: string, meta: Record<string, string> | null | undefined, out: Record<string, string>) {
  if (!meta) return;
  for (const [k, v] of Object.entries(meta)) if (v != null) out[`${prefix}[${k}]`] = String(v);
}

function lineItemParams(items: Array<Record<string, unknown>>, out: Record<string, string>) {
  items.forEach((item, i) => {
    const price = item.price as { id?: string } | string | undefined;
    const priceId = typeof price === "string" ? price : price?.id;
    if (priceId) out[`line_items[${i}][price]`] = priceId;
    else {
      const priceData = (item.price_data || item.price) as Record<string, unknown> | undefined;
      const productData = (priceData?.product_data || {}) as Record<string, unknown>;
      out[`line_items[${i}][price_data][currency]`] = String(priceData?.currency || item.currency || "usd");
      out[`line_items[${i}][price_data][unit_amount]`] = String(priceData?.unit_amount ?? item.amount_total ?? 0);
      out[`line_items[${i}][price_data][product_data][name]`] = String(productData.name || item.description || "DeployVet");
      if (priceData?.recurring) {
        const rec = priceData.recurring as Record<string, unknown>;
        out[`line_items[${i}][price_data][recurring][interval]`] = String(rec.interval || "month");
      }
    }
    out[`line_items[${i}][quantity]`] = String(item.quantity || 1);
  });
}

function returnUrl(session: Record<string, unknown>) {
  const success = String(session.success_url || "");
  if (success.includes("{CHECKOUT_SESSION_ID}")) return success;
  if (success) {
    const join = success.includes("?") ? "&" : "?";
    return `${success}${join}session_id={CHECKOUT_SESSION_ID}`;
  }
  return "https://deployvet.com/thanks.html?session_id={CHECKOUT_SESSION_ID}";
}

async function createEmbeddedSession(secret: string, hosted: Record<string, unknown>) {
  const items = ((hosted.line_items as { data?: Array<Record<string, unknown>> } | undefined)?.data) || [];
  if (!items.length) throw new Error("The existing checkout session has no items to charge.");
  const params: Record<string, string> = {
    mode: String(hosted.mode || "payment"),
    return_url: returnUrl(hosted),
    redirect_on_completion: "if_required",
  };
  if (hosted.customer_email) params.customer_email = String(hosted.customer_email);
  if (hosted.client_reference_id) params.client_reference_id = String(hosted.client_reference_id);
  if (hosted.locale) params.locale = String(hosted.locale);
  copyMeta("metadata", hosted.metadata as Record<string, string>, params);
  const pi = hosted.payment_intent as { metadata?: Record<string, string> } | string | null;
  if (pi && typeof pi === "object") copyMeta("payment_intent_data[metadata]", pi.metadata, params);
  const sub = hosted.subscription_data as { metadata?: Record<string, string> } | undefined;
  if (sub?.metadata) copyMeta("subscription_data[metadata]", sub.metadata, params);
  lineItemParams(items, params);

  try {
    return await stripe("checkout/sessions", secret, { ...params, ui_mode: "embedded_page" });
  } catch (e) {
    const msg = String((e as Error).message || "");
    if (!/ui_mode|embedded_page/i.test(msg)) throw e;
    return await stripe("checkout/sessions", secret, { ...params, ui_mode: "embedded" });
  }
}

Deno.serve(async (req) => {
  const origin = allowedOrigin(req);
  const headers = { ...cors, "Access-Control-Allow-Origin": origin };
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);

  try {
    const secret = (Deno.env.get("STRIPE_SECRET_KEY") || "").trim();
    const supabaseUrl = (Deno.env.get("SUPABASE_URL") || "").replace(/\/$/, "");
    const service = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "").trim();
    const publishable = (Deno.env.get("STRIPE_PUBLISHABLE_KEY") || Deno.env.get("STRIPE_PUBLISHABLE") || "").trim();
    if (!secret || !supabaseUrl || !service) return json({ error: "On-page checkout is not configured on the server yet." }, 503);

    const body = await req.json().catch(() => ({}));
    const auth = req.headers.get("authorization") || "";
    const apikey = req.headers.get("apikey") || "";
    const created = await fetch(`${supabaseUrl}/functions/v1/create-checkout`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: auth, apikey },
      body: JSON.stringify(body || {}),
    });
    const order = await created.json().catch(() => ({}));
    if (!created.ok || order.error) return json({ error: order.error || "Could not start checkout." }, created.status || 400);

    if (order.client_secret) {
      return new Response(JSON.stringify({ ...order, publishable_key: order.publishable_key || publishable || undefined }), {
        status: 200,
        headers: { ...headers, "content-type": "application/json" },
      });
    }

    const hostedId = sessionIdFromUrl(order.url || "");
    if (!hostedId) return json({ error: "Checkout did not return a Stripe session." }, 502);

    const hosted = await stripe(`checkout/sessions/${hostedId}?expand[]=line_items&expand[]=payment_intent`, secret, undefined, "GET");
    const embedded = await createEmbeddedSession(secret, hosted);
    if (!embedded.client_secret) return json({ error: "Stripe did not return an on-page checkout secret." }, 502);

    if (order.order_id) {
      const patch = await fetch(`${supabaseUrl}/rest/v1/orders?id=eq.${encodeURIComponent(order.order_id)}`, {
        method: "PATCH",
        headers: {
          apikey: service,
          authorization: `Bearer ${service}`,
          "content-type": "application/json",
          prefer: "return=minimal",
        },
        body: JSON.stringify({ stripe_session_id: embedded.id }),
      });
      if (!patch.ok) return json({ error: "Could not attach the payment to this order." }, 500);
    }

    await stripe(`checkout/sessions/${hostedId}/expire`, secret, {}).catch(() => {});

    return new Response(JSON.stringify({
      client_secret: embedded.client_secret,
      publishable_key: /^pk_(live|test)_/.test(publishable) ? publishable : undefined,
      order_id: order.order_id,
      site_id: order.site_id,
      verify_token: order.verify_token,
    }), { status: 200, headers: { ...headers, "content-type": "application/json" } });
  } catch (e) {
    console.error("embedded-checkout", e);
    return json({ error: "Something went wrong starting payment. Please try again." }, 500);
  }
});
