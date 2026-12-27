import { Composition, Still } from "remotion";
import { Demo, FPS, TOTAL } from "./Demo";
import { Thumb } from "./Thumb";

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="Demo" component={Demo} durationInFrames={TOTAL} fps={FPS} width={1920} height={1080} />
    <Still id="Thumb" component={Thumb} width={1920} height={1080} />
  </>
);
