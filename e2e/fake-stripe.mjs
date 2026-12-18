// A small in-memory stand-in for the parts of the Stripe API this site uses.
// Only for automatic tests: no network, no real money. Start: node e2e/fake-stripe.mjs <port>
// Test-only extras: POST /__pay/<session id> (form: email, name) = "the guest paid"; GET /__state.
import http from "node:http";

const port = Number(process.argv[2] || 4999);
const d2Closed = (process.argv[3] || "").split(",").filter(Boolean);
const d2NoCar = { GUIDE: (process.argv[4] || "").split(",").filter(Boolean), LUGGAGE: (process.argv[5] || "").split(",").filter(Boolean) }; // days off set in d2 (M15_休業日), for the test
const base = `http://127.0.0.1:${port}`;
let n = 0;
const id = (p) => `${p}_test_${(++n).toString().padStart(6, "0")}`;
const sessions = new Map();
const intents = new Map();
const idem = new Map();
const d2events = []; // the new Dolphin (Apps Script) stand-in: POST /d2 {token, op:"event", event}

// "a[b][c]=1" form keys -> nested object
function nest(params) {
  const out = {};
  for (const [k, v] of params) {
    const parts = k.replace(/\]/g, "").split("[");
    let o = out;
    parts.forEach((p, i) => {
      if (i === parts.length - 1) o[p] = v;
      else o = o[p] ??= {};
    });
  }
  return out;
}
const list = (o) => (o ? Object.keys(o).sort((a, b) => a - b).map((k) => o[k]) : []);

function piView(pi, expand) {
  return expand ? pi : { ...pi, latest_charge: pi.latest_charge.id };
}
function sessionView(s, expand) {
  const v = { ...s };
  delete v._pi_meta;
  if (s.payment_intent && expand) v.payment_intent = intents.get(s.payment_intent);
  return v;
}

function matches(pi, query) {
  return query.split(/\s+AND\s+/).every((c) => {
    let m = c.match(/^metadata\['([^']+)'\]:'(.*)'$/);
    if (m) return (pi.metadata?.[m[1]] ?? "") === m[2];
    m = c.match(/^status:'(.*)'$/);
    if (m) return pi.status === m[1];
    throw new Error(`fake-stripe: query not understood: ${c}`);
  });
}

