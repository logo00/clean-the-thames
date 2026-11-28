// A compressed Thames tide. Real tides take about 12½ hours; here a full cycle takes PERIOD seconds.
// Every session starts with the tide going out.
export const TIDE = {
  high: 0.6,     // high water: just above the strandline
  low: -1.9,     // low water: exposes the muddy lower foreshore
  period: 24 * 60,
};
const MID = (TIDE.high + TIDE.low) / 2;
const AMP = (TIDE.high - TIDE.low) / 2;
// start at +0.3 m and falling
const PHASE0 = Math.acos((0.3 - MID) / AMP);

export function createTide() {
  let t = 0;
  const angle = () => (2 * Math.PI * t) / TIDE.period + PHASE0;
  return {
    update(dt) { t += dt; },
    get level() { return MID + AMP * Math.cos(angle()); },
    get falling() { return Math.sin(angle()) > 0; },
    /** Seconds until the next low (if falling) or high (if rising) water. */
    get untilTurn() {
      const a = ((angle() % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      const target = a < Math.PI ? Math.PI : 2 * Math.PI;
      return ((target - a) / (2 * Math.PI)) * TIDE.period;
    },
    /** 0 at low water, 1 at high water. */
    get fraction() { return (this.level - TIDE.low) / (TIDE.high - TIDE.low); },
  };
}
