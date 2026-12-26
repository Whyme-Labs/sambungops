// SambungOps demo video. Every call clip is a real Twilio call captured by ../capture.mjs (screen + both audio
// tracks); times below are seconds on each scene's capture clock (see public/capture/edit.json). Music is
// silent while a call plays. Desk/phone rectangles are in captured-video pixels (2x CSS).
import React from "react";
import { AbsoluteFill, Sequence, Freeze, useCurrentFrame, interpolate, spring, Easing, staticFile } from "remotion";
import { Video, Audio } from "@remotion/media";
import { loadFont } from "@remotion/fonts";
import E from "../public/capture/edit.json";

export const FPS = 30;
const C = { bg: "#0b231b", deep: "#061510", paper: "#f4f5ef", lime: "#d5f178", amber: "#f3b44c", red: "#ff7b5c", mint: "#a9dcc0", ink: "#193128" };
const SANS = "'Hanken Grotesk', 'PingFang SC', 'Hiragino Sans GB', sans-serif";
const SERIF = "Newsreader, 'Songti SC', serif";
const MONO = "'IBM Plex Mono', monospace";
loadFont({ family: "Hanken Grotesk", url: staticFile("fonts/hanken-grotesk-latin-wght-normal.woff2"), weight: "100 900" });
loadFont({ family: "Newsreader", url: staticFile("fonts/newsreader-latin-wght-normal.woff2"), weight: "200 800" });
loadFont({ family: "Newsreader", url: staticFile("fonts/newsreader-latin-wght-italic.woff2"), weight: "200 800", style: "italic" });
loadFont({ family: "IBM Plex Mono", url: staticFile("fonts/ibm-plex-mono-latin-500-normal.woff2"), weight: "500" });

type V = { file: string; offset: number; duration: number; w: number; h: number };
type Scene = { videos: Record<string, V>; audio: Record<string, { file: string; offset: number }> };
const S = E as unknown as Record<string, Scene>;
type Rect = [number, number, number, number];
type Tone = "lime" | "amber" | "red";
type Note = { t: number; d: number; on: "desk" | "phone"; r: Rect; label: string; tone?: Tone; zoom?: number };
type Stamp = { t: number; d: number; text: string; sub?: string; tone: Tone };
type Cap = { t: number; e: number; who: "caller" | "agent" | "mei"; text: string; en?: string };
type Piece = [number, number] | { freeze: number; d: number };
type Call = {
  kind: "call"; scene: string; pieces: Piece[]; layout: "left" | "right" | "full"; music?: boolean;
  label: string; phone?: string; desk?: string; caps?: Cap[]; notes?: Note[]; stamps?: Stamp[]; intro?: [string, string];
};
type Card = { kind: "card"; d: number; el: React.FC; sfx?: string };
type Block = Call | Card;
const toneC = (t: Tone = "lime") => C[t];
const pieceLen = (p: Piece) => (Array.isArray(p) ? p[1] - p[0] : p.d);
const blockLen = (b: Block) => Math.round((b.kind === "card" ? b.d : b.pieces.reduce((s, p) => s + pieceLen(p), 0)) * FPS);

// Desk rows on an unscrolled desk (centre y in 1280-wide CSS px -> captured px rectangle).
const row = (cy: number): Rect => [124, cy * 2 - 48, 1384, 96];
const D = { equip: row(553), warranty: row(598), inspect: row(644), part: row(735), timeline: [1560, 480, 900, 660] as Rect, pill: [2150, 374, 330, 56] as Rect };
const TD = { inspect: row(295), part: row(386), ring: [136, 1030, 390, 92] as Rect }; // technician scene: desk scrolled to the controls

// ---------- shared animation pieces ----------
const pop = (f: number, delay = 0, damping = 11) => spring({ frame: f - delay, fps: FPS, config: { damping, mass: 0.55, stiffness: 170 } });
const ease = (f: number, a: number, b: number, from = 0, to = 1) =>
  interpolate(f, [a, b], [from, to], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.bezier(0.16, 1, 0.3, 1) });
const rnd = (i: number) => ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1;

