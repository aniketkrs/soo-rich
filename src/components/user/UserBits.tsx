"use client";
import Link from "next/link";
import { ChevronLeft, Sparkles } from "lucide-react";

export function UserScreen({ children, sky, label }: { children: React.ReactNode; sky?: "tall" | "short" | "dim"; label?: string }) {
  return (
    <div className="u-app">
      <main className="u-screen" aria-label={label}>
        {sky && <div className={"u-sky" + (sky === "short" ? " short" : sky === "dim" ? " dim" : "")} aria-hidden="true" />}
        {children}
      </main>
    </div>
  );
}

export function Brand({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="u-brand" aria-label="Soo Rich home">
      Soo Rich <Sparkles size={18} aria-hidden="true" />
    </Link>
  );
}

export function TopBar({ onBack, step, total = 7 }: { onBack?: () => void; step?: number; total?: number }) {
  return (
    <div className="u-top">
      {onBack ? (
        <button type="button" className="u-back" onClick={onBack}>
          <ChevronLeft size={23} aria-hidden="true" /> Back
        </button>
      ) : (
        <Brand />
      )}
      {step !== undefined && (
        <div className="u-steps" role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={step} aria-label={`Step ${step} of ${total}`}>
          {Array.from({ length: total }, (_, i) => <i key={i} className={i < step ? "on" : ""} />)}
        </div>
      )}
    </div>
  );
}

/** Soft contour lines, like the Ripples layer in the design. */
export function Ripples({ height = 78, seed = 4, lines = 9 }: { height?: number; seed?: number; lines?: number }) {
  const w = 402;
  const paths = Array.from({ length: lines }, (_, i) => {
    const y0 = (height / (lines + 1)) * (i + 1);
    const amp = 4 + ((i * 7 + seed) % 5);
    const ph = (i * 1.7 + seed) % 6.28;
    let d = `M0 ${y0.toFixed(1)}`;
    for (let x = 0; x <= w; x += 12) d += ` L${x} ${(y0 + Math.sin(x / 46 + ph) * amp * 0.6 + Math.sin(x / 19 + ph * 2) * 1.4).toFixed(1)}`;
    return d;
  });
  return (
    <svg className="u-ripple" viewBox={`0 0 ${w} ${height}`} height={height} preserveAspectRatio="none" aria-hidden="true">
      {paths.map((d, i) => <path key={i} d={d} fill="none" stroke="currentColor" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
    </svg>
  );
}

/** Moon with a tick ring that fills to the score. */
export function ScoreMoon({ score }: { score: number }) {
  const ticks = 52;
  const on = Math.round((Math.max(0, Math.min(100, score)) / 100) * ticks);
  return (
    <div className="u-score" role="img" aria-label={`Sleep score ${score} out of 100`}>
      <svg className="u-ticks" viewBox="0 0 178 178" aria-hidden="true">
        {Array.from({ length: ticks }, (_, i) => {
          const a = (i / ticks) * Math.PI * 2 - Math.PI / 2;
          return <circle key={i} cx={89 + Math.cos(a) * 86} cy={89 + Math.sin(a) * 86} r="2" fill={i < on ? "#FFDA94" : "#FFFFFF50"} />;
        })}
      </svg>
      <div className="moon"><b>{score}</b><small>out of 100</small></div>
    </div>
  );
}

export function QuietMoon({ pulse }: { pulse?: boolean }) {
  return <div className={"u-icon-moon" + (pulse ? " u-pulse" : "")} style={{ background: "radial-gradient(circle at 34% 28%,#ffecc0 0,#ffdd9b 42%,#ffbe77 100%)", boxShadow: "0 0 70px -6px #ffda9477" }} aria-hidden="true" />;
}

export function Credit() {
  return <p className="u-foot">Concept built for Soo Rich by Aniket Kumar. Not an official Soo Rich page.</p>;
}