function send(res, code, body) {
  res.writeHead(code, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, base);
    let raw = "";
    for await (const c of req) raw += c;
    const form = new URLSearchParams(raw);
    const expand = url.searchParams.getAll("expand[]");
    const p = url.pathname;
    try {
      // --- test helpers
      if (p === "/__d2") return send(res, 200, d2events);
      if (p === "/d2" && req.method === "POST") {
        const b = JSON.parse(raw || "{}");
        if (b.token !== "d2-e2e-token") return send(res, 200, { ok: false, error: "forbidden" });
        if (b.op === "calendar") return send(res, 200, { ok: true, closed: { ALL: d2Closed, EBIKE: [], LUGGAGE: [], GUIDE: [] }, capacity: { MOVE: 4, PICO: 2, CAR: 1 }, free: {}, noCar: d2NoCar });
        d2events.push(b.event);
        return send(res, 200, { ok: true });
      }
      if (p === "/__state") return send(res, 200, { sessions: [...sessions.values()], intents: [...intents.values()] });
      let m = p.match(/^\/__pay\/(cs_[\w]+)$/);
      if (m && req.method === "POST") {
        const s = sessions.get(m[1]);
        if (!s) return send(res, 404, { error: { message: "no session" } });
        if (s.payment_status === "paid") return send(res, 409, { error: { message: "already paid" } });
        const pi = {
          id: id("pi"),
          object: "payment_intent",
          status: "succeeded",
          amount: s.amount_total,
          amount_received: s.amount_total,
          currency: "jpy",
          created: Math.floor(Date.now() / 1000),
          metadata: { ...s._pi_meta },
          latest_charge: { id: id("ch"), object: "charge", refunded: false, amount_refunded: 0, amount: s.amount_total },
        };
        intents.set(pi.id, pi);
        Object.assign(s, {
          status: "complete",
          payment_status: "paid",
          payment_intent: pi.id,
          customer_details: { email: form.get("email") || "guest@example.com", name: form.get("name") || "Test Guest", phone: "+810000000000" },
        });
        return send(res, 200, { success_url: s.success_url.replace("{CHECKOUT_SESSION_ID}", s.id), payment_intent: pi.id });
      }

      // --- /v1 API
      if (!p.startsWith("/v1/")) return send(res, 404, { error: { message: `fake-stripe: unknown ${p}` } });
      const path = p.slice(3);
      if (path === "/checkout/sessions" && req.method === "POST") {
        const b = nest(form);
        const items = list(b.line_items);
        const amount = items.reduce((t, li) => t + Number(li.price_data?.unit_amount ?? 0) * Number(li.quantity ?? 1), 0);
        const s = {
          id: id("cs"),
          object: "checkout.session",
          status: "open",
          payment_status: "unpaid",
          amount_total: amount,
          currency: "jpy",
          created: Math.floor(Date.now() / 1000),
          expires_at: Number(b.expires_at) || 0,
          success_url: b.success_url,
          cancel_url: b.cancel_url,
          metadata: b.metadata ?? {},
          line_items_sent: items,
          payment_intent: null,
          customer_details: null,
          _pi_meta: b.payment_intent_data?.metadata ?? {},
        };
        s.url = `${base}/__checkout/${s.id}`;
        sessions.set(s.id, s);
        return send(res, 200, sessionView(s, false));
      }
      if (path === "/checkout/sessions" && req.method === "GET") {
        const st = url.searchParams.get("status");
        const gte = Number(url.searchParams.get("created[gte]") || 0);
        const data = [...sessions.values()].filter((s) => (!st || s.status === st) && s.created >= gte).map((s) => sessionView(s, false));
        return send(res, 200, { object: "list", data, has_more: false });
      }
      m = path.match(/^\/checkout\/sessions\/(cs_[\w]+)$/);
      if (m) {
        const s = sessions.get(m[1]);
        return s ? send(res, 200, sessionView(s, expand.includes("payment_intent"))) : send(res, 404, { error: { message: "No such checkout.session" } });
      }
      if (path === "/payment_intents/search") {
        const q = url.searchParams.get("query") ?? "";
        const data = [...intents.values()].filter((pi) => matches(pi, q)).map((pi) => piView(pi, expand.includes("data.latest_charge")));
        return send(res, 200, { object: "search_result", data, has_more: false, next_page: null });
      }
      m = path.match(/^\/payment_intents\/(pi_[\w]+)$/);
      if (m) {
        const pi = intents.get(m[1]);
        if (!pi) return send(res, 404, { error: { message: "No such payment_intent" } });
        if (req.method === "POST") {
          const b = nest(form);
          for (const [k, v] of Object.entries(b.metadata ?? {})) {
            if (v === "") delete pi.metadata[k];
            else pi.metadata[k] = v;
          }
        }
        return send(res, 200, piView(pi, expand.includes("latest_charge")));
      }
      if (path === "/refunds" && req.method === "POST") {
        const key = req.headers["idempotency-key"];
        if (key && idem.has(key)) return send(res, 200, idem.get(key));
        const pi = intents.get(form.get("payment_intent"));
        if (!pi) return send(res, 400, { error: { message: "No such payment_intent" } });
        const amt = Number(form.get("amount") || pi.amount_received);
        const ch = pi.latest_charge;
        if (ch.amount_refunded + amt > ch.amount) return send(res, 400, { error: { message: "Refund is larger than the charge" } });
        ch.amount_refunded += amt;
        ch.refunded = ch.amount_refunded >= ch.amount;
        const r = { id: id("re"), object: "refund", amount: amt, payment_intent: pi.id, status: "succeeded" };
        if (key) idem.set(key, r);
        return send(res, 200, r);
      }
      return send(res, 404, { error: { message: `fake-stripe: not implemented ${req.method} ${path}` } });
    } catch (e) {
      return send(res, 500, { error: { message: String(e?.message ?? e) } });
    }
  })
  .listen(port, "127.0.0.1", () => console.log(`fake-stripe on ${base}`));
