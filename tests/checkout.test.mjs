// On-page checkout: buy buttons stay on DeployVet, and secret keys stay out of the repo.
// Run: node --test tests/checkout.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { JSDOM } from "jsdom";

const root = new URL("..", import.meta.url);
const read = (name) => fs.readFileSync(new URL(name, root), "utf8");

const pages = ["index.html", "pricing.html", "for/agencies.html", "for/builders.html", "launch-pack.html"];

test("on-page checkout stays first, and hosted Stripe remains the fallback", () => {
  const app = read("app.js");
  const launch = read("launch-form.js");
  const checkout = read("checkout.js");
  assert.match(checkout, /embedded-checkout/);
  assert.match(checkout, /client_secret/);
  assert.match(checkout, /createEmbeddedCheckoutPage|initEmbeddedCheckout/);
  assert.match(checkout, /create-checkout/);
  assert.match(checkout, /buy\.stripe\.com\/14A4gz2vR4zU2qG2GLes001/);
  assert.match(app, /DeployVetCheckout/);
  assert.match(launch, /DeployVetCheckout/);
  assert.match(app, /buy\.stripe\.com\/14A4gz2vR4zU2qG2GLes001/);
  for (const page of pages) {
    const html = read(page);
    assert.match(html, /checkout\.js/);
    assert.doesNotMatch(html, /Pay on Stripe/);
    assert.doesNotMatch(html, /Pay \$39 on Stripe/);
  }
});

test("checkout dialogs can mount the on-page payment form", () => {
  for (const page of ["index.html", "pricing.html", "for/agencies.html", "for/builders.html"]) {
    const html = read(page);
    assert.match(html, /id="buy-checkout"/);
    assert.match(html, /Card, Apple Pay, and Google Pay/);
  }
  assert.match(read("launch-pack.html"), /id="lp-checkout"/);
  assert.match(read("for/agencies.html"), /id="lp-checkout"/);
});

