import { beforeEach, describe, expect, it } from "vitest";
import {
  clearScannedAvatarProfile,
  loadScannedAvatarProfile,
  resolveAvatarUserKey,
  saveScannedAvatarProfile,
} from "./scannedAvatarStorage";
import type { UserAppearanceProfile } from "./faceScanner";

const SAMPLE_APPEARANCE: UserAppearanceProfile = {
  skinRgb: [168, 122, 92],
  skinHex: "#a87a5c",
  hairRgb: [24, 20, 18],
  hairHex: "#181412",
  eyeRgb: [46, 30, 22],
  eyeHex: "#2e1e16",
  lipRgb: [148, 86, 78],
  lipHex: "#94564e",
  faceWidthScale: 1,
  jawWidthScale: 1,
  noseWidthScale: 1,
  mouthWidthScale: 1,
  faceShape: "oval",
  hairStyle: "short-textured",
  hasBeard: false,
  hasMustache: false,
  beardDensity: "none",
  realFaceImageUrl: "data:image/jpeg;base64,HUGE",
};

describe("scannedAvatarStorage", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("isolates scanned avatar unlock state per authenticated user", () => {
    const key1 = resolveAvatarUserKey({ id: "user-1", email: "one@elyra.ai" });
    const key2 = resolveAvatarUserKey({ id: "user-2", email: "two@elyra.ai" });

    expect(loadScannedAvatarProfile(key1)).toBeNull();
    expect(loadScannedAvatarProfile(key2)).toBeNull();

    saveScannedAvatarProfile(key1, {
      gender: "male",
      appearance: SAMPLE_APPEARANCE,
      source: "live",
      scannedAt: "2026-12-27T17:45:00.000Z",
    });

    const loaded = loadScannedAvatarProfile(key1);
    expect(loaded).not.toBeNull();
    expect(loaded?.gender).toBe("male");
    expect(loaded?.appearance.skinHex).toBe("#a87a5c");
    expect(loaded?.appearance.realFaceImageUrl).toBeUndefined();

    // First-time user-2 remains locked until their own face scan completes
    expect(loadScannedAvatarProfile(key2)).toBeNull();

    clearScannedAvatarProfile(key1);
    expect(loadScannedAvatarProfile(key1)).toBeNull();
  });
});
