import type { AvatarGender } from "../components/Avatar3D";
import type { UserAppearanceProfile } from "./faceScanner";

export interface SavedScannedAvatarProfile {
  gender: AvatarGender;
  appearance: UserAppearanceProfile;
  showBeard?: boolean;
  showGlasses?: boolean;
  source: "live" | "upload";
  scannedAt: string;
}

const STORAGE_PREFIX = "elyra:scanned-avatar:v1:";

export function resolveAvatarUserKey(
  user?: { id?: string | null; email?: string | null } | null
): string {
  const id = user?.id?.trim();
  if (id) return id;
  const email = user?.email?.trim().toLowerCase();
  if (email) return email;
  return "guest";
}

function getStorageKey(userKey?: string | null): string {
  return `${STORAGE_PREFIX}${userKey?.trim() || "guest"}`;
}

export function loadScannedAvatarProfile(
  userKey?: string | null
): SavedScannedAvatarProfile | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    const raw = window.localStorage.getItem(getStorageKey(userKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedScannedAvatarProfile;
    if (!parsed || !parsed.appearance || (parsed.gender !== "male" && parsed.gender !== "female")) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveScannedAvatarProfile(
  userKey: string | null | undefined,
  profile: SavedScannedAvatarProfile
): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    // Strip transient high-res image / 478-point landmark arrays so localStorage stays compact
    const { realFaceImageUrl: _img, realFaceLandmarks: _lms, ...compactAppearance } =
      profile.appearance;
    const compact: SavedScannedAvatarProfile = {
      ...profile,
      appearance: compactAppearance,
    };
    window.localStorage.setItem(getStorageKey(userKey), JSON.stringify(compact));
  } catch {
    // Ignore storage quota or restricted context errors
  }
}

export function clearScannedAvatarProfile(userKey?: string | null): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.removeItem(getStorageKey(userKey));
  } catch {
    // Ignore
  }
}
