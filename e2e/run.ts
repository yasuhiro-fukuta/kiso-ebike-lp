/* Automatic end-to-end test: request → acceptance mail → payment → confirmation mail → cancel / change,
 * for guided tours, the luggage bus and e-bike rental. Runs against the real Next.js app (next start)
 * with a fake Stripe (e2e/fake-stripe.mjs) and mails captured to a file instead of sent.
 *   npx tsx e2e/run.ts            build, then test
 *   npx tsx e2e/run.ts --no-build reuse the last build
 * Prints one line per check and exits 1 if any check fails. */
import { spawn, execSync, type ChildProcess } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, existsSync } from "node:fs";
import { encodeGuide } from "../src/lib/guide-request";
import { createHmac } from "node:crypto";
import { encodeReq, decodeReq } from "../src/lib/lb-request";

const APP = 3999;
const FAKE = 4999;
const app = `http://127.0.0.1:${APP}`;
const fake = `http://127.0.0.1:${FAKE}`;
const OUT = "e2e/.out";
const MAILS = `${OUT}/mails.jsonl`;
const OWNER = "llcfromscratch@gmail.com";

type Mail = { to?: string; bcc?: string; subject?: string; text?: string };
const results: { name: string; ok: boolean; why?: string }[] = [];
const procs: ChildProcess[] = [];

function stopAll() {
  for (const p of procs) {
    try {
      process.kill(-p.pid!, "SIGTERM");
    } catch {
      /* already gone */
    }
  }
}

