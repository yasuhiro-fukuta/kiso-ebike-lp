"use client";

import { useState } from "react";
import { CreditCard } from "lucide-react";
import { CANCEL_POLICY, yen } from "../luggage-bus";
import { LB_COMPENSATION_YEN, LB_COMPENSATION_PERSON_YEN } from "../lb-config";

/** Agree + pay (Stripe Checkout). Tells the guest what's missing instead of a silent grey button. */
export function LbPayButton({ lang, r, s, total }: { lang: "en" | "ja"; r: string; s: string; total: number }) {
  const ja = lang === "ja";
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const pay = async () => {
    if (busy) return;
    if (!agree) {
      setErr(ja ? "キャンセルポリシーと補償の同意にチェックを入れてください。" : "Please tick the box to agree first.");
      return;
    }
    setErr(null);
    setBusy(true);
    try {
      const res = await fetch("/api/lb-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ r, s, agree }),
      });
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
    <div className="lb-pay-box">
      <label className={`lb-agree${err && !agree ? " lb-missing" : ""}`}>
        <input type="checkbox" checked={agree} onChange={(e) => { setAgree(e.target.checked); setErr(null); }} />{" "}
        <span>
          {ja ? "キャンセルポリシーと補償に同意します:" : "I agree to the cancellation policy and compensation terms: "}
          {CANCEL_POLICY[lang]}{" "}
          {ja
            ? `補償は荷物1個あたり最大${yen(LB_COMPENSATION_YEN)}、お一人あたり最大${yen(LB_COMPENSATION_PERSON_YEN)}。`
            : `Compensation up to ${yen(LB_COMPENSATION_YEN)} per bag and ${yen(LB_COMPENSATION_PERSON_YEN)} per person.`}
        </span>
      </label>
      {err && <p className="lb-msg" role="alert">{err}</p>}
      <button type="button" className="stay-cta book-pay" onClick={pay} aria-disabled={!agree || busy}>
        <CreditCard size={16} />{" "}
        {busy ? (ja ? "決済画面を開いています…" : "Opening payment…") : ja ? `${yen(total)}をカードで支払って予約を確定` : `Pay ${yen(total)} by card and confirm`}
      </button>
    </div>
  );
}
