/** 2026-12-01 社長：休み・満室・1日20個・個数のグレーアウト・6〜20個の料金。
 *  実行: npm test */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { estimate, posOf, LINE, DAY_CAPACITY, MAX_FARE_BAGS, type AreaKey } from "../src/app/luggage-bus";
import { dayStatus, roomFor, addBooking, normIso, isClosedDay, type LbAvailability } from "../src/app/lb-availability";
import { parseCsv, closedFromRows, manualFromRows } from "../src/app/lb-capacity-server";

test("6〜20個の料金：定価＝5個の定価＋(個数−5)×1,000円、CP＝定価×0.8を千円切り上げ。126区間×20個を表から別計算して全件一致", () => {
  const rows = JSON.parse(readFileSync(join(__dirname, "../../src/app/lb-fares.json"), "utf8")) as [string, string, number[], number[]][];
  const byFare = new Map(rows.map((r) => [`${r[0]}|${r[1]}`, r]));
  let checked = 0;
  let mismatch = 0;
  for (const a of LINE)
    for (const b of LINE) {
      const r = byFare.get(`${a.fare}|${b.fare}`);
      if (!r || a.town === b.town) continue;
      for (let n = 1; n <= 20; n++) {
        const wantList = n <= 5 ? r[2][n - 1] : r[2][4] + (n - 5) * 1000;
        const wantPay = n <= 5 ? r[3][n - 1] : Math.ceil(wantList * 0.8 / 1000) * 1000;
        const e = estimate(a.pos, b.pos, n);
        checked++;
        if (!e || e.list !== wantList || e.total !== wantPay) mismatch++;
      }
    }
  assert.ok(checked > 0);
  assert.equal(mismatch, 0);
  // 1〜5個のCPも同じ規則(定価×0.8を千円切り上げ)に乗っている
  for (const r of rows) for (let i = 0; i < 5; i++) assert.equal(r[3][i], Math.ceil(r[2][i] * 0.8 / 1000) * 1000, `${r[0]}→${r[1]} ${i + 1}個`);
});

test("料金の例：中津川駅→南木曽駅 10個＝定価14,000・CP12,000、20個＝24,000・20,000", () => {
  const p = (k: AreaKey) => posOf(k);
  const e10 = estimate(p("nakatsugawa"), p("nagiso-st"), 10)!;
  assert.deepEqual([e10.list, e10.total], [14000, 12000]);
  const e20 = estimate(p("nakatsugawa"), p("nagiso-st"), 20)!;
  assert.deepEqual([e20.list, e20.total], [24000, 20000]);
});

test("上限は1日20個(全便あわせて)", () => {
  assert.equal(DAY_CAPACITY, 20);
  assert.equal(MAX_FARE_BAGS, 20);
});

const AV = (used: Record<string, number>, closed: string[] = []): LbAvailability => ({ closed, used });

test("休み：月曜・運行期間外・休業日は closed", () => {
  const av = AV({}, ["2027-03-10"]);
  assert.equal(dayStatus(av, "2027-03-08"), "closed"); // 月曜
  assert.equal(dayStatus(av, "2027-02-27"), "closed"); // 期間外
  assert.equal(dayStatus(av, "2027-03-10"), "closed"); // 休業日
  assert.equal(dayStatus(av, "2027-03-09"), "open");
  assert.equal(isClosedDay(av, "2028-03-01"), true);
});

test("満室：その日の合計が20個で full、残り個数の計算(既に3個→残り17)", () => {
  assert.equal(dayStatus(AV({ "2027-03-09": 20 }), "2027-03-09"), "full");
  assert.equal(dayStatus(AV({ "2027-03-09": 25 }), "2027-03-09"), "full");
  assert.equal(roomFor(AV({ "2027-03-09": 3 }), "2027-03-09", false), 17);
  assert.equal(roomFor(AV({ "2027-03-09": 19 }), "2027-03-09", false), 1);
});

test("翌日届けは置く日と翌日の両方の空きの小さい方", () => {
  const av = AV({ "2027-03-09": 3, "2027-03-10": 15 });
  assert.equal(roomFor(av, "2027-03-09", true), 5);
  const used: Record<string, number> = {};
  addBooking(used, "2027-03-09", 4, true);
  assert.deepEqual({ ...used }, { "2027-03-09": 4, "2027-03-10": 4 } as Record<string, number>);
  addBooking(used, "2027-03-31", 2, true);
  assert.equal(used["2027-04-01"], 2);
});

test("スプシの日付の書き方を読みかえる", () => {
  assert.equal(normIso("2027/3/5"), "2027-03-05");
  assert.equal(normIso("2027-03-05"), "2027-03-05");
  assert.equal(normIso("2027年3月5日"), "2027-03-05");
  assert.equal(normIso("メモ"), null);
});

test("スプシのCSV：休業日と手入力予約を読む(名前の列は使わない)", () => {
  const closed = closedFromRows(parseCsv('"2027/03/10","臨時"\n"2027-04-01",""\n"","空行"\n').filter((r) => r.length));
  assert.deepEqual(closed, ["2027-03-10", "2027-04-01"]);
  const used: Record<string, number> = {};
  manualFromRows(parseCsv('"2027/03/09","3","","電話"\n"2027/03/09","2個","○","WhatsApp"\n"2027/03/11","abc","",""\n'), used);
  assert.deepEqual(used, { "2027-03-09": 5, "2027-03-10": 2 });
});
