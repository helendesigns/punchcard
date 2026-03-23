"use client";

import { useEffect, useMemo, useRef, useState } from "react";

const HOLE_COUNT = 5;
const KEY_PREFIX = "punch-card:v2:";

const HOLE_STYLES = [
  {
    id: "clover",
    label: "Clover",
    iconSrc: "/hole-icons/clover.svg",
    textClass: "text-emerald-700",
  },
  {
    id: "heart",
    label: "Heart",
    iconSrc: "/hole-icons/heart.svg",
    textClass: "text-rose-700",
  },
  {
    id: "key",
    label: "Key",
    iconSrc: "/hole-icons/key-lemon-DEA308.png",
    textClass: "text-amber-700",
  },
  {
    id: "butterfly",
    label: "Butterfly",
    iconSrc: "/hole-icons/butterfly.svg",
    textClass: "text-violet-700",
  },
  {
    id: "drop",
    label: "Water drop",
    iconSrc: "/hole-icons/drop.svg",
    textClass: "text-sky-700",
  },
];

const CARD_THEMES = [
  { id: "paper", label: "Paper", cardBgClass: "bg-white", swatchClass: "bg-zinc-200" },
  { id: "lilac", label: "Lilac", cardBgClass: "bg-violet-50", swatchClass: "bg-violet-200" },
  { id: "mint", label: "Mint", cardBgClass: "bg-emerald-50", swatchClass: "bg-emerald-200" },
  { id: "sky", label: "Sky", cardBgClass: "bg-sky-50", swatchClass: "bg-sky-200" },
  { id: "butter", label: "Butter", cardBgClass: "bg-amber-50", swatchClass: "bg-amber-200" },
  { id: "lavender", label: "Lavender", cardBgClass: "bg-indigo-50", swatchClass: "bg-indigo-200" },
];

function getLocalDateKey(d) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function getNextLocalMidnight(fromDate) {
  const d = new Date(fromDate);
  d.setHours(24, 0, 0, 0);
  return d;
}

function clampToInt(n) {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.trunc(n));
}

