/** Guided tours (2026-12-13 社長の機能一覧「サイクルガイド」):
 *  予約＝サイトで空きを見て、Gmailでガイド依頼（本文は自動で入る）→
 *  受ける場合だけ、こちらから支払いリンクをメールで返す → 支払いページで正式予約・決済。
 *  キャンセル＝サイトのキャンセル依頼ページから、Gmailでキャンセル依頼（本文は自動で入る）。
 *  料金は /guided ページに載っている表のとおり（Kiso River Downhill 2〜6名、Early Morning Tour）。
 *  返金のきまりは全サービス共通（2026-11-06）：3日前まで全額・2日前〜前日半額・当日以降なし、雨天中止は全額。
 *  Runs in the browser and on the server. */
import { yen, type Lang } from "./ebike-booking";

export type TourId = "downhill" | "morning";
export type Tour = {
  id: TourId;
  name: Record<Lang, string>;
  time: Record<Lang, string>;
  minRiders: number;
  maxRiders: number;
  /** Campaign price actually charged. */
  price: (riders: number) => number;
  /** Regular price (shown struck through), or null when the page shows none. */
  list: (riders: number) => number | null;
};

export const TOURS: Tour[] = [
  {
    id: "downhill",
    name: { en: "Kiso River Downhill (full day)", ja: "木曽川ダウンヒル（1日）" },
    time: { en: "Full day · Yabuhara to Nagiso", ja: "1日・薮原→南木曽" },
    minRiders: 2,
    maxRiders: 6,
    // Page: ¥80,000 for 4, ±¥12,000 per rider, opening campaign halves it.
    list: (n) => 80000 + (n - 4) * 12000,
    price: (n) => (80000 + (n - 4) * 12000) / 2,
  },
  {
    id: "morning",
    name: { en: "Early Morning Tour (7:00–9:00)", ja: "早朝ツアー（7:00〜9:00）" },
    time: { en: "7:00–9:00 · Nagiso", ja: "7:00〜9:00・南木曽" },
    minRiders: 1,
    maxRiders: 6,
    // Page: guide ¥4,000 per group + e-bike ¥2,000 per rider.
    list: () => null,
    price: (n) => 4000 + 2000 * n,
  },
];

export const tourOf = (id: string | undefined | null) => TOURS.find((t) => t.id === id) ?? null;

export const GUIDE_CANCEL_POLICY = {
  en: "Cancel 3 or more days before the tour for a full refund; 1–2 days before, half; on the day, no refund. If we call the tour off for rain or snow, you get a full refund.",
  ja: "ツアーの3日前までのキャンセルは全額返金、2日前〜前日は半額返金、当日は返金なし。雨・雪でこちらが中止にしたときは全額返金します。",
};

export const priceText = (t: Tour, n: number, lang: Lang) => {
  const list = t.list(n);
  const p = yen(t.price(n));
  return list && list > t.price(n) ? `${p}${lang === "ja" ? `（定価 ${yen(list)}）` : ` (regular ${yen(list)})`}` : p;
};
