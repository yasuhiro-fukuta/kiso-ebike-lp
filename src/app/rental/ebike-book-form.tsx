"use client";

import { useEffect, useState } from "react";
import { DayPicker, useDays } from "../day-picker";
import { CreditCard, Mail } from "lucide-react";
import { SiteNav, SiteFooter } from "../chrome";
import {
  CANCEL_POLICY,
  HOURS,
  PRICE_PER_BIKE,
  SIZE_LABEL,
  SPOTS,
  dateProblem,
  jstNow,
  yen,
  type Lang,
  type Size,
} from "../ebike-booking";
import { PHONE, PHONE_TEL, SUPPORT_MAILTO } from "../site";

type Free = Record<Size, number>;

/** Instant e-bike booking: pick a date → see free bikes → pay on Stripe → confirmation email. */
export default function EbikeBookForm({ lang }: { lang: Lang }) {
  const ja = lang === "ja";
  const t = (en: string, jaText: string) => (ja ? jaText : en);

  const [date, setDate] = useState("");
  const days = useDays("ebike", lang);
  const [free, setFree] = useState<Free | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [large, setLarge] = useState(0);
  const [small, setSmall] = useState(0);
  const [start, setStart] = useState("nagiso");
  const [finish, setFinish] = useState("nagiso");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [agree, setAgree] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Live availability for the chosen date (from paid bookings in Stripe).
  useEffect(() => {
    setFree(null);
    setClosed(null);
    setErr(null);
    if (!date) return;
    const local = dateProblem(date, lang);
    if (local) {
      setClosed(local);
      return;
    }
    let stop = false;
    setChecking(true);
    fetch(`/api/ebike-availability?date=${date}&lang=${lang}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (stop) return;
        if (j.closed) setClosed(j.closed);
        else if (typeof j.large === "number") {
          setFree({ large: j.large, small: j.small });
          setLarge((n) => Math.min(n, j.large));
          setSmall((n) => Math.min(n, j.small));
        } else setErr(t("Couldn't check availability. Please try again.", "空き状況を確かめられませんでした。もう一度お試しください。"));
      })
      .catch(() => !stop && setErr(t("Couldn't check availability. Please try again.", "空き状況を確かめられませんでした。もう一度お試しください。")))
      .finally(() => !stop && setChecking(false));
    return () => {
      stop = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, lang]);

  const bikes = large + small;
  const total = bikes * PRICE_PER_BIKE;
  const soldOut = free !== null && free.large + free.small === 0;
  const [tried, setTried] = useState(false);
  const emailOk = /\S+@\S+\.\S+/.test(email);
  const missing = {
    bikes: bikes === 0,
    name: name.trim() === "",
    email: !emailOk,
    agree: !agree,
  };
  const missingList = [
    missing.bikes && t("Choose at least 1 bike", "自転車を1台以上選んでください"),
    missing.name && t("Enter your name", "お名前を入れてください"),
    missing.email && (email.trim() === "" ? t("Enter your email", "メールを入れてください") : t("Check your email address", "メールアドレスの形を確かめてください")),
    missing.agree && t("Tick the cancellation policy box", "キャンセルポリシーの同意にチェックしてください"),
  ].filter(Boolean) as string[];
  const ready = !!free && missingList.length === 0;
  const bad = (k: keyof typeof missing) => (tried && missing[k] ? " bk-missing" : "");

  async function pay() {
    if (busy) return;
    if (!ready) {
      setTried(true);
      return;
    }
    setErr(null);
    setBusy(true);
    try {
      const r = await fetch("/api/ebike-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lang, date, large, small, start, finish, name, email, agree }),
      });
      const j = await r.json();
      if (j.url) {
        window.location.href = j.url;
        return;
      }
      if (j.free) setFree(j.free);
      setErr(j.error ?? t("Something went wrong. Please try again.", "うまくいきませんでした。もう一度お試しください。"));
    } catch {
      setErr(t("Connection failed. Please try again.", "通信できませんでした。もう一度お試しください。"));
    }
    setBusy(false);
  }

  const counter = (size: Size, value: number, set: (n: number) => void) => {
    const max = free ? free[size] : 0;
    return (
      <label className={"bk-field" + bad("bikes")}>
        <span>
          {SIZE_LABEL[size][lang]}
          <small>{t(`${max} free`, `空き ${max}台`)}</small>
        </span>
        <select value={value} onChange={(e) => set(Number(e.target.value))} disabled={max === 0}>
          {Array.from({ length: max + 1 }, (_, i) => (
            <option key={i} value={i}>
              {t(`${i} bike${i === 1 ? "" : "s"}`, `${i}台`)}
            </option>
          ))}
        </select>
      </label>
    );
  };

  const spotSelect = (value: string, set: (v: string) => void, label: string) => (
    <label className="bk-field">
      <span>{label}</span>
      <select value={value} onChange={(e) => set(e.target.value)}>
        {SPOTS.map((s) => (
          <option key={s.id} value={s.id}>
            {s[lang]}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="lp">
      <SiteNav lang={lang} />
      <header className="page-head bk-head">
        <span className="eyebrow">{t("E-bike rental · Book online", "E-bikeレンタル · オンライン予約")}</span>
        <h1>{t("Pick a date, see what's free, book in one go.", "日付を選んで、空きを見て、その場で予約。")}</h1>
        <p>
          {t(
            `${yen(PRICE_PER_BIKE)} per bike per day (${HOURS.en}). Your booking is confirmed the moment you pay, and a confirmation email follows — no messaging back and forth.`,
            `1台1日 ${yen(PRICE_PER_BIKE)}（${HOURS.ja}）。お支払いの時点で予約確定、確認メールが届きます。メッセージのやり取りは要りません。`,
          )}
        </p>
      </header>

      <section className="bk-sec">
        <div className="bk-card">
          <div className="bk-field">
            <span>{t("Date", "日付")}</span>
            {days ? (
              <DayPicker lang={lang} value={date} min={days.from} max={days.to} closed={days.closed} full={days.full} onChange={setDate} />
            ) : (
              <input type="date" value={date} min={jstNow().tomorrow} onChange={(e) => setDate(e.target.value)} />
            )}
          </div>

          {!date && <p className="bk-info">{t("Choose a date first — free bikes for that day appear here.", "まず日付を選んでください。その日の空き台数が出ます。")}</p>}
          {checking && <p className="bk-info">{t("Checking availability…", "空き状況を確かめています…")}</p>}
          {closed && <p className="bk-msg">{closed}</p>}
          {soldOut && <p className="bk-msg">{t("All bikes are booked on that day. Please try another date.", "この日は満車です。別の日をお選びください。")}</p>}

          {free && !soldOut && (
            <>
              <div className="bk-row">
                {counter("large", large, setLarge)}
                {counter("small", small, setSmall)}
              </div>
              <div className="bk-row">
                {spotSelect(start, setStart, t("Start (we bring the bikes here)", "出発（ここに自転車をお届けします）"))}
                {spotSelect(finish, setFinish, t("Finish (leave the bikes here)", "到着（ここに置いて終わり）"))}
              </div>
              <label className={"bk-field" + bad("name")}>
                <span>{t("Name", "お名前")}</span>
                <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder={t("e.g. Alex Smith", "例：山田 太郎")} />
              </label>
              <label className={"bk-field" + bad("email")}>
                <span>
                  {t("Email", "メール")}
                  <small>{t("your confirmation goes here", "確認メールが届きます")}</small>
                </span>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" />
              </label>
              <p className="bk-total">
                <strong>{t("Total", "合計")}: {yen(total)}</strong> {bikes > 0 && `(${bikes} × ${yen(PRICE_PER_BIKE)})`}
              </p>
              <label className={"bk-agree" + bad("agree")}>
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                <span>{t(`I agree to the cancellation policy: ${CANCEL_POLICY.en}`, `キャンセルポリシーに同意します：${CANCEL_POLICY.ja}`)}</span>
              </label>
              {tried && missingList.length > 0 && (
                <div className="bk-msg" role="alert">
                  {t("Almost there — please fix:", "あと少しです。次を入れてください：")}
                  <ul>
                    {missingList.map((m) => (
                      <li key={m}>{m}</li>
                    ))}
                  </ul>
                </div>
              )}
              <button type="button" className="booking-cta" onClick={pay} aria-disabled={!ready || busy}>
                <CreditCard size={18} /> {busy ? t("Opening payment…", "決済画面を開いています…") : t(`Book and pay ${yen(total)}`, `${yen(total)}を支払って予約する`)}
              </button>
              <p className="bk-note">
                {t(
                  "After paying: send the short consent form and your lock code arrives by email. On the morning of your ride we email you where the bikes are.",
                  "お支払いのあと：同意書フォームを送ると鍵の番号がメールで届きます。当日の朝、自転車の置き場所をメールでお知らせします。",
                )}
              </p>
            </>
          )}

          {err && <p className="bk-msg">{err}</p>}
        </div>

        <p className="booking-alt">
          <Mail size={16} /> {t("Questions? ", "ご質問は ")}
          <a href={SUPPORT_MAILTO}>llcfromscratch@gmail.com</a>
          {t(" · Urgent? Call ", " · お急ぎはお電話 ")}
          <a href={PHONE_TEL}>{PHONE}</a>
          {t(" (WhatsApp call OK)", "（WhatsApp通話可）")}
        </p>
      </section>
      <SiteFooter lang={lang} />
    </div>
  );
}
