"use client";
import { useState } from "react";

/** Owner-only: the two buttons on the accept/decline page (guide and luggage share it). */
export default function DecideButtons({ api, code, k, hasEmail }: { api: string; code: string; k: string; hasEmail: boolean }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [done, setDone] = useState(false);
  const go = async (a: "accept" | "decline") => {
    if (busy || done) return;
    if (a === "decline" && !window.confirm("お断りのメールをお客様に送ります。よいですか？")) return;
    setBusy(true);
    setMsg("");
    const res = await fetch(api, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ r: code, k, a }) }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    if (res && res.ok) {
      setDone(true);
      setMsg(j.done === "accepted" ? `承認しました。${j.to} へ支払いリンクを送りました（期限 ${String(j.payBy ?? "").slice(0, 16).replace("T", " ")}）。` : `お断りのメールを ${j.to} へ送りました。`);
    } else setMsg(j.error ?? "送れませんでした。少し待ってもう一度押してください。");
    setBusy(false);
  };
  if (!hasEmail) return <p className="bk-msg">お客様のメールアドレスが無いので、ここからは送れません。お客様のメールに手で返信してください。</p>;
  return (
    <div>
      <div className="bk-row">
        <button type="button" className="btn btn-primary" disabled={busy || done} onClick={() => go("accept")}>
          {busy ? "送っています…" : "承認して支払いリンクを送る"}
        </button>
        <button type="button" className="btn" disabled={busy || done} onClick={() => go("decline")}>
          お断りを送る
        </button>
      </div>
      {msg && <p className={done ? "bk-info" : "bk-msg"}>{msg}</p>}
    </div>
  );
}
