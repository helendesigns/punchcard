"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

const HOLE_COUNT = 5;
const KEY_PREFIX = "punch-card:v3:";
const UI_PREFS_KEY = `${KEY_PREFIX}ui:v1`;

/* Loaded in layout.js via next/font/local — works on mobile, not just installed desktop fonts. */
const FONT_HANDWRITING = "var(--font-handwriting), cursive";
const FONT_ERI_SERIF = "var(--font-eri-serif), serif";
const FONT_BRISTOL = "var(--font-bristol), serif";
const PUNCH_SOUND_URL = "/punch-sound.wav";
const PUNCH_SOUND_DURATION_MS = 500;
const PUNCH_SOUND_VOLUME = 0.35;
const RESET_SOUND_URL = encodeURI(
  "/Paper Scrunching by The City Rings.wav"
);
const RESET_SOUND_START_MS = 500; // start at 0.5s
const RESET_SOUND_DURATION_MS = 500; // play until 1.0s
const RESET_SOUND_VOLUME = 0.18;
/** Minimum time to show the loading screen (ms), after storage + sync work finishes. */
const LOADING_MIN_MS = 1000;

const HOLE_STYLES = [
  {
    id: "clover",
    label: "Clover",
    iconSrc: "/clover.svg",
    textClass: "text-emerald-700",
  },
  {
    id: "heart",
    label: "Heart",
    iconSrc: "/hole-icons/heart.svg",
    iconOffsetY: -3,
    textClass: "text-rose-700",
  },
  {
    id: "key",
    label: "Key",
    iconSrc: "/hole-icons/key-lemon-DEA308.png",
    iconOffsetY: -2,
    textClass: "text-amber-700",
  },
  {
    id: "butterfly",
    label: "Butterfly",
    iconSrc: "/hole-icons/butterfly.svg",
    iconOffsetY: -3,
    textClass: "text-violet-700",
  },
  {
    id: "drop",
    label: "Water drop",
    iconSrc: "/hole-icons/drop.svg",
    iconOffsetY: -6,
    textClass: "text-sky-700",
  },
];

const CARD_THEMES = [
  { id: "c1", label: "White", hex: "#FFFFFF" },
  { id: "c2", label: "Blush", hex: "#FFF5F5" },
  { id: "c3", label: "Pale yellow", hex: "#FBFFE7" },
  { id: "c4", label: "Lavender", hex: "#FBF5FF" },
  { id: "c5", label: "Mint", hex: "#EDFFF0" },
  { id: "c6", label: "Ice", hex: "#EEFCFF" },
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

function loadUiPrefs() {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(UI_PREFS_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw);
    if (!o || typeof o !== "object") return null;
    return {
      cardThemeId: typeof o.cardThemeId === "string" ? o.cardThemeId : null,
      holeStyleId: typeof o.holeStyleId === "string" ? o.holeStyleId : null,
    };
  } catch {
    return null;
  }
}

