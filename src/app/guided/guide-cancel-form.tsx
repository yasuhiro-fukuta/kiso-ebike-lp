"use client";

import { useState } from "react";
import { Mail, Copy } from "lucide-react";
import { SiteNav, SiteFooter } from "../chrome";
import { TOURS, GUIDE_CANCEL_POLICY } from "../guide-booking";
import { jstNow, type Lang } from "../ebike-booking";
import { guideCancelMail, guideRefund, GUIDE_MAIL } from "../../lib/guide-request";
import { gmailComposeUrl, mailtoUrl, openMail, reserveTab } from "../../lib/mail-open";

/** Cancellation request for a guided tour: a few boxes, then the guest's mail app opens filled in. */
export default function GuideCancelForm({ lang, init }: { lang: Lang; init?: { id: string; date: string; name: string; tour: string } }) {
  const ja = lang === "ja";
  const [v, setV] = useState({ id: (init?.id ?? "").slice(0, 20), date: /^\d{4}-\d{2}-\d{2}$/.test(init?.date ?? "") ? init!.date : "", name: (init?.name ?? "").slice(0, 80), tour: init?.tour === "morning" ? "morning" : "downhill", reason: "" });
  const [tried, setTried] = useState(false);
  const [sent, setSent] = useState(false);
  const [copied, setCopied] = useState(false);
  const refund = v.date ? guideRefund(v.date, jstNow().today) : null;
  const refundText =
    refund === "full" ? (ja ? "全額返金（3日前まで）" : "Full refund (3+ days before)")
    : refund === "half" ? (ja ? "半額返金（2日前〜前日）" : "Half refund (1–2 days before)")
    : refund === "none" ? (ja ? "返金なし（当日）" : "No refund (on the day)")
    : refund === "past" ? (ja ? "ツアーの日を過ぎています" : "The tour date has passed")
    : "";
  const missing = [!v.date && (ja ? "日付を入れてください" : "Enter the date"), !v.name.trim() && (ja ? "予約のお名前を入れてください" : "Enter the name on the booking")].filter(Boolean) as string[];
  const mail = guideCancelMail(lang, v, refundText);
  const send = () => {
    if (missing.length) return setTried(true);
    setSent(true);
    openMail({ to: GUIDE_MAIL, ...mail }, reserveTab());
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${GUIDE_MAIL}\n${mail.subject}\n\n${mail.body}`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="lp">
      <SiteNav lang={lang} />
      <header className="page-head bk-head">
        <h1>{ja ? "ガイドツアーのキャンセル依頼" : "Cancel a guided tour"}</h1>
        <p>{ja ? "日付とお名前を入れて、メールで送るだけです。" : "Enter the date and your name, then send it by email."}</p>
      </header>
      <section className="bk-sec">
        <div className="bk-card">
          {v.id && <p className="bk-info">{ja ? `受付番号：${v.id}` : `Request no.: ${v.id}`}</p>}
          <label className={`bk-field${tried && !v.date ? " bk-missing" : ""}`}>
            <span>{ja ? "ツアーの日付" : "Tour date"}</span>
            <input type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} />
          </label>
          <label className={`bk-field${tried && !v.name.trim() ? " bk-missing" : ""}`}>
            <span>{ja ? "予約のお名前" : "Name on the booking"}</span>
            <input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} autoComplete="name" />
          </label>
          <label className="bk-field">
            <span>{ja ? "ツアー" : "Tour"}</span>
            <select value={v.tour} onChange={(e) => setV({ ...v, tour: e.target.value })}>
              {TOURS.map((x) => <option key={x.id} value={x.id}>{x.name[lang]}</option>)}
            </select>
          </label>
          <label className="bk-field">
            <span>{ja ? "理由（任意）" : "Reason (optional)"}</span>
            <input value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} />
          </label>
          {refundText && <p className="bk-total">{ja ? "返金の目安：" : "Expected refund: "}<strong>{refundText}</strong></p>}
          <p className="bk-note">{GUIDE_CANCEL_POLICY[lang]}</p>
          {tried && missing.length > 0 && (
            <div className="bk-msg" role="alert">{ja ? "あと少しです：" : "Almost there:"}<ul>{missing.map((m) => <li key={m}>{m}</li>)}</ul></div>
          )}
          <button type="button" className="booking-cta" onClick={send} aria-disabled={missing.length > 0}>
            <Mail size={18} /> {ja ? "Gmailでキャンセル依頼を送る" : "Send the cancellation request by email"}
          </button>
          <p className="bk-note">{ja ? "Gmailが新しいタブで開き、本文は入った状態になります（スマホはメールアプリ）。そのまま送信してください。" : "Gmail opens in a new tab with everything filled in (the mail app on phones). Just send it."}</p>
          {sent && (
            <div className="bk-ok">
              <p>{ja ? "本文入りのメールを開きました。そちらで送信を押してください。" : "A new mail with everything filled in has opened. Please press Send there."}</p>
              <p>
                {ja ? "開かなかったときは：" : "If it did not open:"}{" "}
                <a className="bk-linkbtn" href={gmailComposeUrl({ to: GUIDE_MAIL, ...mail })} target="_blank" rel="noopener">{ja ? "Gmailで開く" : "Open in Gmail"}</a>{" · "}
                <a className="bk-linkbtn" href={mailtoUrl({ to: GUIDE_MAIL, ...mail })}>{ja ? "ほかのメールアプリで開く" : "Other mail app"}</a>{" · "}
                <button type="button" className="bk-linkbtn" onClick={copy}><Copy size={13} /> {copied ? (ja ? "コピーしました" : "Copied") : ja ? "宛先と本文をコピー" : "Copy address and text"}</button>
              </p>
            </div>
          )}
        </div>
      </section>
      <SiteFooter lang={lang} />
    </div>
  );
}
