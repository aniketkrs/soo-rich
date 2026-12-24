"use client";
import { useState } from "react";
import { CircleCheck, Download, NotebookPen, Share2, Smartphone, Wind, Lamp, Clock, Info } from "lucide-react";
import { Brand, Ripples, ScoreMoon, UserScreen } from "./UserBits";
import type { Ritual } from "@/lib/ui/ritual";

export function RitualIcon({ icon, size = 20 }: { icon: Ritual["icon"]; size?: number }) {
  const I = { notebook: NotebookPen, phone: Smartphone, breath: Wind, light: Lamp, clock: Clock }[icon];
  return <I size={size} aria-hidden="true" />;
}

/** Draws a 1080 x 1350 card in the browser. Nothing is uploaded. */
async function drawCard(score: number, line: string, r: Ritual) {
  const c = document.createElement("canvas");
  c.width = 1080; c.height = 1350;
  const g = c.getContext("2d")!;
  const bg = g.createLinearGradient(0, 0, 0, 1350);
  bg.addColorStop(0, "#2c2560"); bg.addColorStop(0.55, "#16163a"); bg.addColorStop(1, "#10112b");
  g.fillStyle = bg; g.fillRect(0, 0, 1080, 1350);
  for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,247,231,${Math.random() * 0.6})`; g.beginPath(); g.arc(Math.random() * 1080, Math.random() * 640, Math.random() * 2.2, 0, 7); g.fill(); }
  const m = g.createRadialGradient(470, 330, 20, 540, 400, 230);
  m.addColorStop(0, "#ffecc0"); m.addColorStop(0.45, "#ffdd9b"); m.addColorStop(1, "#ffbe77");
  g.fillStyle = m; g.beginPath(); g.arc(540, 400, 230, 0, 7); g.fill();
  g.textAlign = "center"; g.fillStyle = "#10112b";
  g.font = "500 190px Georgia, serif"; g.fillText(String(score), 540, 455);
  g.font = "700 40px sans-serif"; g.fillText("out of 100", 540, 520);
  g.fillStyle = "#fff7e7"; g.font = "500 76px Georgia, serif"; g.fillText(line, 540, 780, 960);
  g.fillStyle = "#ffda94"; g.font = "500 40px sans-serif"; g.fillText("Tonight’s ritual · 1 minute", 540, 900);
  g.fillStyle = "#fff7e7"; g.font = "500 56px Georgia, serif"; g.fillText(r.title, 540, 985, 960);
  g.fillStyle = "#bebedb"; g.font = "500 38px sans-serif";
  const words = r.body.split(" "); let row = "", y = 1065;
  for (const w of words) { if (g.measureText(row + w).width > 900) { g.fillText(row.trim(), 540, y); row = ""; y += 52; } row += w + " "; }
  g.fillText(row.trim(), 540, y);
  g.fillStyle = "#ffda94"; g.font = "500 46px Georgia, serif"; g.fillText("Soo Rich ✦", 540, 1280);
  return c;
}

export async function saveCard(score: number, line: string, r: Ritual) {
  const c = await drawCard(score, line, r);
  const a = document.createElement("a");
  a.href = c.toDataURL("image/png");
  a.download = "soo-rich-sleep-card.png";
  a.click();
}

export function ResultCardView({
  score, line, quote, ritual, saved, onShare, onContinue, continueLabel = "Continue   →", note,
}: {
  score: number; line: string; quote: string; ritual: Ritual; saved: "email" | "unconfirmed-email" | "private" | "unconfirmed";
  onShare: () => void; onContinue: () => void; continueLabel?: string; note?: React.ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const stored = saved === "email" || saved === "unconfirmed-email";
  return (
    <UserScreen sky="short" label="Your personal result">
      <div className="u-top"><Brand /></div>
      <div className="u-in" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: -14 }}>
        <h1 className="u-h3" style={{ fontSize: 26 }}>Your sleep<br />score</h1>
        <ScoreMoon score={score} />
      </div>
      <h2 className="u-h1 u-in" style={{ fontSize: 32, marginTop: 112 }}>{line}</h2>
      {quote && <p className="u-quote u-in">“{quote}”</p>}
      <section className="u-card u-in" style={{ marginTop: 24 }} aria-label="Tonight’s ritual">
        <div style={{ position: "absolute", right: 0, top: 0, width: 150 }}><Ripples height={48} /></div>
        <div className="u-kicker"><RitualIcon icon={ritual.icon} /> Tonight’s ritual  ·  1 minute</div>
        <h3 className="u-h3" style={{ marginTop: 14 }}>{ritual.title}</h3>
        <p>{ritual.body}</p>
      </section>
      <div className="u-ok" style={{ marginTop: 22, color: stored ? undefined : "var(--u-lilac)" }}>
        {stored ? <CircleCheck size={18} aria-hidden="true" /> : <Info size={18} aria-hidden="true" />}
        {saved === "email" ? "Saved for you  ·  Email updates on" : saved === "unconfirmed-email" ? "Saved for you  ·  Email updates not confirmed" : saved === "unconfirmed" ? "Local view  ·  Save not confirmed" : "No email saved  ·  No messages"}
      </div>
      {note}
      <div className="u-grow" />
      <div className="u-row" style={{ marginTop: 22 }}>
        <button className="u-btn gold" disabled={busy} onClick={async () => { setBusy(true); await saveCard(score, line, ritual).finally(() => setBusy(false)); }}>
          <Download size={19} aria-hidden="true" /> Save my card
        </button>
        <button className="u-btn soft" onClick={onShare}><Share2 size={19} aria-hidden="true" /> Share my card</button>
      </div>
      <button className="u-link gold" style={{ marginTop: 14 }} onClick={onContinue}>{continueLabel}</button>
    </UserScreen>
  );
}

export function SharePreview({ ritual, link, onCancel }: { ritual: Ritual; link: string; onCancel: () => void }) {
  const [done, setDone] = useState<string | null>(null);
  const text = `My one-minute ritual: ${ritual.body} Take the Soo Rich sleep check:`;
  async function share() {
    try {
      if (navigator.share) { await navigator.share({ title: "My one-minute ritual", text, url: link }); setDone("Shared."); return; }
      await navigator.clipboard.writeText(`${text} ${link}`);
      setDone("Copied. Paste it anywhere.");
    } catch { setDone(null); }
  }
  return (
    <UserScreen label="Share my card">
      <div className="u-top"><Brand /></div>
      <h1 className="u-h2 u-in" style={{ marginTop: 30 }}>Share my card</h1>
      <section className="u-card u-in" style={{ marginTop: 28, padding: 26, background: "linear-gradient(160deg,#2c2560,#202141)" }} aria-label="What will be shared">
        <div className="u-kicker"><RitualIcon icon={ritual.icon} /> My one-minute ritual</div>
        <h2 className="u-h3" style={{ marginTop: 16, fontSize: 28 }}>{ritual.title}</h2>
        <p style={{ fontSize: 17 }}>{ritual.body}</p>
        <div style={{ marginTop: 26, font: "500 20px Instrument, Georgia, serif", color: "var(--u-gold)" }}>Soo Rich ✦</div>
      </section>
      <p className="u-sub u-center" style={{ marginTop: 22 }}>Your score, private words and email stay off the shared card.</p>
      <div className="u-grow" />
      <p className="u-note u-center" aria-live="polite" style={{ minHeight: 22 }}>{done}</p>
      <button className="u-btn gold" style={{ marginTop: 10 }} onClick={share}><Share2 size={19} aria-hidden="true" /> Share this ritual</button>
      <button className="u-link" style={{ marginTop: 8 }} onClick={onCancel}>Cancel</button>
    </UserScreen>
  );
}