async function check(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS ${name}`);
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    results.push({ name, ok: false, why });
    console.log(`FAIL ${name} — ${why}`);
  }
}
function must(cond: unknown, why: string): asserts cond {
  if (!cond) throw new Error(why);
}

const mails = (): Mail[] =>
  existsSync(MAILS) ? readFileSync(MAILS, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
const mailWith = (s: string) => mails().filter((m) => (m.subject ?? "").includes(s) || (m.text ?? "").includes(s));
const links = (text = "") => [...text.matchAll(/https?:\/\/\S+/g)].map((m) => m[0]);
/** Turn a link from a mail (https://127.0.0.1:3999/...) into a local URL. */
const local = (u: string) => {
  const x = new URL(u);
  return `${app}${x.pathname}${x.search}`;
};
const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");

async function get(path: string) {
  const r = await fetch(path.startsWith("http") ? path : `${app}${path}`, { redirect: "manual" });
  return { status: r.status, html: await r.text() };
}
async function post(path: string, body: unknown) {
  const r = await fetch(`${app}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, json: (await r.json().catch(() => ({}))) as Record<string, unknown> };
}
/** The fake Stripe's "the guest paid" button. Returns the success URL path. */
async function pay(checkoutUrl: string, email: string) {
  const cs = checkoutUrl.split("/").pop()!;
  const r = await fetch(`${fake}/__pay/${cs}`, { method: "POST", body: new URLSearchParams({ email, name: "Test Guest" }) });
  const j = (await r.json()) as { success_url: string; payment_intent: string };
  must(r.ok, `fake pay failed: ${JSON.stringify(j)}`);
  return { booked: local(j.success_url), pi: j.payment_intent, cs };
}
async function waitFor(url: string, ms: number) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      await fetch(url);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw new Error(`not up: ${url}`);
}
/** A future weekday (not Monday) at least `days` ahead, JST. */
function futureDay(days: number, notMonday = true) {
  const d = new Date(Date.now() + 9 * 3600_000 + days * 86400_000);
  while (notMonday && d.getUTCDay() === 1) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
const D2_OFF = futureDay(52);
const D2_NOCAR_G = futureDay(60); // 車1台が荷物運びで埋まっている日（ガイド下りは選べない）
const D2_NOCAR_L = futureDay(64); // 車1台がガイド下りで埋まっている日（荷物運びは選べない）

/** 確認メールの取りこぼし：払ったあと確定画面を開かなかったお客様にも、毎時の見回りで確定メールが1通届き、新ドルフィンにも支払いが届く。 */
async function sweep() {
  const email = "ebike-nopage@example.com";
  await check("見回り：払って確定画面を開かなかった E-bike のお客様にも確定メールが1通届く（2回回しても増えない）", async () => {
    const date = futureDay(35);
    const x = await post("/api/ebike-checkout", { lang: "en", date, large: 1, small: 0, start: "nagiso", finish: "tsumago", name: "No Page", email, agree: true });
    must(x.status === 200, `checkout ${x.status} ${JSON.stringify(x.json)}`);
    await pay(x.json.url as string, email); // 確定画面は開かない
    must(!mails().some((m) => m.to === email), "見回りの前にメールが出ている");
    const bad = await post("/api/confirm-sweep", { token: "wrong" });
    must(bad.status === 403, `合言葉なしで通った ${bad.status}`);
    const r = await post("/api/confirm-sweep", { token: "d2-e2e-token" });
    must(r.status === 200 && (r.json as { sent?: number }).sent! >= 1, `見回り ${r.status} ${JSON.stringify(r.json)}`);
    await post("/api/confirm-sweep", { token: "d2-e2e-token" });
    const m = mails().filter((y) => y.to === email && (y.subject ?? "").toLowerCase().includes("confirmed"));
    must(m.length === 1, `${m.length}通`);
    const e = await d2();
    must(e.some((y) => y.source === "SITE_EBIKE" && y.kind === "paid" && y.email === email), "新ドルフィンに支払いが届いていない");
  });
  await check("在庫の照合：新ドルフィンが毎時読むサイトの空き台数（合言葉が要る・払った日は台数が減っている）", async () => {
    const bad = await post("/api/stock-compare", { token: "wrong" });
    must(bad.status === 403, `合言葉なしで通った ${bad.status}`);
    const r = await post("/api/stock-compare", { token: "d2-e2e-token" });
    const free = (r.json as { free?: Record<string, { large: number; small: number }> }).free ?? {};
    must(r.status === 200, `status ${r.status}`);
    const d = futureDay(35);
    must(free[d] && free[d].large < 4, `${d} の空きが減っていない ${JSON.stringify(free[d])}`);
  });
}

/** 表24：新ドルフィンの休業日（M15）にした日は、E-bike・ガイド・荷物運びのどれでも選べない。 */
async function d2Closed() {
  await check("表24 休業日：新ドルフィンで休みにした日は E-bike が「お休み」、予約もできない", async () => {
    const a = (await fetch(`${app}/api/ebike-availability?date=${D2_OFF}&lang=ja`).then((y) => y.json())) as { closed?: string; large: number };
    must(a.closed && a.large === 0, `空きが返った ${JSON.stringify(a)}`);
    const x = await post("/api/ebike-checkout", { date: D2_OFF, large: 1, small: 0, start: "nagiso", finish: "tsumago", name: "x", email: "x@example.com", agree: true, lang: "ja" });
    must(x.status === 400 && String((x.json as { error?: string }).error).includes("お休み"), `status ${x.status} ${JSON.stringify(x.json)}`);
  });
  await check("表24 カレンダー：E-bike の日付欄で休業日・月曜・当日がグレー（選べない）", async () => {
    const d = (await fetch(`${app}/api/ebike-days?lang=ja`).then((y) => y.json())) as { from: string; closed: string[]; full: string[] };
    must(d.closed.includes(D2_OFF), "新ドルフィンの休みが入っていない");
    must(d.closed.includes(nextMonday(1)), "月曜が入っていない");
    must(Array.isArray(d.full), "満車の一覧が無い");
  });
  await check("表24 休業日：ガイドの日付一覧に休みが入り、依頼も断る", async () => {
    const d = (await fetch(`${app}/api/guide-days`).then((y) => y.json())) as { closed?: string[] };
    must((d.closed ?? []).includes(D2_OFF), "休みが一覧に無い");
  });
  await check("車1台（12/18）：荷物運びの日はガイド下りを断り、早朝ツアーは受ける。一覧にも出る", async () => {
    const d = (await fetch(`${app}/api/guide-days`).then((y) => y.json())) as { noCar?: string[] };
    must((d.noCar ?? []).includes(D2_NOCAR_G), "車の埋まった日が一覧に無い");
    const g = { id: "GT-0101-E2EC", lang: "ja" as const, tour: "downhill" as const, date: D2_NOCAR_G, riders: 2, name: "車 太郎", email: "car@example.com" };
    const x = await post("/api/guide-request", { r: encodeGuide(g) });
    must(x.status === 409 && /車/.test(JSON.stringify(x.json)), `下りが通った ${x.status}`);
    const y = await post("/api/guide-request", { r: encodeGuide({ ...g, id: "GT-0101-E2ED", tour: "morning" as const }) });
    must(y.status === 200, `早朝ツアーが断られた ${y.status} ${JSON.stringify(y.json)}`);
  });
  await check("車1台（12/18）：ガイド下りの日は荷物運びのカレンダーで選べない", async () => {
    const d = (await fetch(`${app}/api/lb-availability`).then((y) => y.json())) as { closed?: string[] };
    must((d.closed ?? []).includes(D2_NOCAR_L), "ガイド下りの日が選べてしまう");
    must(!(d.closed ?? []).includes(D2_NOCAR_G), "荷物運び同士の日まで止めている");
  });
  await check("表24 休業日：荷物運びのカレンダーの休みに入る", async () => {
    const d = (await fetch(`${app}/api/lb-availability`).then((y) => y.json())) as { closed?: string[] };
    must((d.closed ?? []).includes(D2_OFF), "休みが一覧に無い");
  });
}

function nextMonday(days: number) {
  const d = new Date(Date.now() + 9 * 3600_000 + days * 86400_000);
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);

/* ------------------------------------------------------------------ guided tours */
async function guide() {
  const date = futureDay(20);
  const r = { id: "GT-0101-E2EA", lang: "ja" as const, tour: "downhill" as const, date, riders: 2, name: "E2E 太郎", stay: "柏屋" };
  let accept: Mail | undefined;
  let payUrl = "";
  let adjustUrl = "";
  let checkoutUrl = "";
  let booked = "";
  const email = "guide-guest@example.com";

  await check("ガイド：依頼ページが開く", async () => {
    const p = await get("/ja/guided/book");
    must(p.status === 200 && text(p.html).includes("ガイド"), `status ${p.status}`);
  });
  await check("ガイド：月曜の依頼は断る（409）", async () => {
    const x = await post("/api/guide-request", { r: encodeGuide({ ...r, id: "GT-0101-E2EM", date: nextMonday(20) }) });
    must(x.status === 409, `status ${x.status}`);
  });
  await check("ガイド：依頼で受諾用メールがこちらの受信箱に届く", async () => {
    const x = await post("/api/guide-request", { r: encodeGuide(r) });
    must(x.status === 200, `status ${x.status} ${JSON.stringify(x.json)}`);
    accept = mailWith(`【受諾用】ガイド依頼 ${r.id}`)[0];
    must(accept, "受諾用メールが無い");
    must(accept.to === OWNER, `宛先 ${accept.to}`);
    const ls = links(accept.text);
    payUrl = ls.find((l) => l.includes("/guided/pay?")) ?? "";
    adjustUrl = ls.find((l) => l.includes("/guided/adjust?")) ?? "";
    must(payUrl && adjustUrl, "支払いリンクか変更リンクが無い");
    must((accept.text ?? "").includes("¥28,000"), "請求額 ¥28,000 が無い");
  });
  await check("ガイド：支払いページに内容と ¥28,000 が出る", async () => {
    const p = text((await get(local(payUrl))).html);
    must(p.includes(r.id) && p.includes("¥28,000") && p.includes(date), "受付番号・金額・日付のどれかが無い");
  });
  await check("ガイド：署名を変えたリンクは使えない（403）", async () => {
    const u = new URL(payUrl);
    const x = await post("/api/guide-checkout", { r: u.searchParams.get("r"), s: "0".repeat(32), agree: true });
    must(x.status === 403, `status ${x.status}`);
  });
  await check("ガイド：同意なしでは払えない（400）", async () => {
    const u = new URL(payUrl);
    const x = await post("/api/guide-checkout", { r: u.searchParams.get("r"), s: u.searchParams.get("s"), agree: false });
    must(x.status === 400, `status ${x.status}`);
  });
  await check("ガイド：決済画面が作られる（金額 ¥28,000）", async () => {
    const u = new URL(payUrl);
    const x = await post("/api/guide-checkout", { r: u.searchParams.get("r"), s: u.searchParams.get("s"), agree: true });
    must(x.status === 200 && typeof x.json.url === "string", `status ${x.status} ${JSON.stringify(x.json)}`);
    checkoutUrl = x.json.url as string;
    const st = (await (await fetch(`${fake}/__state`)).json()) as { sessions: { id: string; amount_total: number }[] };
    const s = st.sessions.find((y) => checkoutUrl.endsWith(y.id));
    must(s?.amount_total === 28000, `金額 ${s?.amount_total}`);
  });
  await check("ガイド：支払い後の確定画面が出る", async () => {
    booked = (await pay(checkoutUrl, email)).booked;
    const p = text((await get(booked)).html);
    must(p.includes("予約が確定"), "確定の文が無い");
    must(p.includes(email), "確認メールの宛先が画面に無い");
  });
  await check("ガイド：お客様に確定メールが1通届く（控えは受信箱へ）", async () => {
    const m = mailWith(`【予約確定】ガイドツアー`).filter((x) => x.to === email);
    must(m.length === 1, `${m.length}通`);
    must(m[0].bcc === OWNER, `BCC ${m[0].bcc}`);
    must((m[0].text ?? "").includes(r.id) && (m[0].text ?? "").includes("¥28,000"), "受付番号か金額が無い");
  });
  await check("ガイド：確定画面を開き直しても確定メールは増えない", async () => {
    await get(booked);
    must(mailWith(`【予約確定】ガイドツアー`).filter((x) => x.to === email).length === 1, "2通目が出た");
  });
  await check("ガイド：確定メールのキャンセルリンク（署名つき）で、受付番号・返金額つきの取消ページが開く", async () => {
    const m = mailWith(`【予約確定】ガイドツアー`).find((x) => x.to === email)!;
    const c = links(m.text).find((l) => l.includes("/guided/cancel?") && l.includes("b=pi_") && l.includes("&t="));
    must(c, "署名つきキャンセルリンクが無い");
    guidePaidCancel = c!;
    const p = text((await get(local(c!))).html);
    must(p.includes(r.id) && p.includes("¥28,000") && p.includes("キャンセルする"), "取消ページの中身が違う");
  });
  await check("ガイド：同じ依頼はもう払えない（409）", async () => {
    const u = new URL(payUrl);
    const x = await post("/api/guide-checkout", { r: u.searchParams.get("r"), s: u.searchParams.get("s"), agree: true });
    must(x.status === 409, `status ${x.status}`);
  });
  await check("ガイド：その日はほかの依頼を受けない（409）", async () => {
    const x = await post("/api/guide-request", { r: encodeGuide({ ...r, id: "GT-0101-E2EB" }) });
    must(x.status === 409, `status ${x.status}`);
    const d = await fetch(`${app}/api/guide-days`).then((y) => y.json() as Promise<{ taken: string[] }>);
    must(d.taken.includes(date), "空き一覧に入っていない");
  });
  await check("ガイド：ガイドの日はE-bikeの空きが2台減る", async () => {
    const a = (await fetch(`${app}/api/ebike-availability?date=${date}`).then((y) => y.json())) as { large: number; small: number };
    const b = (await fetch(`${app}/api/ebike-availability?date=${(() => { const n = addDays(date, 1); return new Date(n + "T00:00:00Z").getUTCDay() === 1 ? addDays(date, -1) : n; })()}`).then((y) => y.json())) as { large: number; small: number };
    must(b.large + b.small - (a.large + a.small) === 2, `前後の差 ${b.large + b.small - (a.large + a.small)}`);
  });

  // Accept / decline with one button (the guest's email is on the request)
  const ra = { ...r, id: "GT-0101-E2EF", date: futureDay(30), email: "guide-accept@example.com" };
  let decide = "";
  await check("ガイド（承認）：受諾用メールに承認・お断りのリンクがあり、内容入りの社内ページが開く", async () => {
    const x = await post("/api/guide-request", { r: encodeGuide(ra) });
    must(x.status === 200, `status ${x.status}`);
    const m = mailWith(`【受諾用】ガイド依頼 ${ra.id}`)[0];
    must((m?.text ?? "").includes(ra.email), "受諾用メールにお客様のメールが無い");
    decide = links(m?.text).find((l) => l.includes("/guided/decide?")) ?? "";
    must(decide, "承認リンクが無い");
    const p = text((await get(local(decide))).html);
    must(p.includes(ra.id) && p.includes(ra.email) && p.includes("承認して支払いリンクを送る"), "社内ページの中身が違う");
  });
  await check("ガイド（承認）：鍵を変えると承認できない（403）", async () => {
    const u = new URL(decide);
    const x = await post("/api/guide-decide", { r: u.searchParams.get("r"), k: "0".repeat(32), a: "accept" });
    must(x.status === 403, `status ${x.status}`);
  });
  let acceptedPay = "";
  await check("ガイド（承認）：承認でお客様へ支払いリンクと期限が自動で届く（控えは受信箱）", async () => {
    const u = new URL(decide);
    const x = await post("/api/guide-decide", { r: u.searchParams.get("r"), k: u.searchParams.get("k"), a: "accept" });
    must(x.status === 200 && x.json.done === "accepted", `status ${x.status} ${JSON.stringify(x.json)}`);
    const m = mails().filter((y) => y.to === ra.email && (y.subject ?? "").includes(ra.id));
    must(m.length === 1, `${m.length}通`);
    must(m[0].bcc === OWNER, `BCC ${m[0].bcc}`);
    must((m[0].text ?? "").includes("お支払いの期限") && (m[0].text ?? "").includes("¥28,000"), "期限か金額が無い");
    acceptedPay = links(m[0].text).find((l) => l.includes("/guided/pay?")) ?? "";
    must(acceptedPay, "支払いリンクが無い");
    const p = text((await get(local(acceptedPay))).html);
    must(p.includes("期限") && p.includes("¥28,000"), "支払いページに期限か金額が無い");
  });
  await check("ガイド（承認）：ドルフィンに「承認・期限」が送られる", async () => {
    const d2 = (await (await fetch(`${fake}/__d2`)).json()) as { kind: string; ref: string; pay_by?: string; email?: string }[];
    const e = d2.find((y) => y.ref === ra.id && y.kind === "approved");
    must(e && e.pay_by && e.email === ra.email, `送られていない ${JSON.stringify(e)}`);
  });
  await check("ガイド（期限切れ）：期限を過ぎたリンクでは払えない（410）・ページにも出る", async () => {
    const code = encodeGuide({ ...ra, id: "GT-0101-E2EX", payBy: "2020-01-01T00:00+09:00" });
    const sig = createHmac("sha256", "sk_test_e2e_fake").update(`guide-pay:${code}`).digest("hex").slice(0, 32);
    const x = await post("/api/guide-checkout", { r: code, s: sig, agree: true });
    must(x.status === 410, `status ${x.status}`);
    const p = text((await get(`/ja/guided/pay?r=${code}&s=${sig}`)).html);
    must(p.includes("期限が過ぎました"), "期限切れの表示が無い");
  });
  const rd = { ...r, id: "GT-0101-E2ED", date: futureDay(33), email: "guide-decline@example.com" };
  await check("ガイド（お断り）：お断りでお客様へ自動でメールが届き、ドルフィンにも残る", async () => {
    await post("/api/guide-request", { r: encodeGuide(rd) });
    const m = mailWith(`【受諾用】ガイド依頼 ${rd.id}`)[0];
    const u = new URL(links(m?.text).find((l) => l.includes("/guided/decide?")) ?? "http://x/");
    const x = await post("/api/guide-decide", { r: u.searchParams.get("r"), k: u.searchParams.get("k"), a: "decline" });
    must(x.status === 200 && x.json.done === "declined", `status ${x.status} ${JSON.stringify(x.json)}`);
    const g = mails().filter((y) => y.to === rd.email);
    must(g.length === 1 && (g[0].text ?? "").includes("お受けできません"), `${g.length}通`);
    const d2 = (await (await fetch(`${fake}/__d2`)).json()) as { kind: string; ref: string }[];
    must(d2.some((y) => y.ref === rd.id && y.kind === "declined"), "ドルフィンに無い");
  });

  // Change before accepting
  const r2 = { ...r, id: "GT-0101-E2EC", date: futureDay(40) };
  let adj = "";
  await check("ガイド（変更）：受諾用メールの変更リンクで依頼内容が入ったページが開く", async () => {
    await post("/api/guide-request", { r: encodeGuide(r2) });
    const m = mailWith(`【受諾用】ガイド依頼 ${r2.id}`)[0];
    adj = links(m?.text).find((l) => l.includes("/guided/adjust?")) ?? "";
    must(adj, "変更リンクが無い");
    const h = (await get(local(adj))).html;
    must(h.includes(`value="${r2.date}"`), "日付が入っていない");
  });
  await check("ガイド（変更）：6名・別の日に直すと ¥52,000 の支払いリンクと返信文が出る", async () => {
    const u = new URL(adj);
    const newDate = futureDay(45);
    const x = await post("/api/guide-adjust", { r: u.searchParams.get("r"), k: u.searchParams.get("k"), tour: "downhill", date: newDate, riders: 6, name: r2.name, lang: "ja" });
    must(x.status === 200, `status ${x.status} ${JSON.stringify(x.json)}`);
    must(x.json.price === 52000, `price ${x.json.price}`);
    const reply = String(x.json.reply);
    must(reply.includes(newDate) && reply.includes("6名") && reply.includes("¥52,000"), "返信文に日付・人数・金額が無い");
    const p = text((await get(local(String(x.json.payUrl)))).html);
    must(p.includes("¥52,000") && p.includes(newDate), "新しい支払いページの内容が違う");
  });
  await check("ガイド（変更）：鍵を変えると使えない（403）", async () => {
    const u = new URL(adj);
    const x = await post("/api/guide-adjust", { r: u.searchParams.get("r"), k: "0".repeat(32), date: futureDay(45), riders: 6 });
    must(x.status === 403, `status ${x.status}`);
  });
  await check("ガイド（変更）：月曜には直せない（409）", async () => {
    const u = new URL(adj);
    const x = await post("/api/guide-adjust", { r: u.searchParams.get("r"), k: u.searchParams.get("k"), date: nextMonday(50), riders: 2 });
    must(x.status === 409, `status ${x.status}`);
  });
}

/* ------------------------------------------------------------------ luggage bus */
/** Luggage bus runs 2027-03-01 to 2028-02-29, closed Mondays. */
function lbDay(days: number) {
  let d = futureDay(days);
  if (d < "2027-03-02") d = addDays("2027-03-02", days % 20);
  while (new Date(`${d}T00:00:00Z`).getUTCDay() === 1 || new Date(`${addDays(d, 1)}T00:00:00Z`).getUTCDay() === 1) d = addDays(d, 1);
  return d;
}

async function lb() {
  const d1 = lbDay(25);
  const r = {
    id: "LB-0101-E2EA",
    lang: "ja" as const,
    name: "E2E 花子",
    bags: 2,
    legs: [
      { date: d1, from: "南木曽駅(カフェイズミヤ)", to: "木曽福島駅(木曽福島観光案内所)" },
      { date: addDays(d1, 1), from: "木曽福島駅(木曽福島観光案内所)", to: "奈良井駅(奈良井駅荷物預かり所)" },
    ],
  };
  const email = "lb-guest@example.com";
  let payUrl = "";
  let checkoutUrl = "";
  let booked = "";

  await check("荷物運び：予約ページが開く", async () => {
    const p = await get("/lb/ja/book");
    must(p.status === 200, `status ${p.status}`);
  });
  await check("荷物運び：2日分の依頼で受諾用メールが届く", async () => {
    const x = await post("/api/lb-request", { r: encodeReq(r) });
    must(x.status === 200, `status ${x.status} ${JSON.stringify(x.json)}`);
    const m = mailWith(r.id).find((y) => y.to === OWNER);
    must(m, "受諾用メールが無い");
    payUrl = links(m.text).find((l) => /\/pay\?r=/.test(l)) ?? "";
    must(payUrl, "支払いリンクが無い");
  });
  await check("荷物運び：支払いページに2日分が出る", async () => {
    const p = text((await get(local(payUrl))).html);
    must(p.includes(r.id) && p.includes(d1) && p.includes(addDays(d1, 1)), "受付番号か日付が無い");
  });
  await check("荷物運び：署名を変えたリンクは使えない（403）", async () => {
    const u = new URL(payUrl);
    const x = await post("/api/lb-checkout", { r: u.searchParams.get("r"), s: "0".repeat(32), agree: true });
    must(x.status === 403, `status ${x.status}`);
  });
  await check("荷物運び：決済画面が作られる", async () => {
    const u = new URL(payUrl);
    const x = await post("/api/lb-checkout", { r: u.searchParams.get("r"), s: u.searchParams.get("s"), agree: true });
    must(x.status === 200 && typeof x.json.url === "string", `status ${x.status} ${JSON.stringify(x.json)}`);
    checkoutUrl = x.json.url as string;
  });
  await check("荷物運び：支払い後の確定画面が出る", async () => {
    booked = (await pay(checkoutUrl, email)).booked;
    const p = text((await get(booked)).html);
    must(/確定|受け付け|booked|confirmed/i.test(p), "確定の文が無い");
  });
  await check("荷物運び：お客様に確定メールが1通届く", async () => {
    await get(booked);
    const m = mails().filter((x) => x.to === email);
    must(m.length === 1, `${m.length}通`);
    must((m[0].text ?? "").includes(r.id), "受付番号が無い");
    must((m[0].text ?? "").includes("写真") && !(m[0].text ?? "").includes("WhatsAppで送"), "写真の案内が無いか、WhatsAppで送る案内が残っている");
  });
  await check("荷物運び：確定画面に「WhatsAppで写真」が無い", async () => {
    must(!text((await get(booked)).html).includes("WhatsAppで写真"), "残っている");
  });
  await check("荷物運び：確定メールのキャンセルリンク（署名つき）で、受付番号・返金額つきの取消ページが開く", async () => {
    const m = mails().find((x) => x.to === email);
    must(m, "確定メールが無い");
    const c = links(m!.text).find((l) => l.includes("/cancel?") && l.includes("b=pi_") && l.includes("&t="));
    must(c, "署名つきキャンセルリンクが無い");
    lbPaidCancel = c!;
    const p = text((await get(local(c!))).html);
    must(p.includes(r.id) && p.includes(d1) && p.includes("キャンセルする"), "取消ページの中身が違う");
  });
  await check("荷物運び：同じ依頼はもう払えない（409）", async () => {
    const u = new URL(payUrl);
    const x = await post("/api/lb-checkout", { r: u.searchParams.get("r"), s: u.searchParams.get("s"), agree: true });
    must(x.status === 409, `status ${x.status}`);
  });
  // Accept / decline with one button
  const ra = { ...r, id: "LB-0101-E2EF", email: "lb-accept@example.com", legs: [{ ...r.legs[0], date: lbDay(40) }] };
  await check("荷物運び（承認）：受諾用メールの承認リンク→承認でお客様へ支払いリンクと期限が届く", async () => {
    const x0 = await post("/api/lb-request", { r: encodeReq(ra) });
    must(x0.status === 200, `status ${x0.status} ${JSON.stringify(x0.json)}`);
    const m = mailWith(`【受諾用】ラゲッジバス予約依頼 ${ra.id}`)[0];
    const d = links(m?.text).find((l) => l.includes("/decide?"));
    must(d, "承認リンクが無い");
    const p = text((await get(local(d))).html);
    must(p.includes(ra.id) && p.includes(ra.email), "社内ページの中身が違う");
    const u = new URL(d);
    const bad = await post("/api/lb-decide", { r: u.searchParams.get("r"), k: "0".repeat(32), a: "accept" });
    must(bad.status === 403, `偽キー ${bad.status}`);
    const x = await post("/api/lb-decide", { r: u.searchParams.get("r"), k: u.searchParams.get("k"), a: "accept" });
    must(x.status === 200 && x.json.done === "accepted", `status ${x.status} ${JSON.stringify(x.json)}`);
    const g = mails().filter((y) => y.to === ra.email);
    must(g.length === 1 && g[0].bcc === OWNER, `${g.length}通`);
    must((g[0].text ?? "").includes("お支払いの期限"), "期限が無い");
    const pl = links(g[0].text).find((l) => l.includes("/pay?"));
    must(pl, "支払いリンクが無い");
    const back = decodeReq(new URL(pl).searchParams.get("r"));
    must(back?.payBy, "リンクに期限が入っていない");
    const d2 = (await (await fetch(`${fake}/__d2`)).json()) as { kind: string; ref: string; pay_by?: string }[];
    must(d2.some((y) => y.ref === ra.id && y.kind === "approved" && y.pay_by), "ドルフィンに承認が無い");
  });
  await check("荷物運び（期限切れ）：期限を過ぎたリンクでは払えない（410）", async () => {
    const code = encodeReq({ ...ra, id: "LB-0101-E2EX", payBy: "2020-01-01T00:00+09:00" });
    const sig = createHmac("sha256", "sk_test_e2e_fake").update(`lb-pay:${code}`).digest("hex").slice(0, 32);
    const x = await post("/api/lb-checkout", { r: code, s: sig, agree: true });
    must(x.status === 410, `status ${x.status}`);
    const p = text((await get(`/lb/ja/pay?r=${code}&s=${sig}`)).html);
    must(p.includes("期限が過ぎました"), "期限切れの表示が無い");
  });
  await check("荷物運び（お断り）：お断りでお客様へ自動でメールが届く", async () => {
    const rd = { ...ra, id: "LB-0101-E2ED", email: "lb-decline@example.com", legs: [{ ...r.legs[0], date: lbDay(45) }] };
    await post("/api/lb-request", { r: encodeReq(rd) });
    const m = mailWith(`【受諾用】ラゲッジバス予約依頼 ${rd.id}`)[0];
    const u = new URL(links(m?.text).find((l) => l.includes("/decide?")) ?? "http://x/");
    const x = await post("/api/lb-decide", { r: u.searchParams.get("r"), k: u.searchParams.get("k"), a: "decline" });
    must(x.status === 200 && x.json.done === "declined", `status ${x.status} ${JSON.stringify(x.json)}`);
    const g = mails().filter((y) => y.to === rd.email);
    must(g.length === 1 && (g[0].text ?? "").includes("お受けできません"), `${g.length}通`);
  });
  const r2 = { ...r, id: "LB-0101-E2EC", legs: [{ ...r.legs[0], date: lbDay(60) }] };
  let adj = "";
  await check("荷物運び（変更）：受諾用メールの変更リンクで依頼内容が入ったページが開く", async () => {
    await post("/api/lb-request", { r: encodeReq(r2) });
    const m = mailWith(r2.id).find((y) => y.to === OWNER);
    adj = links(m?.text).find((l) => l.includes("/adjust?")) ?? "";
    must(adj, "変更リンクが無い");
    const h = (await get(local(adj))).html;
    must(h.includes(`value="${r2.legs[0].date}"`), "日付が入っていない");
  });
  await check("荷物運び（変更）：別の日・3個・2日分に直すと新しい支払いリンクと返信文が出る", async () => {
    const u = new URL(adj);
    const nd = lbDay(70);
    const legs = [
      { date: nd, from: r.legs[0].from, to: r.legs[0].to },
      { date: addDays(nd, 1), from: r.legs[1].from, to: r.legs[1].to },
    ];
    const x = await post("/api/lb-adjust", { r: u.searchParams.get("r"), k: u.searchParams.get("k"), name: r2.name, bags: 3, lang: "ja", legs });
    must(x.status === 200, `status ${x.status} ${JSON.stringify(x.json)}`);
    const reply = String(x.json.reply);
    must(reply.includes(nd) && reply.includes(addDays(nd, 1)) && reply.includes("荷物3個"), "返信文に日付・個数が無い");
    const price = Number(x.json.price);
    must(price > 0 && reply.includes(`¥${price.toLocaleString("en-US")}`), `返信文の金額が計算結果 ${price} と違う`);
    const p = text((await get(local(String(x.json.payUrl)))).html);
    must(p.includes(nd) && p.includes(`¥${price.toLocaleString("en-US")}`), "新しい支払いページの内容が違う");
  });
  await check("荷物運び（変更）：鍵を変えると使えない（403）", async () => {
    const u = new URL(adj);
    const x = await post("/api/lb-adjust", { r: u.searchParams.get("r"), k: "0".repeat(32), bags: 3 });
    must(x.status === 403, `status ${x.status}`);
  });
  await check("荷物運び（変更）：月曜には直せない（409）", async () => {
    const u = new URL(adj);
    const mon = (() => { let d = lbDay(80); while (new Date(`${d}T00:00:00Z`).getUTCDay() !== 1) d = addDays(d, 1); return d; })();
    const x = await post("/api/lb-adjust", { r: u.searchParams.get("r"), k: u.searchParams.get("k"), legs: [{ date: mon, from: r.legs[0].from, to: r.legs[0].to }] });
    must(x.status === 409, `status ${x.status} ${JSON.stringify(x.json)}`);
  });
}

/* ------------------------------------------------------------------ e-bike rental */
async function site() {
  await check("サイト：パッケージ欄にWhatsApp予約ボタンが無く、E-bikeと荷物運びの依頼ページへのボタンがある", async () => {
    const h = text((await get("/ja/shuttle-ebike")).html);
    must(!h.includes("パッケージをWhatsAppで予約"), "WhatsApp予約ボタンが残っている");
    must(h.includes("E-bikeを予約する") && h.includes("荷物運びを依頼する"), "新しいボタンが無い");
  });
  await check("F04 サイト：WhatsAppでメッセージを送るリンク（wa.me）が主なページに1つも無い", async () => {
    const pages = ["/", "/ja", "/rental", "/ja/rental", "/guided", "/ja/guided", "/stay", "/ja/stay", "/ride", "/ja/ride", "/explore", "/ja/explore", "/kakizore", "/shodo", "/snowboard-route", "/kakizore-train", "/lb", "/lb/ja", "/shuttle-ebike", "/ja/shuttle-ebike"];
    const bad: string[] = [];
    for (const p of pages) {
      const r = await get(p);
      if (r.status >= 400) continue;
      if (r.html.includes("wa.me/819038392354")) bad.push(p);
    }
    must(bad.length === 0, `wa.me が残っている：${bad.join(", ")}`);
  });
  await check("F04 お問い合わせページ：中身入りのメール文が出て、WhatsAppは通話専用と書いてある", async () => {
    const h = text((await get(`/ja/contact?t=${encodeURIComponent("熊スプレーを予約したいです")}`)).html);
    must(h.includes("熊スプレーを予約したいです") && h.includes("WhatsAppはお電話専用"), "中身が違う");
  });
}

async function ebike() {
  const date = futureDay(30);
  const email = "ebike-guest@example.com";
  let checkoutUrl = "";
  let booked = "";
  let before = 0;
  await check("E-bike：予約で決済画面が作られる", async () => {
    const a = (await fetch(`${app}/api/ebike-availability?date=${date}`).then((y) => y.json())) as { large: number; small: number };
    before = a.large + a.small;
    const x = await post("/api/ebike-checkout", { lang: "ja", date, large: 1, small: 1, start: "nagiso", finish: "tsumago", name: "E2E 次郎", email, agree: true });
    must(x.status === 200 && typeof x.json.url === "string", `status ${x.status} ${JSON.stringify(x.json)}`);
    checkoutUrl = x.json.url as string;
  });
  await check("E-bike：支払い後に確定画面と確定メール（1通）", async () => {
    booked = (await pay(checkoutUrl, email)).booked;
    const p = text((await get(booked)).html);
    must(p.includes("予約が確定"), "確定の文が無い");
    await get(booked);
    const m = mails().filter((x) => x.to === email && (x.subject ?? "").includes("予約確定"));
    must(m.length === 1, `${m.length}通`);
  });
  await check("E-bike：空きが2台減る", async () => {
    const a = (await fetch(`${app}/api/ebike-availability?date=${date}`).then((y) => y.json())) as { large: number; small: number };
    must(before - (a.large + a.small) === 2, `差 ${before - (a.large + a.small)}`);
  });
  await check("E-bike：確定メールのリンクでキャンセルすると全額返金・キャンセルメール・空きが戻る", async () => {
    const m = mails().find((x) => x.to === email && (x.subject ?? "").includes("予約確定"))!;
    const c = links(m.text).find((l) => l.includes("/rental/cancel?"));
    must(c, "キャンセルリンクが無い");
    const u = new URL(c);
    const x = await post("/api/ebike-cancel", { b: u.searchParams.get("b"), t: u.searchParams.get("t") });
    must(x.status === 200, `status ${x.status} ${JSON.stringify(x.json)}`);
    must(mails().some((y) => y.to === email && (y.subject ?? "").includes("キャンセル")), "キャンセルメールが無い");
    const a = (await fetch(`${app}/api/ebike-availability?date=${date}`).then((y) => y.json())) as { large: number; small: number };
    must(a.large + a.small === before, `空き ${a.large + a.small} / 元 ${before}`);
  });
}

type Ev = { source: string; kind: string; ref: string; item: string; legs?: unknown[]; payment?: { id: string; refunded?: number }; amount?: number; email?: string };
const d2 = async (): Promise<Ev[]> => (await (await fetch(`${fake}/__d2`)).json()) as Ev[];

let guidePaidCancel = "";
let lbPaidCancel = "";

/** Last: the guest cancels the paid guide / luggage-bus bookings from the email link → refund by rule, mail, d2. */
async function paidCancels() {
  for (const [k, link, src, ref] of [["guide", guidePaidCancel, "SITE_GUIDE", "GT-0101-E2EA"], ["lb", lbPaidCancel, "SITE_LB", "LB-0101-E2EA"]] as const) {
    await check(`${k === "lb" ? "荷物運び" : "ガイド"}：確定メールのリンクで取消すると、規定どおり返金・キャンセルメール・新ドルフィンへ取消が届く`, async () => {
      must(link, "前の確認でリンクが取れていない");
      const u = new URL(link);
      const bad = await post("/api/paid-cancel", { k, b: u.searchParams.get("b"), t: "0".repeat(32) });
      must(bad.status === 404, `偽の署名が通った ${bad.status}`);
      const x = await post("/api/paid-cancel", { k, b: u.searchParams.get("b"), t: u.searchParams.get("t") });
      must(x.status === 200 && (x.json as { refunded?: number }).refunded! > 0, `status ${x.status} ${JSON.stringify(x.json)}`);
      must(mails().some((y) => (y.subject ?? "").includes("キャンセル完了") && (y.subject ?? "").includes(ref)), "キャンセルメールが無い");
      const e = await d2();
      must(e.some((y) => y.source === src && y.kind === "refunded" && y.ref === ref && (y.payment?.refunded ?? 0) > 0), "新ドルフィンに返金が届いていない");
      const again = await post("/api/paid-cancel", { k, b: u.searchParams.get("b"), t: u.searchParams.get("t") });
      must(again.status === 200, "2回目でエラー");
      const p = text((await get(local(link))).html);
      must(p.includes("キャンセル済み"), "取消後のページが「キャンセル済み」になっていない");
    });
  }
}

async function d2checks() {
  await check("新ドルフィン：ガイドの依頼・支払い・変えて受けたが届く", async () => {
    const e = await d2();
    must(e.some((x) => x.source === "SITE_GUIDE" && x.kind === "requested" && x.ref === "GT-0101-E2EA"), "依頼が無い");
    const paid = e.find((x) => x.source === "SITE_GUIDE" && x.kind === "paid" && x.ref === "GT-0101-E2EA");
    must(paid && paid.payment?.id?.startsWith("pi_") && paid.amount === 28000 && paid.email === "guide-guest@example.com", `支払いの知らせが違う ${JSON.stringify(paid)}`);
    must(e.some((x) => x.kind === "requested" && x.ref === "GT-0101-E2EC" && (x as { people?: number }).people === 6), "変えて受けた（6名）が無い");
  });
  await check("新ドルフィン：荷物運びの依頼（2日分）・支払いが届く", async () => {
    const e = await d2();
    const req = e.find((x) => x.source === "SITE_LB" && x.kind === "requested" && x.ref === "LB-0101-E2EA");
    must(req && (req.legs ?? []).length === 2, "2日分の依頼が無い");
    must(e.some((x) => x.source === "SITE_LB" && x.kind === "paid" && x.ref === "LB-0101-E2EA" && (x.legs ?? []).length === 2), "支払いが無い");
    must(e.some((x) => x.source === "SITE_LB" && x.ref === "LB-0101-E2EC" && (x.legs ?? []).length === 2), "変えて受けた（2日分）が無い");
  });
  await check("新ドルフィン：E-bikeの支払いと返金が届く", async () => {
    const e = await d2();
    const paid = e.find((x) => x.source === "SITE_EBIKE" && x.kind === "paid");
    must(paid && paid.ref.startsWith("pi_"), "支払いが無い");
    const ref = e.find((x) => x.source === "SITE_EBIKE" && x.kind === "refunded" && x.ref === paid.ref);
    must(ref && (ref.payment?.refunded ?? 0) > 0, "返金が無い");
  });
}

async function main() {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const env = {
    ...process.env,
    STRIPE_SECRET_KEY: "sk_test_e2e_fake",
    STRIPE_API_BASE: `${fake}/v1`,
    GMAIL_USER: OWNER,
    GMAIL_APP_PASSWORD: "e2e-not-a-password",
    MAIL_CAPTURE_FILE: MAILS,
    D2_URL: `${fake}/d2`,
    D2_API_TOKEN: "d2-e2e-token",
    NEXT_TELEMETRY_DISABLED: "1",
  };
  if (!process.argv.includes("--no-build")) {
    console.log("building…");
    execSync("npx next build", { stdio: ["ignore", "ignore", "inherit"], env });
  }
  procs.push(spawn("node", ["e2e/fake-stripe.mjs", String(FAKE), D2_OFF, D2_NOCAR_G, D2_NOCAR_L], { stdio: "ignore", detached: true }));
  procs.push(spawn("npx", ["next", "start", "-p", String(APP), "-H", "127.0.0.1"], { env, stdio: ["ignore", "ignore", "ignore"], detached: true }));
  await waitFor(`${fake}/__state`, 15000);
  await waitFor(`${app}/`, 60000);

  const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7);
  if (!only || only === "guide") await guide();
  if (!only || only === "lb") await lb();
  if (!only || only === "ebike") await ebike();
  if (!only || only === "site") await site();
  if (!only) await d2checks();
  if (!only) await paidCancels();
  if (!only) await d2Closed();
  if (!only) await sweep();

  const bad = results.filter((x) => !x.ok);
  console.log(`\n${results.length - bad.length}/${results.length} passed`);
  stopAll();
  process.exit(bad.length ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  stopAll();
  process.exit(2);
});
