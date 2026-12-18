import type { ExportAvatarResult } from "@avaturn/sdk";

const STORAGE_KEY = "elyra_avaturn_export_v1";

export function saveExportedAvaturnAvatar(result: ExportAvatarResult): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(result));
  } catch {
    // Ignore storage quota errors (e.g. very large dataURL)
  }
}

export function loadExportedAvaturnAvatar(): ExportAvatarResult | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ExportAvatarResult;
    return parsed?.url ? parsed : null;
  } catch {
    return null;
  }
}

export function clearExportedAvaturnAvatar(): void {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
