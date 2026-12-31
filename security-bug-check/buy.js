// Product page buy form: goes straight to hosted Stripe Checkout (checkout.stripe.com).
// Uses create-checkout directly, not the on-page embedded form, so a shopping agent lands on a plain Stripe page.
(function () {
  const form = document.getElementById("pp-form");
  if (!form) return;
  const out = document.getElementById("pp-result");
  const btn = document.getElementById("pp-pay");
  const show = (text, kind) => { out.hidden = false; out.className = "notice " + (kind || ""); out.textContent = text; };
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = form.email.value.trim();
    const domain = form.domain.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { show("Please enter a valid email, like you@email.com.", "err"); form.email.focus(); return; }
    if (!domain || !/\./.test(domain)) { show("Please enter your app's address, like https://your-app.com.", "err"); form.domain.focus(); return; }
    if (!form.owns_or_permitted.checked) { show("Please confirm you own this app or have the owner's permission.", "err"); form.owns_or_permitted.focus(); return; }
    btn.disabled = true; btn.textContent = "Opening Stripe Checkout…";
    try {
      const extra = (window.DeployVet && DeployVet.attrib) ? DeployVet.attrib() : {};
      const r = await DeployVet.call("create-checkout", { product: "deployvet_scan_once", email, domain, builder: "other", ...extra });
      try { localStorage.setItem("dv_email", email); } catch (_) {}
      try { sessionStorage.setItem("dv_order", JSON.stringify({ order_id: r.order_id, site_id: r.site_id, verify_token: r.verify_token, domain, email, product: "deployvet_scan_once" })); } catch (_) {}
      if (!r.url) throw new Error("Checkout did not return a payment page. Please try again.");
      location.href = r.url;
    } catch (err) {
      show(err && err.message ? err.message : "Could not start checkout. Please try again.", "err");
      btn.disabled = false; btn.textContent = "Buy now · $7.00";
    }
  });
})();