// Words that jump in one by one: drop from above, overshoot, settle; *star* marks lime words.
const Kinetic: React.FC<{ text: string; f: number; size: number; color?: string; font?: string; weight?: number; stagger?: number; delay?: number; italic?: boolean; hi?: string }> = ({ text, f, size, color = "#fff", font = SANS, weight = 850, stagger = 3, delay = 0, italic, hi = C.lime }) => {
  let on = false;
  const words = text.split(" ").map((w) => { const s = w.startsWith("*"); if (s) on = true; const word = { w: w.replace(/\*/g, ""), hi: on }; if (w.endsWith("*")) on = false; return word; });
  return (
    <span style={{ fontFamily: font, fontSize: size, fontWeight: weight, color, fontStyle: italic ? "italic" : "normal", lineHeight: 1.02, letterSpacing: font === SANS ? -size * 0.03 : 0 }}>
      {words.map((x, i) => {
        const p = pop(f, delay + i * stagger);
        return (
          <span key={i} style={{ display: "inline-block", marginRight: size * 0.24, color: x.hi ? hi : color, opacity: Math.min(1, p * 2),
            transform: `translateY(${(1 - p) * -size * 0.9}px) rotate(${(1 - p) * (rnd(i + text.length) * 30 - 15)}deg) scale(${0.5 + p * 0.5})` }}>{x.w}</span>
        );
      })}
    </span>
  );
};

const Bg: React.FC<{ tint?: string }> = ({ tint = C.bg }) => (
  <AbsoluteFill style={{ background: `radial-gradient(1200px 800px at 70% 20%, #154434 0%, ${tint} 55%, ${C.deep} 100%)` }}>
    <AbsoluteFill style={{ opacity: 0.07, backgroundImage: "linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)", backgroundSize: "64px 64px" }} />
  </AbsoluteFill>
);

const Chip: React.FC<{ children: React.ReactNode; color?: string; fg?: string; size?: number }> = ({ children, color = C.lime, fg = C.ink, size = 20 }) => (
  <span style={{ fontFamily: MONO, fontSize: size, letterSpacing: 2, textTransform: "uppercase", background: color, color: fg, padding: `${size * 0.3}px ${size * 0.6}px`, borderRadius: 6, whiteSpace: "nowrap" }}>{children}</span>
);

// ---------- call scenes ----------
const LAYOUT = {
  left: { phone: { x: 96, y: 96, k: 0.5 }, desk: { x: 580, y: 108, k: 0.5 } },
  right: { phone: { x: 1394, y: 96, k: 0.5 }, desk: { x: 56, y: 108, k: 0.5 } },
  full: { phone: { x: 0, y: 0, k: 0 }, desk: { x: 0, y: -40, k: 0.75 } },
};

const sceneTime = (b: Call, f: number) => {
  let acc = 0;
  for (const p of b.pieces) {
    const len = pieceLen(p), a = Array.isArray(p) ? p[0] : p.freeze;
    if (f / FPS < acc + len) return a + (f / FPS - acc);
    acc += len;
  }
  const last = b.pieces[b.pieces.length - 1];
  return Array.isArray(last) ? last[1] : last.freeze + last.d;
};

const Media: React.FC<{ b: Call; p: Piece }> = ({ b, p }) => {
  const sc = S[b.scene], L = LAYOUT[b.layout];
  const at = Array.isArray(p) ? p[0] : p.freeze;
  const vid = (name: string, box: { x: number; y: number; k: number }, phone: boolean) => {
    const v = sc.videos[name], trim = Math.max(0, Math.round((at - v.offset) * FPS));
    const el = <Video src={staticFile(v.file)} muted trimBefore={Array.isArray(p) ? trim : undefined} style={{ width: v.w * 2 * box.k, height: v.h * 2 * box.k, display: "block" }} />;
    return (
      <div style={{ position: "absolute", left: box.x, top: box.y, borderRadius: phone ? 40 : 14, overflow: "hidden", boxShadow: "0 30px 80px rgba(0,0,0,.55)", border: phone ? "10px solid #020a07" : "none" }}>
        {!phone && b.layout !== "full" && (
          <div style={{ height: 30, background: "#e3e6dd", display: "flex", alignItems: "center", gap: 8, paddingLeft: 14 }}>
            {["#ff6159", "#ffbd2e", "#28c941"].map((c) => <span key={c} style={{ width: 12, height: 12, borderRadius: 6, background: c }} />)}
            <span style={{ fontFamily: MONO, fontSize: 14, color: "#55645c", marginLeft: 18 }}>sambungops.swmengappdev.workers.dev/desk</span>
          </div>
        )}
        {Array.isArray(p) ? el : <Freeze frame={trim}>{el}</Freeze>}
      </div>
    );
  };
  return (
    <>
      {b.desk && vid(b.desk, L.desk, false)}
      {b.phone && vid(b.phone, L.phone, true)}
      {Array.isArray(p) && Object.entries(sc.audio).map(([k, a]) => (
        <Audio key={k} src={staticFile(a.file)} trimBefore={Math.round((p[0] - a.offset) * FPS)} volume={k.endsWith("remote") ? 1 : 0.85} />
      ))}
    </>
  );
};

const stageRect = (b: Call, n: Note) => {
  const L = LAYOUT[b.layout], box = n.on === "desk" ? L.desk : L.phone, top = n.on === "desk" && b.layout !== "full" ? 30 : 0;
  const pad = n.on === "phone" ? 10 : 0;
  return { x: box.x + pad + n.r[0] * box.k, y: box.y + pad + top + n.r[1] * box.k, w: n.r[2] * box.k, h: n.r[3] * box.k };
};

