/** 予約依頼(Gmail)・支払いリンク・キャンセル依頼のテスト(2026-12-13)。 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeReq, decodeReq, newReqId, requestMail, cancelMail, lbCancelRefund, mailtoHref, LB_MAIL } from "../src/lib/lb-request";

const r = {
  id: "LB-1213-K7QX",
  lang: "ja" as const,
  date: "2027-03-10",
  from: "南木曽駅（イズミヤ）",
  to: "奈良井駅",
  bags: 2,
  name: "山田 太郎",
  toBooking: "Yamada",
};

test("受付コードは往復で同じ中身に戻る(日本語も)", () => {
  const back = decodeReq(encodeReq(r));
  assert.deepEqual(back, { ...r, fromBooking: undefined, fromPlace: undefined, toPlace: undefined });
});

test("壊れた・おかしな受付コードは使えない", () => {
  assert.equal(decodeReq(""), null);
  assert.equal(decodeReq("abc$"), null);
  assert.equal(decodeReq(encodeReq({ ...r, bags: 21 })), null);
  assert.equal(decodeReq(encodeReq({ ...r, id: "X" })), null);
  assert.equal(decodeReq(encodeReq({ ...r, date: "3/10" })), null);
});

test("受付番号の形", () => {
  const id = newReqId(new Date("2026-12-13T03:00:00Z"));
  assert.match(id, /^LB-1213-[A-Z0-9]{4}$/);
});

test("予約依頼メールに受付番号・日付・区間・個数・氏名・金額が入る", () => {
  const m = requestMail(r, { total: 8000, list: 10000, nextDay: false });
  assert.match(m.subject, /^【予約依頼】.*LB-1213-K7QX/);
  for (const s of ["LB-1213-K7QX", "2027-03-10", "南木曽駅（イズミヤ）", "奈良井駅", "2個", "山田 太郎", "¥8,000", "¥10,000", "届け先の宿の予約名：Yamada"])
    assert.ok(m.body.includes(s), s);
  const href = mailtoHref(m);
  assert.ok(href.startsWith(`mailto:${LB_MAIL}?subject=`));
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
