"use client";

import { useEffect, useState } from "react";
import { DayPicker, useDays } from "../day-picker";
import { Mail, Copy } from "lucide-react";
import { SiteNav, SiteFooter } from "../chrome";
import { TOURS, tourOf, GUIDE_CANCEL_POLICY, type TourId } from "../guide-booking";
import { dateProblem, jstNow, yen, type Lang } from "../ebike-booking";
import { encodeGuide, newGuideId, guideRequestMail, GUIDE_MAIL, EMAIL_RE } from "../../lib/guide-request";
import { gmailComposeUrl, mailtoUrl, openMail, reserveTab } from "../../lib/mail-open";

/** Guided tour request (2026-12-13 社長の機能一覧): pick tour, date, riders → our mail app opens filled in. */
export default function GuideBookForm({ lang }: { lang: Lang }) {
  const ja = lang === "ja";
  const t = (en: string, jaText: string) => (ja ? jaText : en);
  const [tourId, setTourId] = useState<TourId>("downhill");
  const [date, setDate] = useState("");
  const days = useDays("guide", lang);
  const [riders, setRiders] = useState(4);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [stay, setStay] = useState("");
  const [note, setNote] = useState("");
  const [taken, setTaken] = useState<string[] | null>(null);
  const [closedDays, setClosedDays] = useState<string[]>([]);
  const [noCar, setNoCar] = useState<string[]>([]);
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState<{ subject: string; body: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const tour = tourOf(tourId)!;
  useEffect(() => {
    fetch("/api/guide-days")
      .then((r) => r.json())
      .then((j) => {
        setTaken(Array.isArray(j.taken) ? j.taken : []);
        setClosedDays(Array.isArray(j.closed) ? j.closed : []);
        setNoCar(Array.isArray(j.noCar) ? j.noCar : []);
      })
      .catch(() => setTaken([]));
  }, []);
  useEffect(() => {
    setRiders((n) => Math.min(Math.max(n, tour.minRiders), tour.maxRiders));
  }, [tour.minRiders, tour.maxRiders]);
  useEffect(() => setErr(null), [tourId, date, riders]);

  const dateMsg = date ? dateProblem(date, lang) ?? (closedDays.includes(date) ? t("We're closed on that day.", "この日はお休みです。") : null) ?? (taken?.includes(date) ? t("We already have a tour that day. Please choose another date.", "この日はほかのツアーが入っています。別の日をお選びください。") : null) ?? (tourId === "downhill" && noCar.includes(date) ? t("Our support car is already booked that day. Please choose another date.", "この日は送迎の車が空いていません。別の日をお選びください。") : null) : null;
  const missing = [
    !date && t("Choose a date", "日付を選んでください"),
    dateMsg,
    !name.trim() && t("Enter your name", "お名前を入れてください"),
    !EMAIL_RE.test(email.trim()) && t("Enter your email address", "メールアドレスを入れてください"),
  ].filter(Boolean) as string[];
  const ready = missing.length === 0;
  const price = tour.price(riders);
  const list = tour.list(riders);
  const bad = (on: boolean) => (tried && on ? " bk-missing" : "");

  const send = async () => {
    if (sending) return;
    if (!ready) {
      setTried(true);
      return;
    }
    setSending(true);
    const tab = reserveTab();
    const r = { id: newGuideId(), lang, tour: tourId, date, riders, name: name.trim(), email: email.trim(), stay: stay.trim() || undefined, note: note.trim() || undefined };
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 5000);
      const res = await fetch("/api/guide-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ r: encodeGuide(r) }),
        signal: ctl.signal,
      });
      clearTimeout(timer);
      if (res.status === 409) {
        const j = await res.json().catch(() => ({}));
        setErr(j.error ?? t("We can't take that day. Please choose another date.", "この日はお受けできません。別の日をお選びください。"));
        tab?.close();
        setSending(false);
        return;
      }
    } catch {
      /* our copy failed: the guest's own mail still reaches us */
    }
    const m = guideRequestMail(r);
    setSent(m);
    setSending(false);
    openMail({ to: GUIDE_MAIL, ...m }, tab);
  };
  const copy = async () => {
    if (!sent) return;
    try {
      await navigator.clipboard.writeText(`${GUIDE_MAIL}\n${sent.subject}\n\n${sent.body}`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="lp">
      <SiteNav lang={lang} />
      <header className="page-head bk-head">
        <span className="eyebrow">{t("Guided tours · Request online", "ガイドツアー · オンラインで依頼")}</span>
        <h1>{t("Pick a tour and a day, and send the request.", "ツアーと日付を選んで、依頼を送るだけ。")}</h1>
        <p>
          {t(
            "We check the day and email you a payment link (usually within 6 hours). Your booking is confirmed when you pay.",
            "日程を確かめて、お支払いのリンクをメールでお送りします（原則6時間以内）。お支払いで予約が確定します。",
          )}
        </p>
      </header>
      <section className="bk-sec">
        <div className="bk-card">
          <div className="bk-field">
            <span>{t("Tour", "ツアー")}</span>
            <div className="bk-row">
              {TOURS.map((x) => (
                <label key={x.id} className={`bk-choice${tourId === x.id ? " on" : ""}`}>
                  <input type="radio" name="tour" checked={tourId === x.id} onChange={() => setTourId(x.id)} />
                  <b>{x.name[lang]}</b>
                  <small>{x.time[lang]}</small>
                </label>
              ))}
            </div>
          </div>
          <div className="bk-row">
            <div className={`bk-field${bad(!date || !!dateMsg)}`}>
              <span>{t("Date", "日付")}</span>
              {days ? (
              <DayPicker lang={lang} value={date} min={days.from} max={days.to} closed={[...days.closed, ...closedDays]} full={[...(taken ?? []), ...(tourId === "downhill" ? noCar : [])]} onChange={setDate} />
            ) : (
              <input type="date" value={date} min={jstNow().tomorrow} onChange={(e) => setDate(e.target.value)} />
            )}
            </div>
            <label className="bk-field">
              <span>{t("Riders", "人数")}</span>
              <select value={riders} onChange={(e) => setRiders(Number(e.target.value))}>
                {Array.from({ length: tour.maxRiders - tour.minRiders + 1 }, (_, i) => tour.minRiders + i).map((n) => (
                  <option key={n} value={n}>
                    {t(`${n} rider${n > 1 ? "s" : ""}`, `${n}名`)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {date && dateMsg && <p className="bk-msg">{dateMsg}</p>}
          {date && !dateMsg && taken && <p className="bk-info">{t("That day is open.", "この日は空いています。")}</p>}
          <label className={`bk-field${bad(!name.trim())}`}>
            <span>{t("Name", "お名前")}</span>
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder={t("e.g. Alex Smith", "例：山田 太郎")} />
          </label>
          <label className={`bk-field${bad(!EMAIL_RE.test(email.trim()))}`}>
            <span>{t("Email (we send the payment link here)", "メールアドレス（お支払いのリンクをここへ送ります）")}</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" placeholder="you@example.com" />
          </label>
          <label className="bk-field">
            <span>
              {t("Where you stay", "宿")}
              <small>{t("optional", "任意")}</small>
            </span>
            <input value={stay} onChange={(e) => setStay(e.target.value)} />
          </label>
          <label className="bk-field">
            <span>
              {t("Anything we should know", "連絡事項")}
              <small>{t("optional — heights, experience", "任意：身長・経験など")}</small>
            </span>
            <input value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <p className="bk-total">
            <strong>
              {t("Price", "料金")}: {yen(price)}
            </strong>{" "}
            {list && list > price && (
              <>
                <s>{yen(list)}</s> {t("(opening campaign)", "（オープンキャンペーン）")}
              </>
            )}
          </p>
          <p className="bk-note">{GUIDE_CANCEL_POLICY[lang]}</p>
          {err && <p className="bk-msg">{err}</p>}
          {tried && missing.length > 0 && (
            <div className="bk-msg" role="alert">
              {t("Almost there — please fix:", "あと少しです。次を入れてください：")}
              <ul>{missing.map((m) => <li key={m}>{m}</li>)}</ul>
            </div>
          )}
          <button type="button" className="booking-cta" onClick={send} aria-disabled={!ready || sending}>
            <Mail size={18} /> {sending ? t("Opening your mail…", "メールを開いています…") : t("Send the request by email", "Gmailでガイドを依頼する")}
          </button>
          <p className="bk-note">
            {t("Gmail opens in a new tab with everything filled in (the mail app on phones). Just send it.", "Gmailが新しいタブで開き、本文は入った状態になります（スマホはメールアプリ）。そのまま送信してください。")}
          </p>
          {sent && (
            <div className="bk-ok">
              <p>{t("A new mail with everything filled in has opened. Please press Send there.", "本文入りのメールを開きました。そちらで送信を押してください。")}</p>
              <p>
                {t("If it did not open:", "開かなかったときは：")}{" "}
                <a className="bk-linkbtn" href={gmailComposeUrl({ to: GUIDE_MAIL, ...sent })} target="_blank" rel="noopener">{t("Open in Gmail", "Gmailで開く")}</a>{" · "}
                <a className="bk-linkbtn" href={mailtoUrl({ to: GUIDE_MAIL, ...sent })}>{t("Other mail app", "ほかのメールアプリで開く")}</a>{" · "}
                <button type="button" className="bk-linkbtn" onClick={copy}>
                  <Copy size={13} /> {copied ? t("Copied", "コピーしました") : t("Copy address and text", "宛先と本文をコピー")}
                </button>
              </p>
            </div>
          )}
        </div>
      </section>
      <SiteFooter lang={lang} />
    </div>
  );
}
