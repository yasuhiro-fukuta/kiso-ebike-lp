"use client";

import { useState } from "react";
import { CreditCard } from "lucide-react";
import { GUIDE_CANCEL_POLICY } from "../guide-booking";
import { yen, type Lang } from "../ebike-booking";

export default function GuidePayButton({ lang, r, s, total }: { lang: Lang; r: string; s: string; total: number }) {
  const ja = lang === "ja";
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const pay = async () => {
    if (busy) return;
    if (!agree) {
      setErr(ja ? "キャンセルポリシーの同意にチェックを入れてください。" : "Please tick the box to agree first.");
      return;
    }
    setErr(null);
    setBusy(true);
    try {
      const res = await fetch("/api/guide-checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ r, s, agree }) });
      const j = await res.json().catch(() => ({}));
      if (j.url) {
        window.location.href = j.url;
        return;
      }
      setErr(j.error ?? (ja ? "うまくいきませんでした。もう一度お試しください。" : "Something went wrong. Please try again."));
    } catch {
      setErr(ja ? "通信できませんでした。もう一度お試しください。" : "Connection failed. Please try again.");
    }
    setBusy(false);
  };
  return (
    <>
      <label className={`bk-agree${err && !agree ? " bk-missing" : ""}`}>
        <input type="checkbox" checked={agree} onChange={(e) => { setAgree(e.target.checked); setErr(null); }} />
        <span>{ja ? `キャンセルポリシーに同意します：${GUIDE_CANCEL_POLICY.ja}` : `I agree to the cancellation policy: ${GUIDE_CANCEL_POLICY.en}`}</span>
      </label>
      {err && <p className="bk-msg" role="alert">{err}</p>}
      <button type="button" className="booking-cta" onClick={pay} aria-disabled={!agree || busy}>
        <CreditCard size={18} /> {busy ? (ja ? "決済画面を開いています…" : "Opening payment…") : ja ? `${yen(total)}をカードで支払って予約を確定` : `Pay ${yen(total)} by card and confirm`}
      </button>
    </>
  );
}
