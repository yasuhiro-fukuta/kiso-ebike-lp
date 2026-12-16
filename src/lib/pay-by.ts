/** Shared by guide and luggage: guest email check and the pay-by deadline given with a pay link. Browser + server. */
export type Lang = "en" | "ja";
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Pay-by time set when we accept: 48 hours later, but no later than 23:00 (JST) the day before the first day. */
export function payDeadline(date: string, now = new Date()): string {
  const in48 = now.getTime() + 48 * 3600_000;
  const eve = Date.parse(`${date}T23:00:00+09:00`) - 86400_000;
  const t = new Date(Math.min(in48, eve) + 9 * 3600_000);
  return `${t.toISOString().slice(0, 16)}+09:00`;
}
export const payExpired = (payBy: string | undefined, now = Date.now()) => !!payBy && now > Date.parse(payBy);
export const payByText = (payBy: string, lang: Lang) => {
  const [d, hm] = payBy.slice(0, 16).split("T");
  return lang === "ja" ? `${d} ${hm}（日本時間）まで` : `by ${hm} on ${d} (Japan time)`;
};
