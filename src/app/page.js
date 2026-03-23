/* eslint-disable react/no-unescaped-entities */
"use client";

import { useEffect, useMemo, useRef, useState } from "react";

export default function Home() {
  const HOLE_COUNT = 5;
  const KEY_PREFIX = "punch-card:v1:";

  const holes = useMemo(
    () => Array.from({ length: HOLE_COUNT }, (_, i) => i + 1),
    []
  );

  const getLocalDateKey = (d) => {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  };

  const dateKeyRef = useRef("");
  const [dateKey, setDateKey] = useState("");
  const [punched, setPunched] = useState([]);

  const loadPunchedForDate = (key) => {
    if (typeof window === "undefined") return [];
    const raw = window.localStorage.getItem(`${KEY_PREFIX}${key}`);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .map((n) => Number(n))
        .filter((n) => Number.isFinite(n) && n >= 1 && n <= HOLE_COUNT)
        .filter((n, idx, arr) => arr.indexOf(n) === idx) // de-dupe
        .sort((a, b) => a - b);
    } catch {
      return [];
    }
  };

  const savePunchedForDate = (key, holesArr) => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(`${KEY_PREFIX}${key}`, JSON.stringify(holesArr));
  };

  // Initialize + reset when the local date changes.
  useEffect(() => {
    const tick = () => {
      const nextKey = getLocalDateKey(new Date());
      if (dateKeyRef.current === nextKey) return;
      dateKeyRef.current = nextKey;
      setDateKey(nextKey);
      setPunched(loadPunchedForDate(nextKey));
    };

    tick();
    const intervalId = window.setInterval(tick, 30_000);
    return () => window.clearInterval(intervalId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist punched holes for the active date.
  useEffect(() => {
    if (!dateKey) return;
    savePunchedForDate(dateKey, punched);
  }, [dateKey, punched]);

  const punchHole = (holeNumber) => {
    setPunched((prev) => {
      if (prev.includes(holeNumber)) return prev; // one-way "punch"
      return [...prev, holeNumber].sort((a, b) => a - b);
    });
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-zinc-50 font-sans p-6">
      <main className="w-full max-w-sm">
        <section className="rounded-xl border border-zinc-200 bg-white shadow-sm p-6">
          <h1 className="text-center text-lg font-semibold text-zinc-900">
            Punch Card
          </h1>
          <p className="mt-1 text-center text-sm text-zinc-500">
            {dateKey ? `For ${dateKey}` : "Loading…"}
          </p>

          <div className="mt-6 grid grid-cols-5 gap-3 place-items-center">
            {holes.map((n) => {
              const isPunched = punched.includes(n);
              return (
                <button
                  key={n}
                  type="button"
                  onClick={() => punchHole(n)}
                  aria-label={`Hole ${n} ${isPunched ? "punched" : "not punched"}`}
                  className={[
                    "w-12 h-12 rounded-full border-2 flex items-center justify-center select-none",
                    "transition-colors duration-150",
                    isPunched
                      ? "bg-zinc-900 border-zinc-900 text-white"
                      : "bg-white border-zinc-300 text-zinc-700 hover:bg-zinc-50",
                    "focus:outline-none focus:ring-2 focus:ring-zinc-900/20",
                  ].join(" ")}
                >
                  <span className="text-sm font-semibold">{n}</span>
                </button>
              );
            })}
          </div>

          <p className="mt-6 text-center text-xs text-zinc-500">
            Click a hole to punch it. Punched holes are saved for today.
          </p>
        </section>
      </main>
    </div>
  );
}
