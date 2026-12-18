import { describe, expect, it } from "vitest";
import {
  evaluatePixelLightingAndSharpness,
  validateSelfieFrame,
} from "./selfieQuality";

function makeCheckerboardRgba(w: number, h: number, baseLuma: number, contrast: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const val = Math.max(
        0,
        Math.min(255, baseLuma + ((x + y) % 2 === 0 ? contrast : -contrast))
      );
      buf[idx] = val;
      buf[idx + 1] = val;
      buf[idx + 2] = val;
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

describe("selfieQuality validation", () => {
  it("reports balanced lighting and crisp sharpness on structured well-lit ROI", () => {
    const rgba = makeCheckerboardRgba(32, 32, 138, 12);
    const metrics = evaluatePixelLightingAndSharpness(rgba, 32, 32);
    expect(metrics.brightness).toBeGreaterThan(120);
    expect(metrics.overexposedRatio).toBe(0);
    expect(metrics.underexposedRatio).toBe(0);
    expect(metrics.sideBalanceDelta).toBeLessThan(5);
    expect(metrics.sharpnessVariance).toBeGreaterThan(100);
  });

  it("flags dim flat ROI with low brightness and zero sharpness", () => {
    const rgba = makeCheckerboardRgba(24, 24, 24, 0);
    const metrics = evaluatePixelLightingAndSharpness(rgba, 24, 24);
    expect(metrics.brightness).toBeLessThan(35);
    expect(metrics.underexposedRatio).toBe(1);
    expect(metrics.sharpnessVariance).toBe(0);
  });

  it("rejects zero or multiple faces before pixel checks", () => {
    const dummyCanvas = document.createElement("canvas");
    const noFace = validateSelfieFrame(dummyCanvas, 0, null, null);
    expect(noFace.ready).toBe(false);
    expect(noFace.checks.singleFace).toBe(false);
    expect(noFace.issues[0]).toMatch(/no face detected/i);

    const multiFace = validateSelfieFrame(
      dummyCanvas,
      2,
      { x: 0.3, y: 0.25, width: 0.35, height: 0.45 },
      { yaw: 0, pitch: 0, roll: 0 }
    );
    expect(multiFace.ready).toBe(false);
    expect(multiFace.issues[0]).toMatch(/multiple faces/i);
  });

  it("rejects off-center or tilted head poses", () => {
    const dummyCanvas = document.createElement("canvas");
    const offPose = validateSelfieFrame(
      dummyCanvas,
      1,
      { x: 0.05, y: 0.25, width: 0.35, height: 0.45 },
      { yaw: 0.28, pitch: 0.02, roll: 0.01 }
    );
    expect(offPose.ready).toBe(false);
    expect(offPose.checks.centered).toBe(false);
    expect(offPose.checks.frontalPose).toBe(false);
  });
});
