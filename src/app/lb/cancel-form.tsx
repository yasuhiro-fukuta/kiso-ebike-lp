"use client";

import { useState } from "react";
import { Mail, Copy } from "lucide-react";
import { CANCEL_POLICY } from "../luggage-bus";
import { jstNow } from "../lb-booking";
import { gmailComposeUrl, mailtoUrl, openMail, reserveTab } from "../../lib/mail-open";
import { cancelMail, lbCancelRefund, LB_MAIL } from "../../lib/lb-request";

/** Cancellation request: the guest fills a few boxes, we open their mail app with the mail written. */
export type LbCancelInit = { id?: string; date?: string; name?: string; route?: string; bags?: string };

export function LbCancelForm({ lang, init }: { lang: "en" | "ja"; init?: LbCancelInit }) {
  const ja = lang === "ja";
  const [v, setV] = useState({
    id: (init?.id ?? "").slice(0, 20),
    date: /^\d{4}-\d{2}-\d{2}$/.test(init?.date ?? "") ? init!.date! : "",
    name: (init?.name ?? "").slice(0, 80),
    route: (init?.route ?? "").slice(0, 300),
    bags: /^\d{1,2}$/.test(init?.bags ?? "") ? init!.bags! : "",
    reason: "",
  });
  const [tried, setTried] = useState(false);
  const [sent, setSent] = useState(false);
  const [copied, setCopied] = useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });

  const today = jstNow().today;
  const refund = v.date ? lbCancelRefund(v.date, today) : null;
  const refundText =
    refund === "full"
      ? ja ? "全額返金（7日前まで）" : "Full refund (7 or more days before)"
      : refund === "none"
        ? ja ? "返金なし（6日前から当日）" : "No refund (6 days before or later)"
        : refund === "past"
          ? ja ? "利用日を過ぎています" : "The date has passed"
          : "";
  const missing = [
    !v.date && (ja ? "日付を入れてください" : "Enter the date"),
    !v.name.trim() && (ja ? "予約のお名前を入れてください" : "Enter the name on the booking"),
  ].filter(Boolean) as string[];
  const mail = cancelMail(lang, v, refundText);

  const send = () => {
    if (missing.length) {
      setTried(true);
      return;
    }
    setSent(true);
    openMail({ to: LB_MAIL, ...mail }, reserveTab());
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${LB_MAIL}\n${mail.subject}\n\n${mail.body}`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="lb-req-card">
      {v.id && <p className="lb-req-small">{ja ? `受付番号：${v.id}` : `Request no.: ${v.id}`}</p>}
      <label className={`lb-req-field${tried && !v.date ? " lb-missing" : ""}`}>
        <span>{ja ? "日付（荷物を置く日）" : "Date (the day you leave your bags)"}</span>
        <input type="date" value={v.date} onChange={set("date")} />
      </label>
      <label className={`lb-req-field${tried && !v.name.trim() ? " lb-missing" : ""}`}>
        <span>{ja ? "予約のお名前" : "Name on the booking"}</span>
        <input value={v.name} onChange={set("name")} autoComplete="name" />
      </label>
      <label className="lb-req-field">
        <span>{ja ? "区間（わかれば）" : "Route (if you know it)"}</span>
        <input value={v.route} onChange={set("route")} placeholder={ja ? "例：南木曽駅 → 奈良井駅" : "e.g. Nagiso Station → Narai Station"} />
      </label>
      <label className="lb-req-field">
        <span>{ja ? "個数（わかれば）" : "Bags (if you know)"}</span>
        <input inputMode="numeric" value={v.bags} onChange={set("bags")} />
      </label>
      <label className="lb-req-field">
        <span>{ja ? "理由（任意）" : "Reason (optional)"}</span>
        <input value={v.reason} onChange={set("reason")} />
      </label>
      {refundText && (
        <p className="lb-req-refund">
          {ja ? "返金の目安：" : "Expected refund: "}
          <strong>{refundText}</strong>
        </p>
      )}
      <p className="lb-req-small">{CANCEL_POLICY[lang]}</p>
      {tried && missing.length > 0 && (
        <div className="lb-msg" role="alert">
          {ja ? "あと少しです：" : "Almost there:"}
          <ul>{missing.map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      )}
      <button type="button" className="stay-cta book-pay" onClick={send} aria-disabled={missing.length > 0}>
        <Mail size={16} /> {ja ? "Gmailでキャンセル依頼を送る" : "Send the cancellation request by email"}
      </button>
      <p className="lb-req-small">
        {ja
          ? "Gmailが新しいタブで開き、本文は入った状態になります（スマホはメールアプリ）。そのまま送信してください。キャンセルの完了と返金額をメールでお知らせします。"
          : "Gmail opens in a new tab with everything filled in (the mail app on phones). Just send it. We'll email you when the cancellation and refund are done."}
      </p>
      {sent && (
        <p className="lb-req-small">
          {ja ? "本文入りのメールを開きました。そちらで送信を押してください。開かなかったときは：" : "A new mail with everything filled in has opened. Please press Send there. If it did not open:"}{" "}
          <a className="lb-linkbtn" href={gmailComposeUrl({ to: LB_MAIL, ...mail })} target="_blank" rel="noopener">{ja ? "Gmailで開く" : "Open in Gmail"}</a>{" · "}
          <a className="lb-linkbtn" href={mailtoUrl({ to: LB_MAIL, ...mail })}>{ja ? "ほかのメールアプリで開く" : "Other mail app"}</a>{" · "}
          <button type="button" className="lb-linkbtn" onClick={copy}>
            <Copy size={13} /> {copied ? (ja ? "コピーしました" : "Copied") : ja ? "宛先と本文をコピー" : "Copy address and text"}
          </button>
        </p>
      )}
    </div>
  );
}
