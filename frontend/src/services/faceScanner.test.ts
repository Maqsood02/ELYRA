import { describe, expect, it } from "vitest";
import {
  averageAppearanceProfiles,
  classifyFacialHairFromLumas,
  extractUserAppearance,
  rgbToHex,
  type UserAppearanceProfile,
} from "./faceScanner";

describe("faceScanner biometric appearance utilities", () => {
  it("formats and clamps RGB tuples cleanly to hex colors", () => {
    expect(rgbToHex([120, 84, 62])).toBe("#78543e");
    expect(rgbToHex([-5, 255.4, 300])).toBe("#00ffff");
    expect(rgbToHex([0, 15, 255])).toBe("#000fff");
  });

  it("averages multiple frontal captures accurately and takes majority beard vote", () => {
    const samples: UserAppearanceProfile[] = [
      {
        skinRgb: [110, 78, 56],
        skinHex: "#6e4e38",
        hairRgb: [28, 24, 22],
        hairHex: "#1c1816",
        eyeRgb: [52, 38, 30],
        eyeHex: "#34261e",
        lipRgb: [96, 56, 48],
        lipHex: "#603830",
        faceWidthScale: 1.08,
        jawWidthScale: 1.04,
        noseWidthScale: 1.02,
        mouthWidthScale: 1.0,
        faceShape: "round",
        hairStyle: "short-textured",
        beardDensity: "trimmed",
        hasMustache: true,
        hasBeard: true,
      },
      {
        skinRgb: [120, 86, 64],
        skinHex: "#785640",
        hairRgb: [32, 28, 26],
        hairHex: "#201c1a",
        eyeRgb: [60, 44, 34],
        eyeHex: "#3c2c22",
        lipRgb: [104, 62, 54],
        lipHex: "#683e36",
        faceWidthScale: 1.12,
        jawWidthScale: 1.06,
        noseWidthScale: 1.06,
        mouthWidthScale: 1.04,
        faceShape: "round",
        hairStyle: "short-textured",
        beardDensity: "trimmed",
        hasMustache: true,
        hasBeard: true,
      },
      {
        skinRgb: [115, 82, 60],
        skinHex: "#73523c",
        hairRgb: [30, 26, 24],
        hairHex: "#1e1a18",
        eyeRgb: [56, 41, 32],
        eyeHex: "#382920",
        lipRgb: [100, 59, 51],
        lipHex: "#643b33",
        faceWidthScale: 1.1,
        jawWidthScale: 1.05,
        noseWidthScale: 1.04,
        mouthWidthScale: 1.02,
        faceShape: "oval",
        hairStyle: "side-part",
        beardDensity: "none",
        hasMustache: false,
        hasBeard: false,
      },
    ];

    const avg = averageAppearanceProfiles(samples);
    expect(avg).toBeDefined();
    expect(avg?.skinRgb).toEqual([115, 82, 60]);
    expect(avg?.skinHex).toBe("#73523c");
    expect(avg?.hairRgb).toEqual([30, 26, 24]);
    expect(avg?.eyeRgb).toEqual([56, 41, 32]);
    expect(avg?.lipRgb).toEqual([100, 59, 51]);
    expect(avg?.faceWidthScale).toBe(1.1);
    expect(avg?.jawWidthScale).toBe(1.05);
    expect(avg?.noseWidthScale).toBe(1.04);
    expect(avg?.mouthWidthScale).toBe(1.02);
    expect(avg?.faceShape).toBe("round");
    expect(avg?.hairStyle).toBe("short-textured");
    expect(avg?.beardDensity).toBe("trimmed");
    expect(avg?.hasMustache).toBe(true);
    expect(avg?.hasBeard).toBe(true);
    expect(averageAppearanceProfiles([])).toBeUndefined();
  });

  it("returns null safely when video metadata is not ready", () => {
    const stubVideo = { readyState: 0, videoWidth: 0, videoHeight: 0 } as HTMLVideoElement;
    expect(
      extractUserAppearance(stubVideo, undefined, { x: 0.2, y: 0.2, width: 0.5, height: 0.5 })
    ).toBeNull();
  });

  it("keeps clean-shaven subjects beardless on split 2-frame shadow ties", () => {
    const cleanSample: UserAppearanceProfile = {
      skinRgb: [150, 112, 86],
      skinHex: "#967056",
      hairRgb: [28, 24, 22],
      hairHex: "#1c1816",
      eyeRgb: [46, 30, 22],
      eyeHex: "#2e1e16",
      lipRgb: [130, 82, 74],
      lipHex: "#82524a",
      faceWidthScale: 1.0,
      jawWidthScale: 1.0,
      noseWidthScale: 1.0,
      mouthWidthScale: 1.0,
      beardDensity: "none",
      hasMustache: false,
      hasBeard: false,
    };
    const shadowedSample: UserAppearanceProfile = {
      ...cleanSample,
      beardDensity: "trimmed",
      hasMustache: true,
      hasBeard: true,
    };
    const avg = averageAppearanceProfiles([shadowedSample, cleanSample]);
    expect(avg?.hasBeard).toBe(false);
    expect(avg?.hasMustache).toBe(false);
    expect(avg?.beardDensity).toBe("none");
  });

  it("distinguishes clean-shaven jaw shadow from backlit bearded+mustached faces", () => {
    const cleanFace = classifyFacialHairFromLumas({
      rawSkinLuma: 118,
      rawHairLuma: 24,
      mustacheLuma: 98,
      chinLuma: 86,
      jawSideLuma: 92,
    });
    expect(cleanFace).toEqual({
      hasMustache: false,
      hasBeard: false,
      beardDensity: "none",
    });

    const backlitBeardedFace = classifyFacialHairFromLumas({
      rawSkinLuma: 76,
      rawHairLuma: 20,
      mustacheLuma: 42,
      chinLuma: 44,
      jawSideLuma: 52,
    });
    expect(backlitBeardedFace.hasMustache).toBe(true);
    expect(backlitBeardedFace.hasBeard).toBe(true);
    expect(backlitBeardedFace.beardDensity).toBe("trimmed");

    const chinstrapBeardNoMustache = classifyFacialHairFromLumas({
      rawSkinLuma: 78,
      rawHairLuma: 22,
      mustacheLuma: 64,
      chinLuma: 34,
      jawSideLuma: 36,
    });
    expect(chinstrapBeardNoMustache).toEqual({
      hasMustache: false,
      hasBeard: true,
      beardDensity: "trimmed",
    });

    const turnedChinstrapWithSparseCheeks = classifyFacialHairFromLumas({
      rawSkinLuma: 86,
      rawHairLuma: 22,
      mustacheLuma: 68,
      chinLuma: 58,
      jawSideLuma: 64,
      chinHairFrac: 0.42,
      jawHairFrac: 0.48,
    });
    expect(turnedChinstrapWithSparseCheeks.hasBeard).toBe(true);
    expect(turnedChinstrapWithSparseCheeks.beardDensity).toBe("trimmed");
  });
});
