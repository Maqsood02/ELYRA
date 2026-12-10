import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, Camera, Lock, Palette, Save, Shield, Trash2, User } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { api, ApiError } from "../services/apiClient";
import { ConfirmModal, GlassCapsuleButton, GlassCard } from "../components/LiquidGlass";

export const SettingsPage: React.FC = () => {
  const { user, refreshProfile, logout } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [mirrorVideo, setMirrorVideo] = useState(true);
  const [inferenceIntervalMs, setInferenceIntervalMs] = useState(450);
  const [webcamConsentGranted, setWebcamConsentGranted] = useState(false);
  const [autoSaveSessions, setAutoSaveSessions] = useState(true);
  const [sessionCompleteAlert, setSessionCompleteAlert] = useState(true);
  const [modelIntegrityAlert, setModelIntegrityAlert] = useState(true);
  const [theme, setTheme] = useState("liquid-glass-emerald");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!user) return;
    setName(user.name);
    setTheme(user.theme || "liquid-glass-emerald");
    try {
      const cam = JSON.parse(user.cameraPreferences);
      if (typeof cam.mirrorVideo === "boolean") setMirrorVideo(cam.mirrorVideo);
      if (typeof cam.inferenceIntervalMs === "number") setInferenceIntervalMs(cam.inferenceIntervalMs);
    } catch {}
    try {
      const priv = JSON.parse(user.privacyPreferences);
      if (typeof priv.webcamConsentGranted === "boolean") setWebcamConsentGranted(priv.webcamConsentGranted);
      if (typeof priv.autoSaveSessions === "boolean") setAutoSaveSessions(priv.autoSaveSessions);
    } catch {}
    try {
      const notif = JSON.parse(user.notificationPreferences);
      if (typeof notif.sessionCompleteAlert === "boolean") setSessionCompleteAlert(notif.sessionCompleteAlert);
      if (typeof notif.modelIntegrityAlert === "boolean") setModelIntegrityAlert(notif.modelIntegrityAlert);
    } catch {}
  }, [user]);

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      await api.users.updateMe({
        name: name.trim(),
        cameraPreferences: JSON.stringify({
          preferredDeviceId: "",
          mirrorVideo,
          inferenceIntervalMs,
          confidenceThreshold: 0.45,
        }),
        privacyPreferences: JSON.stringify({
          webcamConsentGranted,
          autoSaveSessions,
          storeFrameImages: false,
        }),
        notificationPreferences: JSON.stringify({
          sessionCompleteAlert,
          modelIntegrityAlert,
        }),
        theme,
      });
      await refreshProfile();
      setStatusMessage("Profile and preferences saved to PostgreSQL.");
    } catch (err) {
      setErrorMessage(err instanceof ApiError ? err.message : "Failed to save preferences.");
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      await api.users.changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setStatusMessage("Password updated with Argon2id. Please sign in again.");
      await logout();
      navigate("/login");
    } catch (err) {
      setErrorMessage(err instanceof ApiError ? err.message : "Password change failed.");
    }
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    try {
      await api.users.deleteMe();
      await logout();
      navigate("/");
    } catch (err) {
      setErrorMessage(err instanceof ApiError ? err.message : "Account deletion failed.");
      setDeleting(false);
      setDeleteOpen(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {statusMessage && (
        <div className="rounded-2xl bg-[#173B25]/85 border border-[#829A55]/50 px-4 py-3 text-sm text-[#F5F8F2]">
          {statusMessage}
        </div>
      )}
      {errorMessage && (
        <div role="alert" className="rounded-2xl bg-red-950/60 border border-red-400/40 px-4 py-3 text-sm text-red-100">
          {errorMessage}
        </div>
      )}

      <form onSubmit={handleSavePreferences} className="space-y-6">
        <GlassCard className="space-y-4">
          <div className="flex items-center gap-2 text-base font-semibold text-[#F5F8F2]">
            <User className="h-4 w-4 text-[#829A55]" />
            <h3>User Profile</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="settings-name" className="text-xs text-[#A8B5A5]">Full Name</label>
              <input
                id="settings-name"
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="liquid-input w-full rounded-full px-4 py-2 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="settings-email" className="text-xs text-[#A8B5A5]">Email Address</label>
              <input
                id="settings-email"
                type="email"
                disabled
                value={user?.email || ""}
                className="liquid-input w-full rounded-full px-4 py-2 text-sm opacity-65"
              />
            </div>
          </div>
        </GlassCard>

        <GlassCard className="space-y-4">
          <div className="flex items-center gap-2 text-base font-semibold text-[#F5F8F2]">
            <Camera className="h-4 w-4 text-[#829A55]" />
            <h3>Camera &amp; Inference Preferences</h3>
          </div>
          <div className="flex flex-wrap gap-6 text-sm">
            <label className="inline-flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={mirrorVideo}
                onChange={(e) => setMirrorVideo(e.target.checked)}
                className="accent-[#829A55] h-4 w-4"
              />
              <span>Mirror webcam preview horizontally</span>
            </label>
            <div className="flex items-center gap-3">
              <span className="text-xs text-[#A8B5A5]">Default Inference Interval:</span>
              <input
                type="number"
                min={300}
                max={2000}
                step={50}
                value={inferenceIntervalMs}
                onChange={(e) => setInferenceIntervalMs(Number(e.target.value))}
                className="liquid-input rounded-full px-3 py-1 text-xs w-24 font-mono"
              />
              <span className="text-xs text-[#A8B5A5]">ms</span>
            </div>
          </div>
        </GlassCard>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <GlassCard className="space-y-3">
            <div className="flex items-center gap-2 text-base font-semibold text-[#F5F8F2]">
              <Shield className="h-4 w-4 text-[#829A55]" />
              <h3>Privacy Settings</h3>
            </div>
            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={webcamConsentGranted}
                onChange={(e) => setWebcamConsentGranted(e.target.checked)}
                className="accent-[#829A55] h-4 w-4"
              />
              <span>Remember explicit webcam consent</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={autoSaveSessions}
                onChange={(e) => setAutoSaveSessions(e.target.checked)}
                className="accent-[#829A55] h-4 w-4"
              />
              <span>Save session statistics to history by default</span>
            </label>
          </GlassCard>

          <GlassCard className="space-y-3">
            <div className="flex items-center gap-2 text-base font-semibold text-[#F5F8F2]">
              <Bell className="h-4 w-4 text-[#829A55]" />
              <h3>Notifications &amp; Theme</h3>
            </div>
            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={sessionCompleteAlert}
                onChange={(e) => setSessionCompleteAlert(e.target.checked)}
                className="accent-[#829A55] h-4 w-4"
              />
              <span>Session completion notifications</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={modelIntegrityAlert}
                onChange={(e) => setModelIntegrityAlert(e.target.checked)}
                className="accent-[#829A55] h-4 w-4"
              />
              <span>CNN SHA-256 integrity alerts</span>
            </label>
            <div className="flex items-center gap-2 pt-1 text-xs">
              <Palette className="h-3.5 w-3.5 text-[#829A55]" />
              <span className="text-[#A8B5A5]">Theme:</span>
              <select
                value={theme}
                onChange={(e) => setTheme(e.target.value)}
                className="liquid-input rounded-full px-3 py-1 text-xs"
              >
                <option value="liquid-glass-emerald">Liquid Glass Emerald (Default)</option>
                <option value="liquid-glass-deep-moss">Liquid Glass Deep Moss</option>
              </select>
            </div>
          </GlassCard>
        </div>

        <GlassCapsuleButton type="submit" disabled={saving} icon={<Save className="h-4 w-4" />}>
          {saving ? "Saving..." : "Save Profile & Preferences"}
        </GlassCapsuleButton>
      </form>

      {/* Password Management */}
      <GlassCard className="space-y-4">
        <div className="flex items-center gap-2 text-base font-semibold text-[#F5F8F2]">
          <Lock className="h-4 w-4 text-[#829A55]" />
          <h3>Password Management</h3>
        </div>
        <form onSubmit={handleChangePassword} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div className="space-y-1">
            <label htmlFor="cur-pass" className="text-xs text-[#A8B5A5]">Current Password</label>
            <input
              id="cur-pass"
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="liquid-input w-full rounded-full px-4 py-2 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="new-pass" className="text-xs text-[#A8B5A5]">New Strong Password</label>
            <input
              id="new-pass"
              type="password"
              required
              minLength={10}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="liquid-input w-full rounded-full px-4 py-2 text-sm"
            />
          </div>
          <GlassCapsuleButton type="submit" variant="secondary">
            Update Password
          </GlassCapsuleButton>
        </form>
      </GlassCard>

      {/* Danger Zone */}
      <GlassCard className="border-red-400/25 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-red-200">Delete Account</h3>
          <p className="text-xs text-[#A8B5A5]">
            Permanently remove your ELYRA account, all analysis sessions, and generated reports.
          </p>
        </div>
        <GlassCapsuleButton
          variant="danger"
          onClick={() => setDeleteOpen(true)}
          icon={<Trash2 className="h-3.5 w-3.5" />}
        >
          Delete Account
        </GlassCapsuleButton>
      </GlassCard>

      <ConfirmModal
        open={deleteOpen}
        title="Permanently Delete Your Account?"
        description="This action cannot be undone. Your account, sessions, expression analytics, and reports will be erased."
        confirmLabel="Yes, Delete Account"
        busy={deleting}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => void handleDeleteAccount()}
      />
    </div>
  );
};