export default function Home() {
  const holes = useMemo(
    () => Array.from({ length: HOLE_COUNT }, (_, i) => i + 1),
    []
  );

  const [holeStyleId, setHoleStyleId] = useState(HOLE_STYLES[0].id);
  const holeStyle =
    HOLE_STYLES.find((s) => s.id === holeStyleId) ?? HOLE_STYLES[0];

  const [cardThemeId, setCardThemeId] = useState(CARD_THEMES[0].id);
  const cardTheme =
    CARD_THEMES.find((t) => t.id === cardThemeId) ?? CARD_THEMES[0];

  const dateKeyRef = useRef("");
  const [dateKey, setDateKey] = useState("");
  const [punched, setPunched] = useState([]);

  const [now, setNow] = useState(() => new Date());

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
    try {
      window.localStorage.setItem(
        `${KEY_PREFIX}${key}`,
        JSON.stringify(holesArr)
      );
    } catch {
      // Ignore write failures (private mode, quota, etc.)
    }
  };

  const syncToToday = () => {
    const nextKey = getLocalDateKey(new Date());
    if (dateKeyRef.current === nextKey) return;
    dateKeyRef.current = nextKey;
    setDateKey(nextKey);
    setPunched(loadPunchedForDate(nextKey));
  };

  // Countdown + exact reset at local 00:00.
  useEffect(() => {
    if (typeof window === "undefined") return;

    let timeoutId;
    const intervalId = window.setInterval(() => {
      setNow(new Date());
    }, 250);

    const scheduleNextMidnight = () => {
      const next = getNextLocalMidnight(new Date());
      const ms = next.getTime() - new Date().getTime();
      timeoutId = window.setTimeout(() => {
        syncToToday();
        setNow(new Date());
        scheduleNextMidnight();
      }, ms + 50);
    };

    syncToToday();
    scheduleNextMidnight();

    return () => {
      window.clearInterval(intervalId);
      window.clearTimeout(timeoutId);
    };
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

  const nextMidnight = useMemo(() => getNextLocalMidnight(now), [now]);
  const msLeft = clampToInt(nextMidnight.getTime() - now.getTime());
  const hoursLeft = clampToInt(msLeft / 3_600_000);
  const minsLeft = clampToInt((msLeft % 3_600_000) / 60_000);
  const minsLeftPadded = String(minsLeft).padStart(2, "0");

  return (
    <div className="min-h-screen flex flex-col items-center bg-zinc-50 font-sans p-6">
      <header className="text-center">
        <div className="text-3xl font-medium tracking-wide text-zinc-900">
          punch.
        </div>
        <div className="mt-1 text-[11px] uppercase tracking-[0.22em] text-zinc-400">
          card resets in:
        </div>
        <div className="mt-1 text-[40px] leading-none font-medium text-zinc-900">
          {hoursLeft} hr:{minsLeftPadded} <span className="text-sm">mins</span>
        </div>
      </header>

      <div className="mt-10 w-full max-w-5xl flex items-start justify-center gap-16">
        {/* Left: hole design buttons */}
        <div className="flex flex-col items-center gap-4 pt-12">
          {HOLE_STYLES.map((s) => {
            const selected = s.id === holeStyleId;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setHoleStyleId(s.id)}
                aria-label={`Hole style: ${s.label}`}
                aria-pressed={selected}
                className={[
                  "w-11 h-11 rounded-full border flex items-center justify-center select-none",
                  selected ? "border-zinc-900 bg-white shadow-sm" : "border-zinc-200 bg-white/70",
                  "transition-colors",
                ].join(" ")}
              >
                <img
                  alt={s.label}
                  src={s.iconSrc}
                    className="w-6 h-6 object-contain"
                  draggable={false}
                />
              </button>
            );
          })}
        </div>

        {/* Card */}
        <main className="flex flex-col items-center">
          <section
            className={[
              "w-[420px] max-w-[92vw] rounded-2xl shadow-sm border border-zinc-200",
              "px-10 py-10 transition-colors",
              cardTheme.cardBgClass,
            ].join(" ")}
          >
            <h2
              className="text-center text-[42px] font-normal leading-none"
              style={{ color: "#2D2D2D", fontFamily: "Handwriting" }}
            >
              to-do.
            </h2>

            <div
              className="mt-7 grid grid-cols-5 gap-5 place-items-center"
              role="group"
              aria-label="Punch card holes"
            >
              {holes.map((n) => {
                const isPunched = punched.includes(n);
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => punchHole(n)}
                    aria-label={`Hole ${n} ${isPunched ? "punched" : "not punched"}`}
                    className={[
                      "relative w-12 h-12 rounded-full flex items-center justify-center select-none",
                      "focus:outline-none focus:ring-2 focus:ring-zinc-900/20",
                      "transition-colors duration-150",
                    ].join(" ")}
                  >
                    {/* Blend-mode: these PNGs have a black background; screen makes black disappear */}
                    <img
                      alt=""
                      src={holeStyle.iconSrc}
                      className={[
                        "absolute inset-0 w-[78px] h-[78px] m-auto object-contain aspect-square",
                        isPunched ? "opacity-20" : "opacity-50",
                      ].join(" ")}
                      draggable={false}
                    />
                    {/* Punched holes: filled with the same color as the card background */}
                    {isPunched ? (
                      <div
                        aria-hidden="true"
                        className={["absolute inset-1 rounded-full", cardTheme.cardBgClass].join(" ")}
                      />
                    ) : null}
                    <span
                      className={[
                        "relative z-10 text-sm font-semibold",
                        holeStyle.textClass,
                        isPunched ? "opacity-90" : "opacity-100",
                      ].join(" ")}
                    >
                      {n}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <div className="mt-5 text-[11px] uppercase tracking-[0.18em] text-zinc-400">
            click to punch
          </div>

          <div className="sr-only" aria-live="polite">
            {dateKey ? `Active date ${dateKey}.` : "Loading date."}
          </div>
        </main>

        {/* Right: card background color buttons */}
        <div className="flex flex-col items-center gap-4 pt-12">
          {CARD_THEMES.map((t) => {
            const selected = t.id === cardThemeId;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setCardThemeId(t.id)}
                aria-label={`Card theme: ${t.label}`}
                aria-pressed={selected}
                className={[
                  "w-11 h-11 rounded-full border flex items-center justify-center select-none",
                  selected
                    ? "border-zinc-900 bg-white shadow-sm"
                    : "border-zinc-200 bg-white/70",
                ].join(" ")}
              >
                <span className={["w-6 h-6 rounded-full", t.swatchClass].join(" ")} />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