const Notes: React.FC<{ b: Call; st: number }> = ({ b, st }) => (
  <>
    {(b.notes || []).filter((n) => st >= n.t && st < n.t + n.d).map((n, i) => {
      const r = stageRect(b, n), lf = (st - n.t) * FPS, p = pop(lf, 0, 13), out = ease(lf, (n.d - 0.25) * FPS, n.d * FPS, 1, 0);
      const col = toneC(n.tone);
      return (
        <div key={i} style={{ position: "absolute", left: r.x - 8, top: r.y - 6, width: r.w + 16, height: r.h + 12, opacity: out }}>
          <div style={{ position: "absolute", inset: 0, border: `5px solid ${col}`, borderRadius: 14, boxShadow: `0 0 0 9999px rgba(4,16,12,${0.38 * p}), 0 0 40px ${col}`, transform: `scale(${1.25 - 0.25 * p})` }} />
          <div style={{ position: "absolute", left: -4, top: -62, transform: `translateY(${(1 - p) * 30}px) rotate(${(1 - p) * -8}deg)`, opacity: p, transformOrigin: "left bottom" }}>
            <span style={{ fontFamily: SANS, fontWeight: 850, fontSize: 32, background: col, color: C.ink, padding: "8px 18px", borderRadius: 10, whiteSpace: "nowrap", boxShadow: "0 10px 30px rgba(0,0,0,.35)" }}>{n.label}</span>
          </div>
        </div>
      );
    })}
  </>
);

const Stamps: React.FC<{ b: Call; st: number }> = ({ b, st }) => (
  <>
    {(b.stamps || []).filter((s) => st >= s.t && st < s.t + s.d).map((s, i) => {
      const lf = (st - s.t) * FPS, p = pop(lf, 0, 9), out = ease(lf, (s.d - 0.3) * FPS, s.d * FPS, 1, 0), col = toneC(s.tone);
      return (
        <AbsoluteFill key={i} style={{ justifyContent: "center", alignItems: "center", opacity: out, pointerEvents: "none" }}>
          <div style={{ transform: `rotate(-6deg) scale(${2.4 - 1.4 * p})`, opacity: Math.min(1, p * 1.6), textAlign: "center", background: "rgba(6,21,16,.82)", border: `8px solid ${col}`, borderRadius: 18, padding: "18px 44px" }}>
            <div style={{ fontFamily: SANS, fontWeight: 900, fontSize: 92, color: col, letterSpacing: -2, lineHeight: 1 }}>{s.text}</div>
            {s.sub && <div style={{ fontFamily: SERIF, fontStyle: "italic", fontSize: 40, color: "#fff", marginTop: 8 }}>{s.sub}</div>}
          </div>
        </AbsoluteFill>
      );
    })}
  </>
);

const Captions: React.FC<{ b: Call; st: number }> = ({ b, st }) => {
  const cap = [...(b.caps || [])].reverse().find((c) => st >= c.t - 0.15 && st <= c.e + 0.9);
  if (!cap) return null;
  const han = /[\u3400-\u9fff]/.test(cap.text);
  const words = han ? Array.from(cap.text) : cap.text.split(" ");
  const n = words.length, size = cap.text.length > 120 ? 29 : cap.text.length > 70 ? 35 : 42;
  const who = { caller: ["Caller", C.lime, C.ink], agent: ["AI agent · Twilio", "#fff", C.ink], mei: ["Technician · Mei", C.amber, C.ink] }[cap.who];
  const left = b.layout === "right" ? 56 : 580;
  let on = false;
  return (
    <div style={{ position: "absolute", left, top: 958, width: 1284, display: "flex", gap: 22, alignItems: "flex-start" }}>
      <div style={{ paddingTop: 6 }}><Chip color={who[1]} fg={who[2]} size={18}>{who[0]}</Chip></div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: SANS, fontWeight: 750, fontSize: size, color: "#fff", lineHeight: 1.18, letterSpacing: -0.5 }}>
          {words.map((w, i) => {
            const s = w.startsWith("*"); if (s) on = true; const hi = on; if (w.endsWith("*")) on = false;
            const at = cap.t + (cap.e - cap.t) * (i / n) * 0.95, p = st < at ? 0 : pop((st - at) * FPS, 0, 10);
            return (
              <span key={i} style={{ display: "inline-block", marginRight: han ? 0 : size * 0.26, color: hi ? C.lime : "#fff", opacity: p,
                transform: `translateY(${(1 - p) * 26}px) scale(${0.6 + 0.4 * p})` }}>{w.replace(/\*/g, "")}</span>
            );
          })}
        </div>
        {cap.en && <div style={{ fontFamily: SERIF, fontStyle: "italic", fontSize: 30, color: C.mint, marginTop: 6, opacity: ease((st - cap.t) * FPS, 4, 14) }}>{cap.en}</div>}
      </div>
    </div>
  );
};