test("public config has a publishable key and no secret key", () => {
  const cfg = read("config.js");
  assert.match(cfg, /STRIPE_PUBLISHABLE_KEY:\s*"pk_live_/);
  assert.doesNotMatch(cfg, /sk_(live|test)_/);
  assert.doesNotMatch(cfg, /whsec_/);
  const repoFiles = ["app.js", "checkout.js", "launch-form.js", "config.js", "supabase/functions/embedded-checkout/index.ts"];
  for (const file of repoFiles) {
    const src = read(file);
    assert.doesNotMatch(src, /sk_live_[A-Za-z0-9]+/);
    assert.doesNotMatch(src, /sk_test_[A-Za-z0-9]+/);
  }
});

test("submitting the $60 form asks for on-page checkout and does not leave the site", async () => {
  const html = read("index.html").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  const calls = [];
  const dom = new JSDOM(html, { url: "https://deployvet.test/", pretendToBeVisual: true, runScripts: "dangerously" });
  const { window } = dom;
  window.DEPLOYVET_CONFIG = {
    SUPABASE_URL: "https://example.test",
    SUPABASE_ANON_KEY: "test-anon-key",
    STRIPE_PUBLISHABLE_KEY: "pk_test_51ExampleExampleExampleExampleExample12",
  };
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  const dialogProto = window.HTMLDialogElement.prototype;
  dialogProto.showModal = function () { this.setAttribute("open", ""); };
  dialogProto.close = function () { this.removeAttribute("open"); this.dispatchEvent(new window.Event("close")); };
  window.fetch = async (url, req) => {
    calls.push({ url: String(url), body: req && req.body ? String(req.body) : "" });
    if (String(url).includes("embedded-checkout")) {
      return { ok: true, status: 200, json: async () => ({ client_secret: "cs_test_secret", order_id: "ord_1", site_id: "site_1", verify_token: "tok" }) };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };
  window.Stripe = () => ({
    createEmbeddedCheckoutPage: async () => ({ mount() {}, destroy() {} }),
  });
  window.eval(read("app.js"));
  window.eval(read("checkout.js"));
  const doc = window.document;
  doc.body.insertAdjacentHTML("beforeend", '<a href="#buy" data-buy="deployvet_fix_for_you" data-domain="https://shop.example">Fix</a>');
  doc.querySelector("[data-buy]").click();
  const buy = doc.getElementById("buy");
  buy.querySelector("[name=email]").value = "buyer@example.com";
  buy.querySelector("[name=domain]").value = "https://shop.example";
  buy.querySelector("form").requestSubmit();
  for (let i = 0; i < 40 && doc.getElementById("buy-checkout").hidden; i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(calls.some((c) => c.url.includes("embedded-checkout")), true);
  assert.equal(calls.some((c) => /checkout\.stripe\.com|buy\.stripe\.com/.test(c.url)), false);
  assert.equal(doc.getElementById("buy-checkout").hidden, false, doc.getElementById("buy-result").textContent);
  assert.equal(window.location.href.includes("checkout.stripe.com"), false);
});

test("a missing embedded checkout function falls back to hosted Stripe Checkout", async () => {
  const html = read("pricing.html").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  const calls = [];
  const dom = new JSDOM(html, { url: "https://deployvet.test/pricing.html", pretendToBeVisual: true, runScripts: "dangerously" });
  const { window } = dom;
  window.DEPLOYVET_CONFIG = { SUPABASE_URL: "https://example.test", SUPABASE_ANON_KEY: "test-anon-key", STRIPE_PUBLISHABLE_KEY: "pk_test_51ExampleExampleExampleExampleExample12" };
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  window.HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  window.fetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes("embedded-checkout")) throw new TypeError("Failed to fetch");
    if (String(url).includes("create-checkout")) {
      return { ok: true, status: 200, json: async () => ({ url: "https://checkout.stripe.com/c/pay/cs_test_hosted", order_id: "ord_1", site_id: "site_1", verify_token: "tok" }) };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  };
  window.eval(read("app.js"));
  window.eval(read("checkout.js"));
  const doc = window.document;
  doc.querySelector("[data-buy='deployvet_scan_once']").click();
  const buy = doc.getElementById("buy");
  buy.querySelector("[name=email]").value = "buyer@example.com";
  buy.querySelector("[name=domain]").value = "https://shop.example";
  buy.querySelector("form").requestSubmit();
  for (let i = 0; i < 40 && !window.sessionStorage.getItem("dv_pay_url"); i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(calls.some((u) => u.includes("embedded-checkout")), true);
  assert.equal(calls.some((u) => u.includes("create-checkout")), true);
  assert.equal(window.sessionStorage.getItem("dv_pay_url"), "https://checkout.stripe.com/c/pay/cs_test_hosted");
  assert.doesNotMatch(doc.getElementById("buy-result").textContent, /not switched on yet/);
});

test("Pro falls back to the Stripe payment link when hosted checkout is down", async () => {
  const html = read("pricing.html").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  const dom = new JSDOM(html, { url: "https://deployvet.test/pricing.html", pretendToBeVisual: true, runScripts: "dangerously" });
  const { window } = dom;
  window.DEPLOYVET_CONFIG = { SUPABASE_URL: "https://example.test", SUPABASE_ANON_KEY: "test-anon-key", STRIPE_PUBLISHABLE_KEY: "pk_test_51ExampleExampleExampleExampleExample12" };
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  window.HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  window.fetch = async (url) => {
    if (String(url).includes("embedded-checkout") || String(url).includes("create-checkout")) throw new TypeError("Failed to fetch");
    return { ok: true, status: 200, json: async () => ({}) };
  };
  window.eval(read("app.js"));
  window.eval(read("checkout.js"));
  const doc = window.document;
  doc.querySelector("[data-buy='deployvet_pro_29']").click();
  const buy = doc.getElementById("buy");
  buy.querySelector("[name=email]").value = "buyer@example.com";
  buy.querySelector("[name=domain]").value = "https://shop.example";
  buy.querySelector("form").requestSubmit();
  for (let i = 0; i < 40 && !window.sessionStorage.getItem("dv_pay_url"); i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(window.sessionStorage.getItem("dv_pay_url"), "https://buy.stripe.com/14A4gz2vR4zU2qG2GLes001");
});

test("homepage directory badges stay in place", () => {
  const home = read("index.html");
  assert.match(home, /theaitoolsdir\.com\/badge\/deployvet\.svg/);
  assert.match(home, /Featured on TheAIToolsDir/);
});
