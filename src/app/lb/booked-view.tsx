import { CheckCircle2, Camera, Clock, MessageCircle, Building2 } from "lucide-react";
import { headers } from "next/headers";
import { stripeBase } from "../../lib/stripe-base";
import { loadPaidLb, sendLbConfirmOnce } from "../../lib/lb-confirm";
import { LbNav, LbFooter } from "./lb-chrome";
import { WHATSAPP_URL, WHATSAPP_URL_JA } from "../site";
import { DROP_BY, ARRIVE_BY, CANCEL_POLICY } from "../luggage-bus";

type Lang = "en" | "ja";

/** Shown after Stripe Checkout. Reads the session on the server, so the page only
 *  says "confirmed" when Stripe says the payment went through. */
async function loadSession(id: string | undefined) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || !id || !/^cs_[A-Za-z0-9_]+$/.test(id)) return null;
  const res = await fetch(`${stripeBase()}/checkout/sessions/${id}`, {
    headers: { Authorization: `Bearer ${key}` },
    cache: "no-store",
  });
  if (!res.ok) return null;
  return res.json();
}

export async function BookedView({ lang, sessionId }: { lang: Lang; sessionId?: string }) {
  const ja = lang === "ja";
  const s = await loadSession(sessionId);
  const paid = s?.payment_status === "paid";
  const host = ((await headers()).get("host") ?? "").toLowerCase();
  const b = paid ? await loadPaidLb(sessionId, host).catch(() => null) : null;
  const mail = b ? await sendLbConfirmOnce(b) : "off";
  const m = (s?.metadata ?? {}) as Record<string, string>;
  const wa = ja ? WHATSAPP_URL_JA : WHATSAPP_URL;
  const nLegs = (m.legs ?? "").split(";").filter(Boolean).length;
  const multi = nLegs > 1;

  return (
    <div className="lp lbx lbx-page">
      <LbNav lang={lang} />
      <header className="page-head">
        <span className="eyebrow">{ja ? "ご予約" : "Your booking"}</span>
        <h1>
          {paid
            ? ja ? "予約が確定しました。" : "Your booking is confirmed."
            : ja ? "お支払いを確認しています。" : "We're checking your payment."}
        </h1>
        <p>
          {paid
            ? b && (mail === "sent" || mail === "already")
              ? ja
                ? `お支払いありがとうございます。確認メールを ${b.email} にお送りしました。`
                : `Thank you for your payment. A confirmation email is on its way to ${b.email}.`
              : ja
                ? "お支払いありがとうございます。確認メールを送れませんでした。このページを保存してください（ご予約はこちらでも記録しています）。"
                : "Thank you for your payment. We couldn't send the confirmation email, so please keep this page (we have your booking on record)."
            : ja
              ? "お支払いが確認できしだい、この画面が「予約が確定しました」に変わります。少し待ってから再読み込みしてください。"
              : "Once we see your payment, this page changes to \"confirmed\". Please reload in a moment."}
        </p>
      </header>

      {paid && (
        <section className="mini-sec">
          <div className="lb-table-wrap">
            <table className="lb-table lb-compare">
              <tbody>
                {multi ? (
                  Array.from({ length: nLegs }, (_, i) => {
                    const k = `d${i + 1}_`;
                    return (
                      <tr key={k}>
                        <th scope="row">{ja ? `${i + 1}日目 ${m[`${k}date`] ?? ""}` : `Day ${i + 1}: ${m[`${k}date`] ?? ""}`}</th>
                        <td className="us">{m[`${k}from`]} → {m[`${k}to`]}</td>
                      </tr>
                    );
                  })
                ) : (
                  <tr><th scope="row">{ja ? "日付" : "Date"}</th><td className="us">{m.date}</td></tr>
                )}
                {!multi && <tr><th scope="row">{ja ? "預ける" : "Drop off"}</th><td className="us">{m.from}</td></tr>}
                {!multi && <tr><th scope="row">{ja ? "受け取る" : "Collect"}</th><td className="us">{m.to}</td></tr>}
                <tr><th scope="row">{ja ? "個数" : "Bags"}</th><td className="us">{m.bags}</td></tr>
                {m.from_inn_booking_name && (
                  <tr><th scope="row">{ja ? "出発の宿の予約名" : "Departure inn booking name"}</th><td className="us">{m.from_inn_booking_name}</td></tr>
                )}
                {m.to_inn_booking_name && (
                  <tr><th scope="row">{ja ? "届け先の宿の予約名" : "Destination inn booking name"}</th><td className="us">{m.to_inn_booking_name}</td></tr>
                )}
                {!multi && (
                <tr>
                  <th scope="row">{ja ? "届く時刻" : "Arrives"}</th>
                  <td className="us">
                    {m.delivery === "next_day"
                      ? ja ? `翌日の${ARRIVE_BY}まで` : `By ${ARRIVE_BY} the next day`
                      : ja ? `当日の${ARRIVE_BY}まで` : `By ${ARRIVE_BY} the same day`}
                  </td>
                </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="mini-sec">
        <h2>{ja ? "このあとやること。" : "What to do next."}</h2>
        <div className="mini-grid cols2">
          <div className="mini-card lb-way">
            <h3><Camera size={20} /> {ja ? "荷物の写真を送る" : "Send a photo of each bag"}</h3>
            <p>{ja ? "荷物1個につき1枚、WhatsAppで送ってください。" : "One photo per bag, on WhatsApp."}</p>
          </div>
          <div className="mini-card lb-way">
            <h3><Clock size={20} /> {ja ? "当日、駅に預ける" : "Drop off on the day"}</h3>
            <p>
              {ja
                ? `朝${DROP_BY}まで(前日の夕方でも可)に、宿のフロントか玄関、または駅に置いてください。駅の預かり料は現地払いです。`
                : `Leave your bags at your inn's front desk or entrance, or at your stop, by ${DROP_BY} (or the evening before). Station holding fees are paid on the spot.`}
            </p>
          </div>
          <div className="mini-card lb-way">
            <h3><Building2 size={20} /> {ja ? "宿にはこちらから連絡します" : "We'll contact your inns"}</h3>
            <p>
              {ja
                ? "出発と届け先の宿には、こちらから前もって連絡します。お客様から宿へ伝えていただく必要はありません。"
                : "We let the departure and destination inns know ahead of time. You don't need to tell them yourself."}
            </p>
          </div>
        </div>
        <div className="pay-row" style={{ marginTop: "1.2rem" }}>
          <a href={wa} target="_blank" rel="noopener noreferrer" className="stay-cta">
            <MessageCircle size={16} /> {ja ? "WhatsAppで写真を送る" : "Send photos on WhatsApp"}
          </a>
        </div>
        <p className="drop-note">
          <CheckCircle2 size={14} />{" "}
          {ja
            ? `キャンセル:${CANCEL_POLICY.ja}急ぎはお電話ください(+81 90-3839-2354、WhatsApp通話可)。`
            : `Cancellation: ${CANCEL_POLICY.en} Urgent? Call us: +81 90-3839-2354 (WhatsApp calls OK).`}{" "}
          <a href={b?.cancelLink ?? "cancel"}>{ja ? "キャンセルの依頼はこちら（確認メールにも同じリンクがあります）" : "Request a cancellation (same link in your confirmation email)"}</a>
        </p>
      </section>

      <LbFooter lang={lang} />
    </div>
  );
}
