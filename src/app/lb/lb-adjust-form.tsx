"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import type { LbReq, LbLeg } from "../../lib/lb-request";

/** Owner only (link from our 【受諾用】 mail): change the request, get a new pay link and the reply to paste. */
export default function LbAdjustForm({ code, k, init, points }: { code: string; k: string; init: LbReq; points: string[] }) {
  const [name, setName] = useState(init.name);
  const [email, setEmail] = useState(init.email ?? "");
  const [bags, setBags] = useState(init.bags);
  const [lang, setLang] = useState<string>(init.lang);
  const [legs, setLegs] = useState<LbLeg[]>(init.legs);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [out, setOut] = useState<{ price: number; list: number; reply: string; decideUrl?: string | null } | null>(null);
  const [copied, setCopied] = useState(false);
  const touch = () => {
    setOut(null);
    setCopied(false);
  };
  const setLeg = (i: number, p: Partial<LbLeg>) => {
    setLegs(legs.map((l, j) => (j === i ? { ...l, ...p } : l)));
    touch();
  };
  const make = async () => {
    setBusy(true);
    setErr("");
    touch();
    const res = await fetch("/api/lb-adjust", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ r: code, k, name, email, bags, lang, legs }),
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
  const yen = (n: number) => `¥${n.toLocaleString("en-US")}`;
  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: "2rem 1rem", display: "grid", gap: "1rem" }}>
      <p style={{ color: "#9a3b1b", fontWeight: 700 }}>社内用（お客様に送らない）</p>
      <h1 style={{ margin: 0 }}>荷物運びの依頼を変えて受ける</h1>
      <p>受付番号 {init.id}。直すと料金と空きを計算し直し、新しい支払いリンクと返信文を作ります。先に払われた場合、この番号では二重に払えません。</p>
      <datalist id="lb-points">{points.map((p) => <option key={p} value={p} />)}</datalist>
      <label>お名前 <input value={name} onChange={(e) => { setName(e.target.value); touch(); }} /></label>
      <label>お客様のメール <input type="email" value={email} onChange={(e) => { setEmail(e.target.value); touch(); }} /></label>
      <label>個数{" "}
        <select value={bags} onChange={(e) => { setBags(Number(e.target.value)); touch(); }}>
          {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}個</option>)}
        </select>
      </label>
      <label>返信文の言語{" "}
        <select value={lang} onChange={(e) => { setLang(e.target.value); touch(); }}>
          <option value="en">English</option>
          <option value="ja">日本語</option>
        </select>
      </label>
      {legs.map((l, i) => (
        <fieldset key={i} style={{ display: "grid", gap: ".4rem" }}>
          <legend>{i + 1}日目</legend>
          <label>日付 <input type="date" value={l.date} onChange={(e) => setLeg(i, { date: e.target.value })} /></label>
          <label>預ける <input list="lb-points" value={l.from} onChange={(e) => setLeg(i, { from: e.target.value })} style={{ width: "100%" }} /></label>
          <label>届け先 <input list="lb-points" value={l.to} onChange={(e) => setLeg(i, { to: e.target.value })} style={{ width: "100%" }} /></label>
          {legs.length > 1 && <button type="button" onClick={() => { setLegs(legs.filter((_, j) => j !== i)); touch(); }}>この日を消す</button>}
        </fieldset>
      ))}
      {legs.length < 7 && (
        <button type="button" onClick={() => { const last = legs[legs.length - 1]; setLegs([...legs, { date: "", from: last.to, to: "" }]); touch(); }}>
          日を足す
        </button>
      )}
      {err && <p style={{ color: "#b00020" }}>{err}</p>}
      <button type="button" onClick={make} disabled={busy}>{busy ? "確かめています…" : "この内容で支払いリンクと返信文を作る"}</button>
      {out && (
        <div style={{ display: "grid", gap: ".5rem" }}>
          <p>請求額 {yen(out.price)}{out.list > out.price ? `（定価 ${yen(out.list)}）` : ""}。お客様のメールに返信して、下の文を貼って送ってください。</p>
          {out.decideUrl && (
            <p>
              <a href={out.decideUrl}>この内容で承認・送信の画面へ（お客様へ自動で送ります）</a>
            </p>
          )}
          <textarea readOnly value={out.reply} rows={16} style={{ width: "100%", fontSize: 13 }} />
          <button type="button" onClick={copy}><Copy size={13} /> {copied ? "コピーしました" : "返信文をコピー"}</button>
        </div>
      )}
    </main>
  );
}
