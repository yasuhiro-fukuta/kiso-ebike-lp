/** 予約依頼(Gmail)・支払いリンク・キャンセル依頼のテスト(2026-12-13)。何日分でも1件の依頼。 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeReq, decodeReq, newReqId, requestMail, cancelMail, lbCancelRefund, mailtoHref, LB_MAIL } from "../src/lib/lb-request";
import { firstShortDay, maxBagsForTrip } from "../src/lib/lb-legs";
import { stripeUsed } from "../src/app/lb-capacity-server";

const r = {
  id: "LB-1213-K7QX",
  lang: "ja" as const,
  name: "山田 太郎",
  bags: 2,
  legs: [
    { date: "2027-03-10", from: "南木曽駅（イズミヤ）", to: "奈良井駅", toBooking: "Yamada" },
    { date: "2027-03-11", from: "奈良井駅", to: "木曽福島駅", fromPlace: "宿A" },
  ],
};

test("受付コードは往復で同じ中身に戻る(日本語・2日分)", () => {
  const back = decodeReq(encodeReq(r))!;
  assert.equal(back.id, r.id);
  assert.equal(back.name, r.name);
  assert.equal(back.bags, 2);
  assert.equal(back.legs.length, 2);
  assert.equal(back.legs[0].toBooking, "Yamada");
  assert.equal(back.legs[1].fromPlace, "宿A");
  assert.equal(back.legs[1].date, "2027-03-11");
});

test("壊れた・おかしな受付コードは使えない", () => {
  assert.equal(decodeReq(""), null);
  assert.equal(decodeReq("abc$"), null);
  assert.equal(decodeReq(encodeReq({ ...r, bags: 21 })), null);
  assert.equal(decodeReq(encodeReq({ ...r, id: "X" })), null);
  assert.equal(decodeReq(encodeReq({ ...r, legs: [] })), null);
  assert.equal(decodeReq(encodeReq({ ...r, legs: Array(8).fill(r.legs[0]) })), null);
  assert.equal(decodeReq(encodeReq({ ...r, legs: [{ ...r.legs[0], date: "3/10" }] })), null);
});

test("受付番号の形", () => {
  assert.match(newReqId(new Date("2026-12-13T03:00:00Z")), /^LB-1213-[A-Z0-9]{4}$/);
});

test("予約依頼メールに2日分の日付・区間・金額と合計が入る", () => {
  const m = requestMail(r, [
    { total: 8000, list: 10000, nextDay: false },
    { total: 6000, list: 7500, nextDay: false },
  ]);
  assert.match(m.subject, /^【予約依頼】.*2027-03-10〜2027-03-11（2日分）.*LB-1213-K7QX/);
  for (const s of ["LB-1213-K7QX", "■ 1日目 2027-03-10", "■ 2日目 2027-03-11", "奈良井駅（宿A）", "2個", "山田 太郎", "¥8,000", "¥6,000", "合計の目安：¥14,000（定価 ¥17,500）", "届け先の宿の予約名：Yamada"])
    assert.ok(m.body.includes(s), s);
  assert.ok(mailtoHref(m).startsWith(`mailto:${LB_MAIL}?subject=`));
});

test("何日分の空き：前の日の分も数える（翌日届けは2日使う）", () => {
  const av = { closed: [], used: { "2027-03-11": 15 } };
  const days = [
    { date: "2027-03-10", nextDay: true },
    { date: "2027-03-11", nextDay: false },
  ];
  // 11日は 15 + 1日目の翌日届け b + 2日目 b ≤ 20 → b ≤ 2
  assert.equal(maxBagsForTrip(av, days, 20), 2);
  assert.equal(firstShortDay(av, days, 3), 1);
  assert.equal(firstShortDay(av, days, 2), -1);
});

test("決済済みの何日分の予約は、各日の個数として数える", async () => {
  const used: Record<string, number> = {};
  const fake = async () => ({
    data: [
      { metadata: { service: "luggage_bus", date: "2027-03-10", bags: "2", legs: "2027-03-10|2|1;2027-03-11|2|0" }, latest_charge: { refunded: false, amount_refunded: 0 }, amount_received: 14000 },
      { metadata: { service: "luggage_bus", date: "2027-03-12", bags: "3" }, latest_charge: { refunded: false, amount_refunded: 0 }, amount_received: 6000 },
    ],
    has_more: false,
  });
  await stripeUsed(fake as never, used);
  assert.deepEqual(used, { "2027-03-10": 2, "2027-03-11": 4, "2027-03-12": 3 });
});

test("キャンセルの返金：7日前まで全額、6日前から返金なし、過ぎたら過ぎた", () => {
  assert.equal(lbCancelRefund("2027-03-10", "2027-03-03"), "full");
  assert.equal(lbCancelRefund("2027-03-10", "2027-03-04"), "none");
  assert.equal(lbCancelRefund("2027-03-10", "2027-03-10"), "none");
  assert.equal(lbCancelRefund("2027-03-10", "2027-03-11"), "past");
  const m = cancelMail("ja", { date: "2027-03-10", name: "山田", route: "", bags: "", reason: "" }, "全額返金（7日前まで）");
  assert.match(m.subject, /^【キャンセル依頼】/);
  assert.ok(m.body.includes("全額返金"));
});
