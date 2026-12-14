/** ガイド依頼（2026-12-13）：料金はページの表どおり・受付コード・返金のきまり・メール本文。 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { TOURS, tourOf } from "../src/app/guide-booking";
import { encodeGuide, decodeGuide, guideRequestMail, guideRefund, newGuideId, guideCancelMail } from "../src/lib/guide-request";

test("木曽川ダウンヒルの料金はページの表と同じ（2〜6名）", () => {
  const t = tourOf("downhill")!;
  const page: Record<number, [number, number]> = { 2: [56000, 28000], 3: [68000, 34000], 4: [80000, 40000], 5: [92000, 46000], 6: [104000, 52000] };
  for (const [n, [list, price]] of Object.entries(page)) {
    assert.equal(t.list(Number(n)), list, `定価 ${n}名`);
    assert.equal(t.price(Number(n)), price, `キャンペーン ${n}名`);
  }
  assert.equal(t.minRiders, 2);
  assert.equal(t.maxRiders, 6);
});

test("早朝ツアーはガイド¥4,000＋1人¥2,000（ページの例：2名¥8,000・4名¥12,000）", () => {
  const t = tourOf("morning")!;
  assert.equal(t.price(2), 8000);
  assert.equal(t.price(4), 12000);
  assert.equal(TOURS.length, 2);
});

test("受付コードは往復で戻り、おかしなものは使えない", () => {
  const r = { id: "GT-1213-AB2C", lang: "ja" as const, tour: "downhill" as const, date: "2027-04-10", riders: 4, name: "山田 太郎", stay: "柏屋" };
  const back = decodeGuide(encodeGuide(r))!;
  assert.equal(back.name, "山田 太郎");
  assert.equal(back.stay, "柏屋");
  assert.equal(decodeGuide(encodeGuide({ ...r, riders: 1 })), null); // ダウンヒルは2名から
  assert.equal(decodeGuide(encodeGuide({ ...r, id: "X" })), null);
  assert.equal(decodeGuide("bad$"), null);
  assert.match(newGuideId(new Date("2026-12-13T03:00:00Z")), /^GT-1213-[A-Z0-9]{4}$/);
});

test("依頼メールに受付番号・ツアー・日付・人数・料金が入る", () => {
  const m = guideRequestMail({ id: "GT-1213-AB2C", lang: "ja", tour: "downhill", date: "2027-04-10", riders: 4, name: "山田" });
  assert.match(m.subject, /^【ガイド依頼】木曽川ダウンヒル.*2027-04-10 4名（GT-1213-AB2C）/);
  assert.ok(m.body.includes("¥40,000（定価 ¥80,000）"));
});

test("返金のきまり：3日前まで全額・2日前〜前日半額・当日なし", () => {
  assert.equal(guideRefund("2027-04-10", "2027-04-07"), "full");
  assert.equal(guideRefund("2027-04-10", "2027-04-08"), "half");
  assert.equal(guideRefund("2027-04-10", "2027-04-09"), "half");
  assert.equal(guideRefund("2027-04-10", "2027-04-10"), "none");
  assert.equal(guideRefund("2027-04-10", "2027-04-11"), "past");
});

test("cancel mail carries the request no.", () => {
  const m = guideCancelMail("ja", { id: "GT-1214-VWS3", date: "2026-12-29", name: "福田", tour: "downhill", reason: "" }, "全額返金");
  assert.ok(m.subject.includes("GT-1214-VWS3") && m.body.includes("受付番号：GT-1214-VWS3"));
});
