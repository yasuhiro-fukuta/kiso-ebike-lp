"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { TOURS, tourOf } from "../guide-booking";
import type { GuideReq } from "../../lib/guide-request";

/** Owner only (link from our 【受諾用】 mail): change the request, get a new pay link and the reply to paste. */
export default function GuideAdjustForm({ code, k, init }: { code: string; k: string; init: GuideReq }) {
  const [v, setV] = useState({ tour: init.tour as string, date: init.date, riders: init.riders, name: init.name, email: init.email ?? "", lang: init.lang as string });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [out, setOut] = useState<{ price: number; list: number | null; reply: string; decideUrl?: string | null } | null>(null);
  const [copied, setCopied] = useState(false);
  const t = tourOf(v.tour)!;
  const riders = Array.from({ length: t.maxRiders - t.minRiders + 1 }, (_, i) => t.minRiders + i);

  const make = async () => {
    setBusy(true);
    setErr("");
    setOut(null);
    setCopied(false);
    const res = await fetch("/api/guide-adjust", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ r: code, k, ...v }),
    }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    if (!res || !res.ok) setErr(j.error ?? "作れませんでした。");
    else setOut(j);
    setBusy(false);
  };
  const copy = async () => {
    if (!out) return;
    try {
      await navigator.clipboard.writeText(out.reply);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const set = (p: Partial<typeof v>) => {
    setV({ ...v, ...p });
    setOut(null);
  };

  return (
    <div className="lp">
      <header className="page-head bk-head">
        <span className="eyebrow">社内用（お客様に送らない）</span>
        <h1>ガイド依頼を変えて受ける</h1>
        <p>受付番号 {init.id}。直すと料金を計算し直し、新しい支払いリンクと返信文を作ります。最初のリンクで先に払われた場合は、この番号では二重に払えません。</p>
      </header>
      <section className="bk-sec">
        <div className="bk-card">
          <div className="bk-field">
            <span>ツアー</span>
            <div className="bk-row">
              {TOURS.map((x) => (
                <label key={x.id} className={`bk-choice${v.tour === x.id ? " on" : ""}`}>
                  <input type="radio" name="tour" checked={v.tour === x.id} onChange={() => set({ tour: x.id, riders: Math.min(Math.max(v.riders, x.minRiders), x.maxRiders) })} />
                  <b>{x.name.ja}</b>
                  <small>{x.time.ja}</small>
                </label>
              ))}
            </div>
          </div>
          <div className="bk-row">
            <label className="bk-field">
              <span>日付</span>
              <input type="date" value={v.date} onChange={(e) => set({ date: e.target.value })} />
            </label>
            <label className="bk-field">
              <span>人数</span>
              <select value={v.riders} onChange={(e) => set({ riders: Number(e.target.value) })}>
                {riders.map((n) => <option key={n} value={n}>{n}名</option>)}
              </select>
            </label>
          </div>
          <div className="bk-row">
            <label className="bk-field">
              <span>お名前</span>
              <input value={v.name} onChange={(e) => set({ name: e.target.value })} />
            </label>
            <label className="bk-field">
              <span>お客様のメール</span>
              <input type="email" value={v.email} onChange={(e) => set({ email: e.target.value })} />
            </label>
            <label className="bk-field">
              <span>返信文の言語</span>
              <select value={v.lang} onChange={(e) => set({ lang: e.target.value })}>
                <option value="en">English</option>
                <option value="ja">日本語</option>
              </select>
            </label>
          </div>
          {err && <p className="bk-missing bk-msg">{err}</p>}
          <button type="button" className="booking-cta" onClick={make} aria-disabled={busy}>
            {busy ? "確かめています…" : "この内容で支払いリンクと返信文を作る"}
          </button>
          {out && (
            <div className="bk-ok">
              <p>
                請求額 ¥{out.price.toLocaleString("en-US")}
                {out.list && out.list > out.price ? `（定価 ¥${out.list.toLocaleString("en-US")}）` : ""}。お客様のメールに返信して、下の文を貼って送ってください。
              </p>
              {out.decideUrl && (
                <p>
                  <a className="btn btn-primary" href={out.decideUrl}>
                    この内容で承認・送信の画面へ（お客様へ自動で送ります）
                  </a>
                </p>
              )}
              <textarea readOnly value={out.reply} rows={14} style={{ width: "100%", fontSize: 13 }} />
              <p>
                <button type="button" className="bk-linkbtn" onClick={copy}>
                  <Copy size={13} /> {copied ? "コピーしました" : "返信文をコピー"}
                </button>
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
