"use client";

import { useState } from "react";
import { yen, type Lang } from "./ebike-booking";

/** Button on the luggage-bus / guided-tour cancel page (paid bookings). */
export default function PaidCancelButton({ kind, lang, b, t, refund }: { kind: "lb" | "guide"; lang: Lang; b: string; t: string; refund: number }) {
  const ja = lang === "ja";
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [refunded, setRefunded] = useState(0);

  async function go() {
    if (!window.confirm(ja ? `キャンセルします。返金額は ${yen(refund)} です。よろしいですか？` : `Cancel now? You'll be refunded ${yen(refund)}.`)) return;
    setState("busy");
    try {
      const r = await fetch("/api/paid-cancel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ k: kind, b, t }) });
      const j = await r.json();
      if (j.ok) {
        setRefunded(j.refunded ?? 0);
        setState("done");
      } else setState("error");
    } catch {
      setState("error");
    }
  }

  if (state === "done")
    return (
      <p className="bk-ok" role="status">
        <strong>{ja ? `キャンセルしました。返金額は ${yen(refunded)} です。確認メールをお送りしました。` : `Cancelled. Refund: ${yen(refunded)}. A confirmation email is on its way.`}</strong>
      </p>
    );
  return (
    <>
      <button type="button" className="booking-cta" onClick={go} disabled={state === "busy"}>
        {state === "busy" ? (ja ? "処理しています…" : "Cancelling…") : ja ? "キャンセルする" : "Cancel this booking"}
      </button>
      {state === "error" && <p className="bk-msg">{ja ? "キャンセルできませんでした。確認メールにご返信ください。" : "We couldn't cancel online. Please reply to your confirmation email."}</p>}
    </>
  );
}