function saveUiPrefs(cardThemeId, holeStyleId) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      UI_PREFS_KEY,
      JSON.stringify({ cardThemeId, holeStyleId })
    );
  } catch {
    // ignore
  }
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
  const punchAudioRef = useRef(null);
  const punchSoundStopRef = useRef(null);
  const punchedRef = useRef([]);
  const cardResetLabelRef = useRef(null);
  const timerRowRef = useRef(null);
  const resetAudioRef = useRef(null);
  const resetSoundStopRef = useRef(null);
  const [timerScale, setTimerScale] = useState(1);
  const [timerSlotHeight, setTimerSlotHeight] = useState(undefined);
  const [cardResetLabelWidth, setCardResetLabelWidth] = useState(undefined);
  const [dateKey, setDateKey] = useState("");
  const [punched, setPunched] = useState([]);

  // null until client mount avoids SSR vs client `new Date()` mismatch (hydration error).
  const [now, setNow] = useState(null);
  const [resetOutlineThick, setResetOutlineThick] = useState(false);
  const resetOutlineTimeoutRef = useRef(null);
  const uiPrefsHydratedRef = useRef(false);
  /** Hide main UI until localStorage prefs + today's punches are applied (avoids default clover/white flash). */
  const [clientUiReady, setClientUiReady] = useState(false);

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

  // Persist card + hole style when the user changes them (not before prefs are loaded).
  useEffect(() => {
    if (!uiPrefsHydratedRef.current) return;
    saveUiPrefs(cardThemeId, holeStyleId);
  }, [cardThemeId, holeStyleId]);

  // Restore prefs + today's punches, start timers, then show UI after a minimum loading duration.
  useEffect(() => {
    if (typeof window === "undefined") return;

    const loadStartedAt = performance.now();

    const p = loadUiPrefs();
    if (p?.cardThemeId && CARD_THEMES.some((t) => t.id === p.cardThemeId)) {
      setCardThemeId(p.cardThemeId);
    }
    if (p?.holeStyleId && HOLE_STYLES.some((s) => s.id === p.holeStyleId)) {
      setHoleStyleId(p.holeStyleId);
    }

    setNow(new Date());

    let timeoutId;
    let readyTimeoutId;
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

    queueMicrotask(() => {
      uiPrefsHydratedRef.current = true;
    });

    const elapsed = performance.now() - loadStartedAt;
    const waitMs = Math.max(0, LOADING_MIN_MS - elapsed);
    readyTimeoutId = window.setTimeout(() => {
      setClientUiReady(true);
    }, waitMs);

    return () => {
      window.clearInterval(intervalId);
      window.clearTimeout(timeoutId);
      window.clearTimeout(readyTimeoutId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      if (punchSoundStopRef.current != null) {
        window.clearTimeout(punchSoundStopRef.current);
      }
      if (resetSoundStopRef.current != null) {
        window.clearTimeout(resetSoundStopRef.current);
      }
    };
  }, []);

  // iOS/Safari: prime audio decode on first touch so play() works on that tap and later (esp. reset with seek).
  useEffect(() => {
    if (typeof window === "undefined") return;
    let unlocked = false;
    const unlock = () => {
      if (unlocked) return;
      unlocked = true;
      for (const url of [PUNCH_SOUND_URL, RESET_SOUND_URL]) {
        const a = new Audio(url);
        a.playsInline = true;
        a.volume = 0.0001;
        void a.play().then(() => {
          a.pause();
          try {
            a.currentTime = 0;
          } catch {
            // ignore
          }
        }).catch(() => {});
      }
    };
    const listenerOpts = { capture: true, passive: true };
    window.addEventListener("pointerdown", unlock, listenerOpts);
    window.addEventListener("touchstart", unlock, listenerOpts);
    return () => {
      window.removeEventListener("pointerdown", unlock, listenerOpts);
      window.removeEventListener("touchstart", unlock, listenerOpts);
    };
  }, []);

  // Persist punched holes for the active date.
  useEffect(() => {
    if (!dateKey) return;
    savePunchedForDate(dateKey, punched);
  }, [dateKey, punched]);

  useEffect(() => {
    punchedRef.current = punched;
  }, [punched]);

  const playPunchSoundClip = () => {
    if (typeof window === "undefined") return;
    try {
      window.clearTimeout(punchSoundStopRef.current);
      punchAudioRef.current?.pause?.();

      const audio = new Audio(PUNCH_SOUND_URL);
      audio.playsInline = true;
      audio.preload = "auto";
      audio.volume = PUNCH_SOUND_VOLUME;
      punchAudioRef.current = audio;

      const onPlaying = () => {
        audio.removeEventListener("playing", onPlaying);
        punchSoundStopRef.current = window.setTimeout(() => {
          audio.pause();
          try {
            audio.currentTime = 0;
          } catch {
            // ignore
          }
        }, PUNCH_SOUND_DURATION_MS);
      };
      audio.addEventListener("playing", onPlaying);
      void audio.play().catch(() => {});
    } catch {
      // ignore
    }
  };

  const playResetSoundClip = () => {
    if (typeof window === "undefined") return;
    try {
      window.clearTimeout(resetSoundStopRef.current);
      resetAudioRef.current?.pause?.();

      const audio = new Audio(RESET_SOUND_URL);
      audio.playsInline = true;
      audio.preload = "auto";
      audio.volume = RESET_SOUND_VOLUME;
      resetAudioRef.current = audio;

      const armStopAfterPlaying = () => {
        const onPlaying = () => {
          audio.removeEventListener("playing", onPlaying);
          resetSoundStopRef.current = window.setTimeout(() => {
            audio.pause();
            try {
              audio.currentTime = 0;
            } catch {
              // ignore
            }
          }, RESET_SOUND_DURATION_MS);
        };
        audio.addEventListener("playing", onPlaying);
      };

      const start = () => {
        try {
          audio.currentTime = RESET_SOUND_START_MS / 1000;
        } catch {
          // ignore
        }
        armStopAfterPlaying();
        void audio.play().catch(() => {});
      };

      if (audio.readyState >= 1) {
        start();
      } else {
        const onLoaded = () => {
          audio.removeEventListener("loadeddata", onLoaded);
          start();
        };
        audio.addEventListener("loadeddata", onLoaded);
        audio.load();
      }
    } catch {
      // ignore
    }
  };

  const punchHole = (holeNumber) => {
    if (punchedRef.current.includes(holeNumber)) return;
    playPunchSoundClip();
    setPunched((prev) => {
      if (prev.includes(holeNumber)) return prev;
      const next = [...prev, holeNumber].sort((a, b) => a - b);
      punchedRef.current = next;
      return next;
    });
  };

  const resetCard = () => {
    playResetSoundClip();
    punchedRef.current = [];
    setPunched([]);
    setResetOutlineThick(true);
    if (resetOutlineTimeoutRef.current != null) {
      window.clearTimeout(resetOutlineTimeoutRef.current);
    }
    resetOutlineTimeoutRef.current = window.setTimeout(() => {
      setResetOutlineThick(false);
    }, 500);
  };

  const nextMidnight = useMemo(
    () => (now ? getNextLocalMidnight(now) : null),
    [now]
  );
  const msLeft =
    now && nextMidnight
      ? clampToInt(nextMidnight.getTime() - now.getTime())
      : 0;
  const hoursLeft = clampToInt(msLeft / 3_600_000);
  const minsLeft = clampToInt((msLeft % 3_600_000) / 60_000);
  const secsLeft = clampToInt((msLeft % 60_000) / 1_000);
  const minsLeftPadded = String(minsLeft).padStart(2, "0");
  const secsLeftPadded = String(secsLeft).padStart(2, "0");

  useLayoutEffect(() => {
    // Timer scaling was disabled to return to the original (larger) size.
    // Keeping this effect as a no-op avoids refactoring the rest of the component.
  }, [hoursLeft, minsLeftPadded, secsLeftPadded]);

  return (
    <div className="min-h-screen flex flex-col items-center bg-[#FFFFFF] font-sans px-4 sm:px-8 pb-6 pt-[96px] sm:pt-[120px]">
      {!clientUiReady ? (
        <div className="flex min-h-[70vh] w-full flex-col items-center justify-center gap-10">
          <div
            className="relative h-[140px] w-[140px]"
            aria-hidden="true"
          >
            <div className="absolute inset-0 animate-[spin_14s_linear_infinite]">
              {HOLE_STYLES.map((s, i) => (
                <div
                  key={s.id}
                  className="absolute left-1/2 top-1/2 h-9 w-9"
                  style={{
                    marginLeft: -18,
                    marginTop: -18,
                    transform: `rotate(${i * 72}deg) translateY(-52px)`,
                  }}
                >
                  <img
                    alt=""
                    src={s.iconSrc}
                    className="h-9 w-9 object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.08)]"
                    draggable={false}
                  />
                </div>
              ))}
            </div>
          </div>
          <p
            className="text-[24px] font-normal"
            style={{
              color: "#838383",
              fontFamily: FONT_HANDWRITING,
              fontWeight: 400,
              lineHeight: "normal",
            }}
          >
            Loading…
          </p>
        </div>
      ) : (
        <>
      <header className="flex flex-col items-center text-center">
        <div
          ref={cardResetLabelRef}
          className="w-max text-[24px] font-normal"
          style={{
            color: "#838383",
            fontFamily: FONT_HANDWRITING,
            fontWeight: 400,
            lineHeight: "normal",
          }}
        >
          card resets in:
        </div>
        <div
          className="mt-4 flex justify-center"
        >
          <div
            ref={timerRowRef}
            className="flex w-max max-w-none items-end justify-center gap-1 leading-none"
            style={{
              transformOrigin: "top center",
            }}
          >
          <span
            className="text-[64px] font-extralight"
            style={{ color: "#575757", fontFamily: FONT_ERI_SERIF, fontWeight: 200 }}
          >
            {hoursLeft}
          </span>
          <span
            className="mb-2 text-[24px] font-normal leading-none"
            style={{ color: "#575757", fontFamily: FONT_HANDWRITING }}
          >
            hr
          </span>
          <span
            className="text-[64px] font-extralight"
            style={{ color: "#575757", fontFamily: FONT_ERI_SERIF, fontWeight: 200 }}
          >
            :
          </span>
          <span
            className="text-[64px] font-extralight"
            style={{ color: "#575757", fontFamily: FONT_ERI_SERIF, fontWeight: 200 }}
          >
            {minsLeftPadded}
          </span>
          <span
            className="mb-2 text-[24px] font-normal leading-none"
            style={{ color: "#575757", fontFamily: FONT_HANDWRITING }}
          >
            mins
          </span>
          <span
            className="text-[64px] font-extralight"
            style={{ color: "#575757", fontFamily: FONT_ERI_SERIF, fontWeight: 200 }}
          >
            :
          </span>
          <span
            className="text-[64px] font-extralight"
            style={{ color: "#575757", fontFamily: FONT_ERI_SERIF, fontWeight: 200 }}
          >
            {secsLeftPadded}
          </span>
          <span
            className="mb-2 text-[24px] font-normal leading-none"
            style={{ color: "#575757", fontFamily: FONT_HANDWRITING }}
          >
            secs
          </span>
          </div>
        </div>
      </header>

      <div className="mt-[62.4px] sm:mt-16 grid w-full grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-start gap-y-8 sm:gap-y-0 gap-x-8">
        {/* Left: hole design buttons */}
        <div className="hidden sm:flex w-fit flex-col items-center justify-self-start gap-[16px] pt-0">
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
                  "flex h-[46px] w-[46px] sm:h-[54px] sm:w-[54px] shrink-0 items-center justify-center rounded-full border-0 bg-white select-none",
                  "outline-none ring-0 focus:outline-none focus:ring-0",
                  "transition-[box-shadow] duration-200",
                  selected
                    ? "shadow-[0_5px_22px_0_rgba(0,0,0,0.32)]"
                    : "shadow-[0_2px_8px_0_rgba(0,0,0,0.12)]",
                ].join(" ")}
              >
                <img
                  alt={s.label}
                  src={s.iconSrc}
                  className="h-9 w-9 object-contain"
                  draggable={false}
                />
              </button>
            );
          })}
        </div>

        <main className="flex min-w-0 flex-col items-center justify-self-center sm:col-start-2">
          <section
            className={[
              "w-[420px] max-w-[85vw] sm:max-w-[92vw] aspect-[420/260] h-auto rounded-[12.8px] sm:rounded-[16px] overflow-hidden shadow-[0_4px_16px_0_rgba(0,0,0,0.15)]",
              "px-6 py-7 sm:px-10 sm:py-10 transition-[background-color] duration-200",
            ].join(" ")}
            style={{ backgroundColor: cardTheme.hex }}
          >
            <h2
              className="text-center text-[42px] font-normal leading-none"
              style={{
                color: "#575757",
                fontFamily: FONT_HANDWRITING,
              }}
            >
              punch.
            </h2>

            <div
              className={[
                "mt-7 grid grid-cols-5 place-items-center",
                holeStyleId === "butterfly"
                  ? "gap-[14px]"
                  : holeStyleId === "heart"
                    ? "gap-[18px]"
                    : "gap-5",
              ].join(" ")}
              role="group"
              aria-label="Punch card holes"
            >
              {holes.map((n) => {
                const isPunched = punched.includes(n);
                const filterId = `hole-filter-${n}`;
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={(e) => {
                      punchHole(n);
                      e.currentTarget.blur();
                    }}
                    aria-label={`Hole ${n} ${isPunched ? "punched" : "not punched"}`}
                    className={[
                      "relative w-12 h-12 max-sm:w-10 max-sm:h-10 rounded-full flex items-center justify-center select-none",
                      "outline-none ring-0 focus:outline-none focus:ring-0",
                      "[-webkit-tap-highlight-color:transparent]",
                      "transition-colors duration-150",
                    ].join(" ")}
                  >
                    {isPunched ? (
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 40 40"
                        fill="none"
                      className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 w-full h-full"
                        aria-hidden="true"
                      >
                        <g filter={`url(#${filterId})`}>
                          <circle cx="20" cy="20" r="20" fill="#FFFFFF" />
                        </g>
                        <defs>
                          <filter
                            id={filterId}
                            x="0"
                            y="0"
                            width="40"
                            height="41"
                            filterUnits="userSpaceOnUse"
                            colorInterpolationFilters="sRGB"
                          >
                            <feFlood floodOpacity="0" result="BackgroundImageFix" />
                            <feBlend
                              mode="normal"
                              in="SourceGraphic"
                              in2="BackgroundImageFix"
                              result="shape"
                            />
                            <feColorMatrix
                              in="SourceAlpha"
                              type="matrix"
                              values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0"
                              result="hardAlpha"
                            />
                            <feOffset dy="1" />
                            <feGaussianBlur stdDeviation="2.5" />
                            <feComposite
                              in2="hardAlpha"
                              operator="arithmetic"
                              k2="-1"
                              k3="1"
                            />
                            <feColorMatrix
                              type="matrix"
                              values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.18 0"
                            />
                            <feBlend
                              mode="normal"
                              in2="shape"
                              result="effect1_innerShadow_30_344"
                            />
                          </filter>
                        </defs>
                      </svg>
                    ) : null}

                    <img
                      alt=""
                      src={holeStyle.iconSrc}
                      className="absolute left-1/2 top-1/2 w-[156px] h-[156px] max-sm:w-[120px] max-sm:h-[120px] object-contain aspect-square"
                      style={{
                        opacity: holeStyle.id === "clover" ? 0.8 : 1,
                        transform: `translate(-50%, calc(-50% + ${holeStyle.iconOffsetY ?? 0}px)) scale(1.3)`,
                      }}
                      draggable={false}
                    />
                    <span
                      className={[
                        "relative z-10 text-[23px] font-normal",
                        "max-sm:text-[20px]",
                        isPunched ? "opacity-90" : "opacity-100",
                      ].join(" ")}
                      style={{
                        color: "#575757",
                        fontFamily: FONT_BRISTOL,
                        fontWeight: 400,
                        lineHeight: "normal",
                      }}
                    >
                      {n}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <div
            className="mt-5 text-center text-[24px] font-normal"
            style={{
              color: "#838383",
              fontFamily: FONT_HANDWRITING,
              fontWeight: 400,
              lineHeight: "normal",
            }}
          >
            click to punch
          </div>

          <button
            type="button"
            onClick={resetCard}
            className={[
              "mt-4 rounded-full bg-white px-4 py-2 text-center text-[24px] font-normal",
              "hidden sm:block",
              "border-[#E8E8E8]",
              resetOutlineThick ? "border-[2px]" : "border-[1px]",
              "transition-colors transition-[border-width] duration-150",
              // Only show the temporary border-thickness pulse; remove focus ring stroke.
              "hover:bg-zinc-50 focus:outline-none focus:ring-0",
            ].join(" ")}
            style={{
              color: "#838383",
              fontFamily: FONT_HANDWRITING,
              fontWeight: 400,
              lineHeight: "normal",
            }}
          >
            Reset Card
          </button>

          <div className="sr-only" aria-live="polite">
            {dateKey ? `Active date ${dateKey}.` : "Loading date."}
          </div>
        </main>

        {/* Right: card background color buttons — layout/shadows match Figma (colours unchanged) */}
        <div className="hidden sm:flex w-fit flex-col items-center justify-self-end gap-[10px] pt-0 mr-0 sm:mr-5">
          {CARD_THEMES.map((t) => {
            const selected = t.id === cardThemeId;

            // Inactive outline color chosen to meet WCAG contrast for graphical UI.
            // Background is the page: #FFFFFF
            const inactiveBorder = "#8A8A8A";

            const shadowClass = selected
              ? "shadow-[0_2px_8px_0_rgba(0,0,0,0.22),0_3px_14px_0_rgba(0,0,0,0.18)]"
              : "shadow-[0_1px_3px_0_rgba(0,0,0,0.10)]";

            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setCardThemeId(t.id)}
                aria-label={`Card theme: ${t.label}`}
                aria-pressed={selected}
                className={[
                  "box-border flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[0.75px] select-none",
                  "outline-none ring-0 focus:outline-none focus:ring-0",
                  "transition-[box-shadow,border-color] duration-200",
                  shadowClass,
                ].join(" ")}
                style={{
                  backgroundColor: t.hex,
                  borderColor: selected ? "transparent" : inactiveBorder,
                }}
              />
            );
          })}
        </div>
      </div>
      <div className="sm:hidden w-full flex flex-col items-center mt-10">
        {/* Mobile row 1: hole design buttons (5) */}
        <div className="flex items-center justify-center gap-[11.52px]">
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
                  "flex h-[38.88px] w-[38.88px] shrink-0 items-center justify-center rounded-full bg-white select-none",
                  "box-border border-[0.75px] border-[#E8E8E8]",
                  "outline-none ring-0 focus:outline-none focus:ring-0",
                  "transition-[box-shadow,border-color] duration-200",
                  selected
                    ? "shadow-[0_3px_12px_0_rgba(0,0,0,0.12)]"
                    : "shadow-[0_1px_3px_0_rgba(0,0,0,0.06)]",
                ].join(" ")}
              >
                <img
                  alt={s.label}
                  src={s.iconSrc}
                  className="h-[30.96px] w-[30.96px] object-contain"
                  draggable={false}
                />
              </button>
            );
          })}
        </div>

        {/* Mobile row 2: card theme buttons (6) */}
        <div className="mt-7 flex items-center justify-center gap-[6.14px]">
          {CARD_THEMES.map((t) => {
            const selected = t.id === cardThemeId;

            const inactiveBorder = "#8A8A8A";
            const shadowClass = selected
              ? "shadow-[0_2px_8px_0_rgba(0,0,0,0.22),0_3px_14px_0_rgba(0,0,0,0.18)]"
              : "shadow-[0_1px_3px_0_rgba(0,0,0,0.10)]";

            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setCardThemeId(t.id)}
                aria-label={`Card theme: ${t.label}`}
                aria-pressed={selected}
                className={[
                  "box-border flex h-[30.72px] w-[30.08px] shrink-0 items-center justify-center rounded-full border-[0.75px] select-none",
                  "outline-none ring-0 focus:outline-none focus:ring-0",
                  "transition-[box-shadow,border-color] duration-200",
                  shadowClass,
                ].join(" ")}
                style={{
                  backgroundColor: t.hex,
                  borderColor: selected ? "transparent" : inactiveBorder,
                }}
              />
            );
          })}
        </div>

        {/* Mobile reset button (kept functional, but below the two rows) */}
        <button
          type="button"
          onClick={resetCard}
          className={[
            "mt-8 rounded-full bg-white px-4 py-2 text-center text-[24px] font-normal",
            "border-[#E8E8E8]",
            resetOutlineThick ? "border-[2px]" : "border-[1px]",
            "transition-colors transition-[border-width] duration-150",
            "hover:bg-zinc-50 focus:outline-none focus:ring-0",
          ].join(" ")}
          style={{
            color: "#838383",
            fontFamily: FONT_HANDWRITING,
            fontWeight: 400,
            lineHeight: "normal",
          }}
        >
          Reset Card
        </button>
      </div>
        </>
      )}
    </div>
  );
}