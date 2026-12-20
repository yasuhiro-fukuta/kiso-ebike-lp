"use client";
import { useState } from "react";
import { Copy, Mail, Phone } from "lucide-react";
import { gmailComposeUrl, isPhone, mailtoUrl } from "../../lib/mail-open";

export const CONTACT_MAIL = "llcfromscratch@gmail.com";

/** 2026-12-09 社長決定⑥：文字のお問い合わせはメールだけ。WhatsAppは通話専用。
 *  The old WhatsApp buttons land here with their prefilled message. */
export default function ContactView({ lang, text }: { lang: "en" | "ja"; text: string }) {
  const ja = lang === "ja";
  const [body, setBody] = useState(text);
  const [copied, setCopied] = useState(false);
  const subject = ja ? "Beyond Nakasendo へのお問い合わせ" : "Question for Beyond Nakasendo";
  const draft = { to: CONTACT_MAIL, subject, body };
  const open = () => {
    window.location.href = isPhone() ? mailtoUrl(draft) : gmailComposeUrl(draft);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${CONTACT_MAIL}\n${subject}\n\n${body}`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="lp">
      <header className="page-head bk-head">
        <span className="eyebrow">{ja ? "お問い合わせ" : "Contact"}</span>
        <h1>{ja ? "メールでお問い合わせ" : "Email us"}</h1>
        <p>
          {ja
            ? "文字でのお問い合わせはメールで受けています（原則6時間以内にお返事します）。WhatsAppはお電話専用です。"
            : "We answer messages by email (usually within 6 hours). WhatsApp is for phone calls only."}
        </p>
      </header>
      <section className="bk-sec">
        <div className="bk-card">
          <label className="bk-field">
            <span>{ja ? "送る内容（直せます）" : "Your message (you can edit it)"}</span>
            <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={10} placeholder={ja ? "ご質問をどうぞ" : "Write your question here"} />
          </label>
          <p>
            <button type="button" className="btn btn-primary" onClick={open}>
              <Mail size={18} /> {ja ? "メールを開く" : "Open email"}
            </button>
          </p>
          <p className="bk-info">
            {ja ? "開かないときは：" : "If nothing opens: "}
            <a href={gmailComposeUrl(draft)} target="_blank" rel="noopener">Gmail</a>
            {" · "}
            <a href={mailtoUrl(draft)}>{ja ? "ほかのメールアプリ" : "other mail app"}</a>
            {" · "}
            <button type="button" className="bk-linkbtn" onClick={copy}>
              <Copy size={13} /> {copied ? (ja ? "コピーしました" : "Copied") : ja ? "宛先と本文をコピー" : "Copy address and message"}
            </button>
            {" — "}
            {CONTACT_MAIL}
          </p>
          <p className="bk-info">
            <Phone size={14} /> {ja ? "当日のお急ぎはお電話ください：" : "Urgent on the day? Please call: "}
            <a href="tel:+819038392354">+81 90-3839-2354</a>
            {ja ? "（WhatsApp通話も可）" : " (WhatsApp calls OK)"}
          </p>
        </div>
      </section>
    </div>
  );
}
