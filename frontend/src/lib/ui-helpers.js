import { useEffect, useRef, useState } from "react";
import { libraryApi } from "@/integrations/library-api";
import { subscribeLibrary } from "@/integrations/library-socket";
export function useDebounced(value, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
// Pages receive invalidations and reload their authorized data over REST.
export function useRealtime(tables, onChange, key) {
  const ref = useRef(onChange);
  ref.current = onChange;
  const [live, setLive] = useState(false);
  useEffect(() => {
    let online = false;
    let pending;
    const unsubscribe = subscribeLibrary(
      (topics) => {
        if (topics && !topics.some((topic) => tables.includes(topic))) return;
        window.clearTimeout(pending);
        pending = window.setTimeout(() => ref.current(), 75);
      },
      (connected) => {
        online = connected;
        setLive(connected);
      },
    );
    const refresh = () => {
      if (document.visibilityState === "visible") ref.current();
    };
    const interval = window.setInterval(() => {
      if (!online) refresh();
    }, 30_000);
    window.addEventListener("focus", refresh);
    return () => {
      unsubscribe();
      window.clearTimeout(pending);
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return live;
}
export const loadSettings = () => libraryApi.settings();
const circulationDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export const today = () => {
  const parts = Object.fromEntries(
    circulationDate.formatToParts(new Date()).map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
};
export const fmtDate = (d) =>
  d
    ? new Date(d).toLocaleDateString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "—";
export const rupee = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
export const errText = (e) =>
  e && typeof e === "object" && "message" in e ? String(e.message) : "Something went wrong";
