// Agencies page leads with the free client-site check, then Pro. Launch Pack stays lower.
// Run: node --test tests/agencies-offer.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { JSDOM } from "jsdom";

const root = new URL("..", import.meta.url);
const read = (name) => fs.readFileSync(new URL(name, root), "utf8");

function sliceBetween(s, start, end) {
  const i = s.indexOf(start);
  assert.ok(i >= 0, "missing marker " + start);
  const j = end ? s.indexOf(end, i + start.length) : -1;
  return s.slice(i, j < 0 ? s.length : j);
}

test("agencies page leads with the free check, then Pro, and keeps Launch Pack lower", () => {
  const page = read("for/agencies.html");
  const hero = sliceBetween(page, '<section class="hero">', "</section>");
  const main = sliceBetween(page, "<main>", "</main>");
  assert.match(hero, /Check each client site before handoff/);
  assert.match(hero, /free outside-in check/i);
  assert.match(hero, /\$29/);
  assert.match(hero, /id="check"/);
  assert.match(hero, /Check this site/);
  assert.doesNotMatch(hero, /Order a Launch Pack/);
  assert.doesNotMatch(hero, /\$39/);
  assert.match(main, /DeployVet Pro: \$29\/mo/);
  assert.match(main, /up to 5 sites/);
  assert.match(main, /data-buy="deployvet_pro_29"/);
  assert.match(main, /Start Pro: \$29\/mo/);
  assert.match(main, /buy\.stripe\.com\/14A4gz2vR4zU2qG2GLes001/);
  assert.match(main, /id="lp-form"/);
  assert.match(main, /Continue to payment · \$39/);
  assert.ok(main.indexOf('id="check"') < main.indexOf('id="pro"'), "free check should come before Pro");
  assert.ok(main.indexOf('id="pro"') < main.indexOf('id="launch"'), "Pro should come before Launch Pack");
  assert.ok(main.indexOf("Start Pro: $29/mo") < main.indexOf("Continue to payment · $39"), "Pro checkout should come before Launch Pack checkout");
  assert.doesNotMatch(page, /vibe coded/i);
  assert.match(read("variants.js"), /DeployVet Pro is \$29 a month for up to 5 sites/);
  assert.doesNotMatch(read("variants.js"), /\$39 Launch Pack/);
});

test("builders FAQ no longer claims DeployVet never changes a site", () => {
  const builders = read("for/builders.html");
  assert.doesNotMatch(builders, /We never change your site/);
  assert.match(builders, /Does DeployVet fix my site\?/);
  assert.match(builders, /If you buy the \$60 fix, we make the changes after you tell us how to get in/);
  assert.doesNotMatch(builders, /no access|needs no access|without access/i);
});

test("homepage still lists TheAIToolsDir and the other directory badges", () => {
  const home = read("index.html");
  assert.match(home, /theaitoolsdir\.com\/badge\/deployvet\.svg/);
  assert.match(home, /Featured on TheAIToolsDir/);
  assert.match(home, /thesaasdir\.com\/badge\/deployvet\.svg/);
  assert.match(home, /fazier\.com/);
});

test("Start Pro on the agencies page opens the $29/mo checkout", async () => {
  const html = read("for/agencies.html").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  const calls = [];
  const dom = new JSDOM(html, {
    url: "https://deployvet.test/for/agencies.html",
    pretendToBeVisual: true,
    runScripts: "dangerously",
  });
  const { window } = dom;
  window.DEPLOYVET_CONFIG = { SUPABASE_URL: "https://example.test", SUPABASE_ANON_KEY: "test-anon-key" };
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  const dialogProto = window.HTMLDialogElement.prototype;
  if (typeof dialogProto.showModal !== "function") {
    dialogProto.showModal = function () { this.setAttribute("open", ""); };
    dialogProto.close = function () {
      this.removeAttribute("open");
      this.dispatchEvent(new window.Event("close"));
    };
  }
  window.fetch = async (url, req) => {
    calls.push({ url: String(url), body: req && req.body ? String(req.body) : "" });
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };
  window.eval(read("app.js"));
  const doc = window.document;
  doc.querySelector("[data-buy='deployvet_pro_29']").click();
  const buy = doc.getElementById("buy");
  assert.equal(buy.open, true);
  assert.equal(buy.querySelector("[name=product]").value, "deployvet_pro_29");
  assert.match(buy.querySelector("#buy-title").textContent, /\$29\/mo/);
  assert.match(buy.querySelector("#buy-pay").textContent, /\$29\/mo/);
  assert.equal(calls.some((c) => c.url.includes("create-checkout")), false);
});

test("hero notices and checkout fields stay readable on the agencies page", () => {
  const css = read("styles.css");
  assert.match(css, /\.hero \.notice,\.hero \.result-offers\{color:var\(--ink\)/);
  assert.match(css, /dialog\.buy input,dialog\.buy select\{[^}]*width:100%/);
});

test("existing prices stay the same", () => {
  const pricing = read("pricing.html");
  assert.match(pricing, /\$29\/mo/);
  assert.match(pricing, /\$39 once/);
  assert.match(pricing, /\$60/);
  assert.match(read("for/agencies.html"), /\$29/);
  assert.match(read("for/agencies.html"), /\$39/);
  assert.match(read("for/agencies.html"), /\$60/);
});
