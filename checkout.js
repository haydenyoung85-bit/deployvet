// On-page Stripe Checkout for DeployVet. Card details stay in Stripe's form.
// If embedded checkout is missing or cannot start, fall back to hosted Stripe Checkout.
(function () {
  const C = window.DEPLOYVET_CONFIG || {};
  const PRO_LINK = "https://buy.stripe.com/14A4gz2vR4zU2qG2GLes001";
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

  function startFailed(message) {
    const err = new Error(message || "On-page checkout could not start.");
    err.fallback = true;
    return err;
  }

  function shouldFallback(err) {
    if (!err) return true;
    if (err.fallback) return true;
    if (!err.status || err.status === 404 || err.status >= 500) return true;
    return false;
  }

  function rememberOrder(body, session) {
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
  }

  function go(url) {
    try { sessionStorage.setItem("dv_pay_url", url); } catch (_) {}
    location.href = url;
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
    else throw startFailed("This browser could not start the payment form.");
    mounted.mount(target);
    return mounted;
  }

  async function hostedCheckout(body) {
    let r;
    try {
      r = await DeployVet.call("create-checkout", body);
    } catch (err) {
      if (body.product === "deployvet_pro_29" && !(err.status >= 400 && err.status < 500)) {
        go(PRO_LINK);
        return { fallback: "payment_link" };
      }
      if (!err.status) throw new Error("Could not reach DeployVet. Check your connection and try again.");
      throw err;
    }
    rememberOrder(body, r);
    if (!r || !r.url) throw new Error("Checkout did not return a payment page. Please try again.");
    go(r.url);
    return r;
  }

  async function startEmbedded(opts) {
    const body = opts.body || {};
    const session = await DeployVet.call("embedded-checkout", { ...body, ui_mode: "embedded_page" });
    if (!session || !session.client_secret) throw startFailed();
    const key = publishableKey(session.publishable_key);
    if (!key) throw startFailed("The payment form is missing its public Stripe key.");
    rememberOrder(body, session);
    const mountEl = typeof opts.mount === "string" ? document.querySelector(opts.mount) : opts.mount;
    if (!mountEl) throw startFailed("The payment form could not open.");
    mountEl.hidden = false;
    const go = () => { location.href = thanksPath(body.product); };
    try {
      await mount(mountEl, session.client_secret, key, go);
    } catch (err) {
      mountEl.hidden = true;
      mountEl.innerHTML = "";
      destroy();
      throw err.fallback ? err : startFailed(err.message);
    }
    return session;
  }

  async function start(opts) {
    const body = (opts && opts.body) || {};
    try {
      return await startEmbedded(opts || {});
    } catch (err) {
      if (!shouldFallback(err)) throw err;
      return hostedCheckout(body);
    }
  }

  window.DeployVetCheckout = { start, destroy, thanksPath, hostedCheckout };
})();
