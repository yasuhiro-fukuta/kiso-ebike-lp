"use client";

import { useEffect, useState } from "react";
import { EMPTY_AVAILABILITY, type LbAvailability } from "../lb-availability";
import { CLOSED_DAYS } from "../closed-days";

/** Days off and bags booked per day, from /api/lb-availability.
 *  Until it loads (or if it fails) only Mondays, the season and closed-days.ts count. */
export function useLbAvailability(): { av: LbAvailability; loaded: boolean } {
  const [av, setAv] = useState<LbAvailability>({ ...EMPTY_AVAILABILITY, closed: [...CLOSED_DAYS] });
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let alive = true;
    fetch("/api/lb-availability", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!alive || !j) return;
        setAv({ closed: Array.isArray(j.closed) ? j.closed : [...CLOSED_DAYS], used: j.used && typeof j.used === "object" ? j.used : {} });
        setLoaded(true);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return { av, loaded };
}
