import { AbsoluteFill, Img, staticFile } from "remotion";
import { loadFont } from "@remotion/fonts";

// YouTube thumbnail. Screens are real frames from the negotiation take (prep: see video/README.md).
loadFont({ family: "Hanken Grotesk", url: staticFile("fonts/hanken-grotesk-latin-wght-normal.woff2"), weight: "100 900" });
loadFont({ family: "Newsreader", url: staticFile("fonts/newsreader-latin-wght-italic.woff2"), weight: "200 800", style: "italic" });
loadFont({ family: "IBM Plex Mono", url: staticFile("fonts/ibm-plex-mono-latin-500-normal.woff2"), weight: "500" });
const C = { bg: "#0b231b", deep: "#061510", lime: "#d5f178", amber: "#f3b44c", mint: "#a9dcc0", ink: "#193128" };
const SANS = "Hanken Grotesk", MONO = "IBM Plex Mono";

export const Thumb: React.FC = () => (
  <AbsoluteFill style={{ background: `radial-gradient(circle at 75% 30%, #18503b 0%, ${C.bg} 45%, ${C.deep} 100%)`, overflow: "hidden" }}>
    {/* the desk's case timeline, tilted, behind */}
    <div style={{ position: "absolute", left: 1180, top: 120, width: 900, height: 860, borderRadius: 22, overflow: "hidden", transform: "rotate(-4deg)", boxShadow: "0 40px 120px rgba(0,0,0,.6)", opacity: 0.92 }}>
      <Img src={staticFile("capture/thumb-desk.png")} style={{ width: 2560 * 0.62, marginLeft: -1560 * 0.62, marginTop: -400 * 0.62 }} />
    </div>
    {/* Mei's phone in front */}
    <div style={{ position: "absolute", left: 1360, top: 300, width: 500, height: 880, borderRadius: 54, border: "10px solid #0d0f0e", overflow: "hidden", transform: "rotate(5deg)", boxShadow: "0 50px 140px rgba(0,0,0,.7)" }}>
      <Img src={staticFile("capture/thumb-mei.png")} style={{ width: 480 }} />
    </div>
    <div style={{ position: "absolute", left: 96, top: 110, width: 1180 }}>
      <span style={{ fontFamily: MONO, fontSize: 34, letterSpacing: 4, background: C.amber, color: C.ink, padding: "8px 20px", borderRadius: 8 }}>TECHNICIAN ON A LIVE CALL</span>
      <div style={{ fontFamily: SANS, fontWeight: 900, fontSize: 176, color: "#fff", lineHeight: 0.95, letterSpacing: -6, marginTop: 40 }}>Not tonight.<br />Tomorrow.</div>
      <div style={{ display: "inline-block", marginTop: 64, whiteSpace: "nowrap", transform: "rotate(-3deg)", border: `10px solid ${C.lime}`, borderRadius: 22, padding: "14px 40px 22px", background: "rgba(11,35,27,.85)", boxShadow: "0 30px 80px rgba(0,0,0,.5)" }}>
        <div style={{ fontFamily: SANS, fontWeight: 900, fontSize: 116, color: C.lime, letterSpacing: -3, lineHeight: 1 }}>AGREED BY POLICY</div>
        <div style={{ fontFamily: "Newsreader", fontStyle: "italic", fontSize: 46, color: "#fff", marginTop: 6 }}>the AI agent negotiates, inside the rules</div>
      </div>
    </div>
    <div style={{ position: "absolute", right: 70, top: 40, fontFamily: SANS, fontWeight: 850, fontSize: 50, color: "#fff", letterSpacing: -1, textShadow: "0 4px 20px rgba(0,0,0,.6)" }}>
      Sambung<span style={{ color: C.lime }}>Ops</span>
    </div>
  </AbsoluteFill>
);
