// On-page Stripe Checkout for DeployVet. Card details stay in Stripe's form.
// Needs DeployVet.call from app.js. The publishable key is public by design.
(function () {
  const C = window.DEPLOYVET_CONFIG || {};
  const THANKS = {
    deployvet_fix_for_you: "/thanks.html?p=fix",
    deployvet_pro_29: "/thanks.html?p=pro",
    deployvet_launch_pack: "/thanks.html?p=launch",
  };
  let stripeJsPromise = null;
  let mounted = null;

  function thanksPath(product) {
    return THANKS[product] || "/thanks.html";
  }

  function loadStripeJs() {
    if (window.Stripe) return Promise.resolve(window.Stripe);
    stripeJsPromise ??= new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://js.stripe.com/dahlia/stripe.js";
      s.onload = () => (window.Stripe ? resolve(window.Stripe) : reject(new Error("Stripe.js did not load.")));
      s.onerror = () => {
        const fallback = document.createElement("script");
        fallback.src = "https://js.stripe.com/v3/";
        fallback.onload = () => (window.Stripe ? resolve(window.Stripe) : reject(new Error("Stripe.js did not load.")));
        fallback.onerror = () => reject(new Error("Could not load the payment form. Check your connection and try again."));
        document.head.appendChild(fallback);
      };
      document.head.appendChild(s);
    });
    return stripeJsPromise;
  }

  function publishableKey(fromServer) {
    const k = String(fromServer || C.STRIPE_PUBLISHABLE_KEY || "").trim();
    return /^pk_(live|test)_/.test(k) ? k : "";
  }

  function notReady() {
    const err = new Error("On-page checkout is not switched on yet. Email support@deployvet.com with your site address and we will send a pay link. Nothing was charged.");
    err.status = 503;
    return err;
  }

  async function createSession(body) {
    try {
      return await DeployVet.call("embedded-checkout", { ...body, ui_mode: "embedded_page" });
    } catch (e) {
      // A missing function often fails the browser CORS check, so there is no HTTP status.
      if (!e.status || e.status === 404) throw notReady();
      throw e;
    }
  }

  function destroy() {
    if (mounted && typeof mounted.destroy === "function") {
      try { mounted.destroy(); } catch (_) {}
    }
    mounted = null;
  }

  async function mount(target, clientSecret, key, onComplete) {
    destroy();
    const Stripe = await loadStripeJs();
    const stripe = Stripe(key);
    const opts = {
      fetchClientSecret: async () => clientSecret,
      onComplete: onComplete,
    };
    if (typeof stripe.createEmbeddedCheckoutPage === "function") mounted = await stripe.createEmbeddedCheckoutPage(opts);
    else if (typeof stripe.initEmbeddedCheckout === "function") mounted = await stripe.initEmbeddedCheckout({ clientSecret, onComplete });
    else throw new Error("This browser could not start the payment form. Try another browser, or email support@deployvet.com.");
    mounted.mount(target);
    return mounted;
  }

  async function start(opts) {
    const body = opts.body || {};
    const session = await createSession(body);
    if (!session || !session.client_secret) throw notReady();
    const key = publishableKey(session.publishable_key);
    if (!key) throw new Error("The payment form is missing its public Stripe key. Email support@deployvet.com. Nothing was charged.");
    const order = {
      order_id: session.order_id,
      site_id: session.site_id,
      verify_token: session.verify_token,
      domain: body.domain,
      email: body.email,
      product: body.product,
    };
    if (body.product === "deployvet_fix_for_you") order.pack = "fix";
    if (body.product === "deployvet_launch_pack") order.pack = "launch";
    try { localStorage.setItem("dv_email", String(body.email || "").trim()); } catch (_) {}
    try { sessionStorage.setItem("dv_order", JSON.stringify(order)); } catch (_) {}
    if (body.product === "deployvet_launch_pack") {
      try { sessionStorage.setItem("dv_lp_app", body.domain || ""); } catch (_) {}
    }
    const mountEl = typeof opts.mount === "string" ? document.querySelector(opts.mount) : opts.mount;
    if (!mountEl) throw new Error("The payment form could not open. Refresh the page and try again.");
    mountEl.hidden = false;
    const go = () => { location.href = thanksPath(body.product); };
    await mount(mountEl, session.client_secret, key, go);
    return session;
  }

  window.DeployVetCheckout = { start, destroy, thanksPath, createSession };
})();