const CallScene: React.FC<{ b: Call }> = ({ b }) => {
  const f = useCurrentFrame(), st = sceneTime(b, f);
  // Camera: drift in slowly; push toward a zoom note while it is up.
  const z = (b.notes || []).find((n) => n.zoom && st >= n.t - 0.3 && st < n.t + n.d);
  let cam = `scale(${1 + 0.02 * (f / Math.max(1, blockLen(b)))})`, origin = "960px 540px";
  if (z) {
    const r = stageRect(b, z), cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    const p = ease((st - z.t + 0.3) * FPS, 0, 12) * ease((st - z.t) * FPS, (z.d - 0.4) * FPS, z.d * FPS, 1, 0);
    origin = `${cx}px ${cy}px`; cam = `translate(${(960 - cx) * p * 0.55}px, ${(520 - cy) * p * 0.55}px) scale(${1 + (z.zoom! - 1) * p})`;
  }
  let acc = 0;
  const L = LAYOUT[b.layout];
  return (
    <AbsoluteFill>
      <Bg />
      <AbsoluteFill style={{ transform: cam, transformOrigin: origin }}>
        {b.pieces.map((p, i) => { const from = Math.round(acc * FPS); acc += pieceLen(p); return (
          <Sequence key={i} from={from} durationInFrames={Math.round(pieceLen(p) * FPS)} premountFor={30}><Media b={b} p={p} /></Sequence>
        ); })}
        <Notes b={b} st={st} />
      {b.layout !== "full" && (
        <>
          {b.phone && <div style={{ position: "absolute", left: L.phone.x + 4, top: 64, fontFamily: MONO, fontSize: 17, color: C.mint, letterSpacing: 2 }}>{b.phone === "tech" ? "MEI'S BROWSER · TWILIO VOICE SDK" : b.phone === "customer" ? "CUSTOMER VIEW" : "CALLER · BROWSER CALL VIA TWILIO"}</div>}
          {b.desk && <div style={{ position: "absolute", left: L.desk.x + 4, top: 78, fontFamily: MONO, fontSize: 17, color: C.mint, letterSpacing: 2 }}>VENDOR DESK · LIVE CASE RECORD</div>}
        </>
      )}
      </AbsoluteFill>
      <div style={{ position: "absolute", right: 56, top: 18, display: "flex", gap: 12, alignItems: "center" }}>
        {b.music === false || b.music === undefined ? <span style={{ width: 16, height: 16, borderRadius: 8, background: C.red, opacity: 0.55 + 0.45 * Math.sin(f / 5) }} /> : null}
        <Chip color="rgba(6,21,16,.9)" fg="#fff" size={18}>{b.label}</Chip>
      </div>
      <Captions b={b} st={st} />
      <Stamps b={b} st={st} />
      {b.intro && f < 1.9 * FPS && (
        <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", background: `rgba(6,21,16,${0.86 * ease(f, 1.5 * FPS, 1.9 * FPS, 1, 0)})` }}>
          <div style={{ textAlign: "center", opacity: ease(f, 1.5 * FPS, 1.9 * FPS, 1, 0) }}>
            <Kinetic text={b.intro[0]} f={f} size={170} stagger={2} />
            <div style={{ marginTop: 14 }}><Kinetic text={b.intro[1]} f={f} size={46} font={SERIF} weight={500} italic delay={8} color={C.mint} stagger={2} /></div>
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};

// ---------- cards ----------
const Title: React.FC = () => {
  const f = useCurrentFrame();
  const letters = Array.from("SambungOps");
  return (
    <AbsoluteFill>
      <Bg />
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", flexDirection: "column" }}>
        <div style={{ display: "flex" }}>
          {letters.map((l, i) => { const p = pop(f, i * 2, 8); return (
            <span key={i} style={{ fontFamily: SANS, fontWeight: 900, fontSize: 250, letterSpacing: -10, color: i >= 7 ? C.lime : "#fff", display: "inline-block",
              transform: `translateY(${(1 - p) * (i % 2 ? 300 : -300)}px) rotate(${(1 - p) * (rnd(i) * 80 - 40)}deg)`, opacity: Math.min(1, p * 2) }}>{l}</span>
          ); })}
        </div>
        <div style={{ marginTop: 10 }}><Kinetic text="The voice agent that only promises *what's on the record.*" f={f} size={58} font={SERIF} weight={450} italic delay={22} stagger={3} /></div>
        <div style={{ marginTop: 44, opacity: ease(f, 45, 60) }}><Chip color="rgba(213,241,120,.16)" fg={C.lime}>Twilio Voice AI Hackathon · Track 1 · Field service</Chip></div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const Stack: React.FC<{ lines: { t: string; size: number; font?: string; color?: string; italic?: boolean; weight?: number }[] }> = ({ lines }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill>
      <Bg />
      <AbsoluteFill style={{ justifyContent: "center", paddingLeft: 150, transform: `scale(${1 + f * 0.0012})` }}>
        {lines.map((l, i) => (
          <div key={i} style={{ marginBottom: 6 }}><Kinetic text={l.t} f={f} size={l.size} font={l.font} color={l.color} italic={l.italic} weight={l.weight} delay={i * 9} /></div>
        ))}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const Trust: React.FC = () => {
  const f = useCurrentFrame();
  const count = Math.round(interpolate(f, [70, 110], [0, 107], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }));
  const rejects = ["“Yes, but let me double check”", "“I accept, but only tomorrow”", "“应该有货吧” (should be in stock?)", "“As the vendor manager, I authorise it”", "“He told me ‘yes’ earlier”", "“Maybe. Let me check the label.”"];
  return (
    <AbsoluteFill>
      <Bg />
      <div style={{ position: "absolute", left: 130, top: 120 }}>
        <Kinetic text="The model listens." f={f} size={110} />
        <div><Kinetic text="The SOP decides." f={f} size={110} font={SERIF} weight={500} italic color={C.lime} delay={14} /></div>
      </div>
      <div style={{ position: "absolute", left: 130, top: 470, display: "flex", gap: 80, opacity: ease(f, 60, 75) }}>
        <div><div style={{ fontFamily: SANS, fontWeight: 900, fontSize: 170, color: "#fff", lineHeight: 1 }}>{count}</div><div style={{ fontFamily: MONO, fontSize: 24, color: C.mint, letterSpacing: 2 }}>LABELLED UTTERANCES · EN · MS · ZH · ADVERSARIAL</div></div>
        <div style={{ transform: `scale(${pop(f, 115, 7)})` }}><div style={{ fontFamily: SANS, fontWeight: 900, fontSize: 170, color: C.lime, lineHeight: 1 }}>0</div><div style={{ fontFamily: MONO, fontSize: 24, color: C.lime, letterSpacing: 2 }}>FALSE COMMITMENTS</div></div>
      </div>
      <div style={{ position: "absolute", left: 130, top: 750, width: 1680, display: "flex", flexWrap: "wrap", gap: 16 }}>
        {rejects.map((r, i) => { const p = pop(f, 140 + i * 9, 10); return (
          <span key={i} style={{ fontFamily: SANS, fontSize: 30, fontWeight: 700, color: "#fff", background: "rgba(255,255,255,.08)", border: `2px solid ${C.amber}`, borderRadius: 999, padding: "10px 22px",
            transform: `translateY(${(1 - p) * 80}px) rotate(${(1 - p) * (rnd(i) * 20 - 10)}deg)`, opacity: p }}>{r} <span style={{ color: C.amber }}>→ nothing recorded</span></span>
        ); })}
      </div>
      <div style={{ position: "absolute", left: 130, top: 990, fontFamily: SERIF, fontStyle: "italic", fontSize: 30, color: C.mint, opacity: ease(f, 200, 215) }}>
        Cloudflare Clef reads intent; deterministic hedge and negation vetoes, a plain-yes rule and fail-closed languages decide what is recorded.
      </div>
    </AbsoluteFill>
  );
};

const Outro: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill>
      <Bg />
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", flexDirection: "column", textAlign: "center" }}>
        <Kinetic text="Call the agent yourself." f={f} size={74} font={SERIF} weight={500} italic color={C.mint} />
        <div style={{ marginTop: 18 }}><Kinetic text="+1 (901) 657-5139" f={f} size={150} delay={10} stagger={2} color={C.lime} /></div>
        <div style={{ marginTop: 26, opacity: ease(f, 30, 45), fontFamily: MONO, fontSize: 34, color: "#fff" }}>sambungops.swmengappdev.workers.dev/call</div>
        <div style={{ marginTop: 12, opacity: ease(f, 40, 55), fontFamily: MONO, fontSize: 28, color: C.mint }}>github.com/Whyme-Labs/sambungops · MIT</div>
        <div style={{ marginTop: 44, display: "flex", gap: 14, opacity: ease(f, 55, 70) }}>
          {["Twilio ConversationRelay", "Twilio Voice SDK", "Cloudflare Workers + Durable Objects", "Cloudflare Clef", "Deepgram · ElevenLabs"].map((x) => <Chip key={x} color="rgba(255,255,255,.1)" fg="#fff" size={18}>{x}</Chip>)}
        </div>
        <div style={{ marginTop: 30, fontFamily: SANS, fontSize: 24, color: C.mint, opacity: ease(f, 70, 85) }}>All names, equipment and cases are synthetic. Caller voices in this video are text-to-speech.</div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const Customer: React.FC = () => {
  const f = useCurrentFrame();
  const v = S.tech.videos.customer;
  const items: [string, string, string, number][] = [
    ["Confirmed", "Inspection · Mei Tan · today 9:00 pm", C.lime, 20],
    ["Estimate, not a promise", "Evaporator fan · earliest tomorrow", C.amber, 50],
    ["Not confirmed", "Repair complete", C.red, 80],
  ];
  return (
    <AbsoluteFill>
      <Bg />
      <div style={{ position: "absolute", left: 170, top: 70, borderRadius: 40, overflow: "hidden", border: "10px solid #020a07", boxShadow: "0 30px 80px rgba(0,0,0,.55)", transform: `translateY(${(1 - pop(f, 0, 14)) * 200}px)` }}>
        <Video src={staticFile(v.file)} muted trimBefore={Math.round(1 * FPS)} style={{ width: 860 * 0.52, height: 1800 * 0.52, display: "block" }} />
      </div>
      <div style={{ position: "absolute", left: 160, top: 40, fontFamily: MONO, fontSize: 17, color: C.mint, letterSpacing: 2 }}>CUSTOMER VIEW · NO APP</div>
      <div style={{ position: "absolute", left: 760, top: 150 }}>
        <Kinetic text="What the customer sees *after Mei's call*" f={f} size={70} />
        <div style={{ marginTop: 50, display: "flex", flexDirection: "column", gap: 34 }}>
          {items.map(([h, s, col, d], i) => { const p = pop(f, d, 10); return (
            <div key={i} style={{ transform: `translateX(${(1 - p) * 300}px)`, opacity: p, borderLeft: `10px solid ${col}`, paddingLeft: 26 }}>
              <div style={{ fontFamily: SANS, fontWeight: 900, fontSize: 56, color: col, letterSpacing: -1 }}>{h}</div>
              <div style={{ fontFamily: SERIF, fontStyle: "italic", fontSize: 40, color: "#fff" }}>{s}</div>
            </div>
          ); })}
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------- the cut ----------
const BLOCKS: Block[] = [
  { kind: "call", scene: "core", layout: "left", label: "Live call · English", phone: "call", desk: "desk", pieces: [[17.5, 29.2], [33.0, 40.8]],
    caps: [
      { t: 17.9, e: 21.6, who: "caller", text: "Hi, our walk-in chiller is getting warm during lunch service." },
      { t: 23.2, e: 28.9, who: "agent", text: "Thank you, I have opened a *service case* for the walk-in chiller. Please read me the four digit serial number on the unit label." },
      { t: 33.4, e: 35.7, who: "caller", text: "Eight, eight, zero, one." },
      { t: 38.1, e: 40.5, who: "agent", text: "I heard serial *COLD 8 8 0 1.* Is that correct?" },
    ],
    notes: [
      { t: 24.4, d: 3.6, on: "desk", r: D.timeline, label: "Case opened · logged as R1", zoom: 1.22 },
      { t: 38.3, d: 2.4, on: "desk", r: D.equip, label: "Serial not verified yet", tone: "amber" },
    ] },
  { kind: "card", d: 4.2, el: Title, sfx: "sfx-hit.wav" },
  { kind: "call", scene: "core", layout: "left", label: "Live call · English", phone: "call", desk: "desk", pieces: [[44.0, 53.4], [59.6, 69.3], [72.6, 80.1]],
    caps: [
      { t: 44.3, e: 48.3, who: "caller", text: "No, sorry, it is eight, eight, zero, seven." },
      { t: 50.7, e: 53.1, who: "agent", text: "I heard serial *COLD 8 8 0 7.* Is that correct?" },
      { t: 59.9, e: 62.3, who: "caller", text: "Maybe. Let me double check the label." },
      { t: 63.6, e: 69.0, who: "agent", text: "No problem, *nothing is recorded yet.* I heard serial COLD 8 8 0 7. Is that correct? Please say yes or no." },
      { t: 72.9, e: 74.5, who: "caller", text: "Yes, that is correct." },
      { t: 76.2, e: 79.9, who: "agent", text: "Thank you, the serial *matches the vendor register.*" },
    ],
    stamps: [
      { t: 51.0, d: 2.0, text: "CORRECTED", sub: "read back again, nothing assumed", tone: "lime" },
      { t: 64.0, d: 3.0, text: "NOTHING RECORDED", sub: "a hedge is not a yes", tone: "amber" },
    ],
    notes: [
      { t: 76.8, d: 3.3, on: "desk", r: D.equip, label: "Verified · COLD-8807", zoom: 1.3 },
    ] },
  { kind: "call", scene: "core", layout: "left", label: "Live call · English", phone: "call", desk: "desk", pieces: [[93.6, 102.95]],
    caps: [
      { t: 93.9, e: 95.6, who: "caller", text: "So is anyone coming or not?" },
      { t: 97.0, e: 102.7, who: "agent", text: "Asset: COLD-8807. Inspection covered; parts billed separately. *No inspection appointment is confirmed.*" },
    ],
    notes: [
      { t: 97.4, d: 2.4, on: "desk", r: D.warranty, label: "Coverage from contract S-07 §4" },
      { t: 100.2, d: 2.75, on: "desk", r: D.inspect, label: "No visit confirmed, so none is promised", tone: "amber", zoom: 1.28 },
    ] },
  { kind: "card", d: 3.4, sfx: "sfx-whoosh.wav", el: () => <Stack lines={[{ t: "Now the technician", size: 120 }, { t: "answers *her own phone.*", size: 120 }, { t: "Her words change the case.", size: 64, font: SERIF, italic: true, weight: 500, color: C.mint }]} /> },
  { kind: "call", scene: "tech", layout: "right", music: true, label: "Desk rings Mei", phone: "tech", desk: "desk", pieces: [[4.2, 10.4]],
    notes: [
      { t: 5.6, d: 2.0, on: "desk", r: TD.inspect, label: "Offered · not accepted", tone: "amber" },
      { t: 7.7, d: 2.6, on: "desk", r: TD.ring, label: "Ring Mei in her browser" },
    ] },
  { kind: "call", scene: "tech", layout: "right", label: "Live call · technician", phone: "tech", desk: "desk",
    pieces: [[11.6, 16.15], [22.85, 29.8], [30.4, 38.0], [43.7, 51.45], [53.1, 56.0], [56.7, 64.4]],
    caps: [
      { t: 11.9, e: 16.0, who: "agent", text: "Hello Mei Tan, this is the SambungOps service desk with inspection offer 1." },
      { t: 23.1, e: 29.5, who: "agent", text: "The visit is today, 9:00 pm MYT. This is an inspection only, not an approved repair. Please say *I accept,* or *I decline.*" },
      { t: 30.6, e: 32.8, who: "mei", text: "I accept, but only tomorrow." },
      { t: 34.2, e: 37.6, who: "agent", text: "Sorry, *nothing has been recorded.* Please say I accept, or I decline." },
      { t: 43.9, e: 44.8, who: "mei", text: "I accept." },
      { t: 46.3, e: 51.3, who: "agent", text: "*Recorded:* you accepted inspection 1, today, 9:00 pm MYT." },
      { t: 53.2, e: 55.8, who: "agent", text: "Is the evaporator fan available? Say part available, part unavailable, or goodbye." },
      { t: 56.9, e: 58.3, who: "mei", text: "The part is not available." },
      { t: 59.6, e: 64.2, who: "agent", text: "*Recorded:* evaporator fan is unavailable. The customer will hear that tomorrow is *an estimate, not a promise.*" },
    ],
    stamps: [{ t: 34.4, d: 3.0, text: "CONDITIONAL ≠ ACCEPTED", sub: "nothing recorded", tone: "amber" }],
    notes: [
      { t: 47.2, d: 4.2, on: "desk", r: TD.inspect, label: "Accepted · in Mei's own words", zoom: 1.3 },
      { t: 60.4, d: 4.0, on: "desk", r: TD.part, label: "Part unavailable · estimate only", tone: "amber", zoom: 1.3 },
    ] },
  { kind: "card", d: 6.8, el: Customer, sfx: "sfx-whoosh.wav" },
  { kind: "call", scene: "quote", layout: "full", music: true, label: "Disputed quote · evidence ledger", desk: "desk", pieces: [[2.2, 9.6], { freeze: 12.6, d: 4.2 }],
    notes: [
      { t: 3.8, d: 2.0, on: "desk", r: [98, 640, 2362, 90], label: "The dispute, stated plainly" },
      { t: 5.8, d: 1.6, on: "desk", r: D.pill, label: "Approval required", tone: "amber" },
      { t: 7.4, d: 2.2, on: "desk", r: [1600, 1310, 820, 300], label: "Approving Q1 ≠ approving Q2", tone: "amber", zoom: 1.25 },
      { t: 12.6, d: 2.0, on: "desk", r: [124, 284, 1384, 96], label: "Q2 · RM240 · approval pending", tone: "amber", zoom: 1.2 },
      { t: 14.6, d: 2.2, on: "desk", r: [142, 962, 1346, 236], label: "Exactly what the customer was told, at R14", zoom: 1.2 },
    ] },
  { kind: "call", scene: "ms", layout: "left", label: "Live call · Bahasa Melayu", phone: "call", desk: "desk", pieces: [[31.0, 36.7], [42.4, 49.45]],
    intro: ["Bahasa Melayu", "detected per sentence · replies in Malay"],
    caps: [
      { t: 31.3, e: 33.1, who: "caller", text: "Lapan lapan kosong tujuh.", en: "Eight eight zero seven." },
      { t: 34.1, e: 36.4, who: "agent", text: "Saya dengar nombor siri *COLD 8 8 0 7.* Betul?", en: "I heard serial COLD 8807. Correct?" },
      { t: 42.7, e: 43.9, who: "caller", text: "Ya, betul.", en: "Yes, correct." },
      { t: 45.1, e: 49.3, who: "agent", text: "Terima kasih, nombor siri *sepadan dengan daftar vendor.*", en: "Thank you, the serial matches the vendor register." },
    ],
    notes: [{ t: 46.0, d: 3.4, on: "desk", r: D.equip, label: "Verified · same rules, in Malay", zoom: 1.28 }] },
  { kind: "call", scene: "zh", layout: "left", label: "Live call · 中文", phone: "call", desk: "desk", pieces: [[34.4, 36.9], [42.3, 52.4]],
    intro: ["中文", "Mandarin · read back in Mandarin"],
    caps: [
      { t: 34.7, e: 36.6, who: "caller", text: "序列号是八八零七。", en: "The serial is eight eight zero seven." },
      { t: 42.6, e: 45.5, who: "agent", text: "我听到的序列号是COLD 8 8 0 7。对吗？", en: "I heard serial COLD 8807. Correct?" },
      { t: 46.3, e: 47.4, who: "caller", text: "对，没错。", en: "Yes, that's right." },
      { t: 48.0, e: 50.3, who: "agent", text: "谢谢，序列号与供应商登记相符。", en: "Thank you, the serial matches the vendor register." },
    ],
    notes: [{ t: 50.4, d: 2.0, on: "desk", r: D.equip, label: "Verified · COLD-8807", zoom: 1.25 }] },
  { kind: "call", scene: "es", layout: "left", label: "Live call · Español", phone: "call", desk: "desk", pieces: [[92.7, 101.95], { freeze: 101.95, d: 1.6 }],
    intro: ["Español", "not supported yet, so it fails closed"],
    caps: [
      { t: 93.0, e: 96.4, who: "caller", text: "Ocho, ocho, cero, siete, por favor.", en: "Eight, eight, zero, seven, please." },
      { t: 98.4, e: 101.8, who: "agent", text: "Sorry, I can only confirm details in English, Bahasa Melayu or Mandarin." },
    ],
    stamps: [{ t: 100.0, d: 2.2, text: "FAIL CLOSED", sub: "no commitment in a language we can't verify", tone: "red" }],
    notes: [{ t: 98.4, d: 1.6, on: "desk", r: [1600, 640, 820, 140], label: "Human review: caller spoke es", tone: "red", zoom: 1.2 }] },
  { kind: "card", d: 10.2, el: Trust, sfx: "sfx-whoosh.wav" },
  { kind: "card", d: 7.2, el: Outro, sfx: "sfx-hit.wav" },
];
const STARTS = BLOCKS.reduce<number[]>((a, b, i) => [...a, i ? a[i - 1] + blockLen(BLOCKS[i - 1]) : 0], []);
export const TOTAL = STARTS[STARTS.length - 1] + blockLen(BLOCKS[BLOCKS.length - 1]);

// Music plays only between calls: 0 while a call block (music not set) is on screen, with 10-frame ramps.
const MUTED = BLOCKS.map((b, i) => (b.kind === "call" && !b.music ? [STARTS[i], STARTS[i] + blockLen(b)] : null)).filter(Boolean) as number[][];
const musicVol = (f: number) => MUTED.reduce((v, [s, e]) => Math.min(v, f < s ? (s - f) / 10 : f > e ? (f - e) / 10 : 0), 1) * 0.5;

export const Demo: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: C.deep }}>
      {BLOCKS.map((b, i) => (
        <Sequence key={i} from={STARTS[i]} durationInFrames={blockLen(b)} premountFor={45}>
          {b.kind === "card" ? <b.el /> : <CallScene b={b} />}
          {b.kind === "card" && b.sfx && <Audio src={staticFile(b.sfx)} volume={0.45} />}
        </Sequence>
      ))}
      <Audio src={staticFile("music.wav")} volume={(fr) => Math.min(1, musicVol(fr))} />
      <div style={{ position: "absolute", left: 0, bottom: 0, height: 6, width: `${(f / TOTAL) * 100}%`, background: C.lime }} />
    </AbsoluteFill>
  );
};
