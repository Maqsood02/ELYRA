import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Activity,
  BarChart3,
  Brain,
  CheckCircle2,
  Cpu,
  FileText,
  History,
  LayoutDashboard,
  Lock,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  UserCheck,
  UserCog,
  Users,
  UserX,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { api, ApiError } from "../services/apiClient";
import type { AdminDashboardData, AdminUserRecord, ModelStatus } from "../types/elyra";
import { EmotionBadge, GlassCapsuleButton, GlassCard } from "../components/LiquidGlass";

type AdminTab = "overview" | "users" | "activities" | "sessions" | "system";
type UserFilter = "all" | "admins" | "users" | "suspended" | "locked";

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "Never";
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export const AdminDashboardPage: React.FC = () => {
  const { user: currentUser } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const tabParam = searchParams.get("tab");
  const resolvedTab: AdminTab =
    tabParam === "users" ||
    tabParam === "activities" ||
    tabParam === "sessions" ||
    tabParam === "system"
      ? tabParam
      : "overview";

  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [modelStatus, setModelStatus] = useState<ModelStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTabState] = useState<AdminTab>(resolvedTab);

  useEffect(() => {
    setActiveTabState(resolvedTab);
  }, [resolvedTab]);

  const setActiveTab = (next: AdminTab) => {
    setActiveTabState(next);
    if (next === "overview") {
      setSearchParams({}, { replace: true });
    } else {
      setSearchParams({ tab: next }, { replace: true });
    }
  };
  const [userSearch, setUserSearch] = useState("");
  const [userFilter, setUserFilter] = useState<UserFilter>("all");
  const [activitySearch, setActivitySearch] = useState("");
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [reloadingModel, setReloadingModel] = useState(false);
  const [uploadingModel, setUploadingModel] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const modelFileRef = useRef<HTMLInputElement | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [dash, mod] = await Promise.all([
        api.admin.dashboard(),
        api.model.status().catch(() => null),
      ]);
      setData(dash);
      setModelStatus(mod);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : "Unable to load administrator dashboard."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const filteredUsers = useMemo(() => {
    const users = data?.users ?? [];
    const q = userSearch.trim().toLowerCase();
    const now = Date.now();
    return users.filter((u) => {
      const isLocked = Boolean(u.lockedUntil && new Date(u.lockedUntil).getTime() > now);
      if (userFilter === "admins" && u.role !== "ROLE_ADMIN") return false;
      if (userFilter === "users" && u.role === "ROLE_ADMIN") return false;
      if (userFilter === "suspended" && u.isActive) return false;
      if (userFilter === "locked" && !isLocked) return false;
      if (q && !u.name.toLowerCase().includes(q) && !u.email.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [data, userSearch, userFilter]);

  const filteredActivities = useMemo(() => {
    const list = data?.activities ?? [];
    const q = activitySearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (a) =>
        (a.userEmail || "").toLowerCase().includes(q) ||
        (a.userName || "").toLowerCase().includes(q) ||
        a.eventType.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q)
    );
  }, [data, activitySearch]);

  const handleUpdateUser = async (
    target: AdminUserRecord,
    patch: { role?: "ROLE_USER" | "ROLE_ADMIN"; isActive?: boolean; unlockAccount?: boolean }
  ) => {
    setBusyUserId(target.id);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await api.admin.updateUser(target.id, patch);
      setData((prev) =>
        prev
          ? {
              ...prev,
              users: prev.users.map((u) => (u.id === target.id ? res.user : u)),
            }
          : prev
      );
      setNotice(`Updated account settings for ${target.email}.`);
      void loadDashboard();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to update user account.");
    } finally {
      setBusyUserId(null);
    }
  };

  const handleDeleteUser = async (target: AdminUserRecord) => {
    if (!window.confirm(`Remove user ${target.name} (${target.email}) permanently?`)) {
      return;
    }
    setBusyUserId(target.id);
    setNotice(null);
    setErrorMsg(null);
    try {
      await api.admin.deleteUser(target.id);
      setNotice(`Deleted user ${target.email}.`);
      await loadDashboard();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to delete user account.");
    } finally {
      setBusyUserId(null);
    }
  };

  const handleReloadModel = async () => {
    setReloadingModel(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const status = await api.model.reload();
      setModelStatus(status);
      setNotice("Custom CNN inference engine reloaded successfully.");
      void loadDashboard();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Model reload failed.");
    } finally {
      setReloadingModel(false);
    }
  };

  const handleUploadModel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingModel(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const status = await api.model.upload(file);
      setModelStatus(status);
      setNotice(`Uploaded & verified model weights: ${file.name}`);
      void loadDashboard();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Model upload failed.");
    } finally {
      setUploadingModel(false);
      e.target.value = "";
    }
  };

  const stats = data?.stats;

  return (
    <div className="space-y-6 w-full min-w-0">
      {/* Admin Command Banner */}
      <GlassCard padding="p-6 sm:p-7" className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 text-xs uppercase tracking-[0.16em] text-[#4D7326] font-semibold">
            <ShieldCheck className="h-4 w-4" />
            <span>Administrator Command Center</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold text-[#12261A]">
            Admin Dashboard &amp; Platform Control
          </h2>
          <p className="text-sm text-[#506658] max-w-2xl">
            Manage registered accounts, permissions, real-time user activities, emotion sessions, analytics, and Custom CNN system controls from one protected hub.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <GlassCapsuleButton
            variant="secondary"
            onClick={() => void loadDashboard()}
            disabled={loading}
            icon={<RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />}
          >
            {loading ? "Refreshing..." : "Refresh Data"}
          </GlassCapsuleButton>
          <GlassCapsuleButton
            onClick={() => navigate("/app/insights")}
            icon={<BarChart3 className="h-4 w-4" />}
          >
            Platform Analytics
          </GlassCapsuleButton>
        </div>
      </GlassCard>

      {notice && (
        <div className="rounded-2xl bg-[#E7F2E9] border border-[#4D7326]/40 px-4 py-3 text-xs text-[#12261A] flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-[#4D7326] shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-800 flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-red-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* KPI Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <GlassCard interactive padding="p-5" className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[#506658]">
            <span>Registered Users</span>
            <Users className="h-4 w-4 text-[#4D7326]" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-[#12261A] tabular-nums">
            {stats?.totalUsers ?? 0}
          </p>
          <p className="text-[11px] text-[#4D7326]">
            {stats?.activeUsers ?? 0} active · {stats?.suspendedUsers ?? 0} suspended
          </p>
        </GlassCard>

        <GlassCard interactive padding="p-5" className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[#506658]">
            <span>Admins &amp; Security</span>
            <Shield className="h-4 w-4 text-[#4D7326]" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-[#12261A] tabular-nums">
            {stats?.adminUsers ?? 0} Admins
          </p>
          <p className="text-[11px] text-[#506658]">
            {stats?.verifiedUsers ?? 0} OTP verified · {stats?.lockedUsers ?? 0} locked
          </p>
        </GlassCard>

        <GlassCard interactive padding="p-5" className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[#506658]">
            <span>User Sessions &amp; Frames</span>
            <Activity className="h-4 w-4 text-[#4D7326]" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-[#12261A] tabular-nums">
            {stats?.totalSessions ?? 0}
          </p>
          <p className="text-[11px] text-[#4D7326] tabular-nums">
            {(stats?.totalFramesAnalyzed ?? 0).toLocaleString()} frames analyzed
          </p>
        </GlassCard>

        <GlassCard interactive padding="p-5" className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[#506658]">
            <span>Audit Activities</span>
            <History className="h-4 w-4 text-[#4D7326]" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-[#12261A] tabular-nums">
            {stats?.totalActivities ?? 0}
          </p>
          <p className="text-[11px] text-[#506658]">
            Signups, logins, sessions &amp; admin logs
          </p>
        </GlassCard>
      </div>

      {/* Section Navigation Tabs — User table / logs appear only when their tab is clicked */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { key: "overview", label: "Overview", icon: LayoutDashboard },
            { key: "users", label: "Users", icon: UserCog },
            { key: "activities", label: "Activities", icon: Activity },
            { key: "sessions", label: "Sessions", icon: History },
            { key: "system", label: "System & Model", icon: Cpu },
          ] as const
        ).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`liquid-capsule px-4 py-2 text-xs font-semibold inline-flex items-center gap-2 transition-all ${
              activeTab === key
                ? "!bg-[#4D7326] !text-white !border-[#4D7326] shadow"
                : "text-[#506658] hover:text-[#12261A]"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* DEFAULT VIEW: Clean Control Directory (click Users / Activities / Sessions / System tab to open details) */}
      {activeTab === "overview" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <GlassCard interactive padding="p-6" className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5 text-[#12261A] font-semibold">
                <UserCog className="h-5 w-5 text-[#4D7326]" />
                <h3>User Accounts &amp; Permissions</h3>
              </div>
              <span className="liquid-capsule px-2.5 py-0.5 text-xs font-mono text-[#4D7326]">
                {stats?.totalUsers ?? 0}
              </span>
            </div>
            <p className="text-xs text-[#506658] leading-relaxed">
              Open the Users tab to inspect registered emails, OTP verification, promote/demote roles, suspend/activate accounts, or unlock accounts.
            </p>
            <GlassCapsuleButton
              onClick={() => setActiveTab("users")}
              icon={<Users className="h-4 w-4" />}
            >
              Open Users Tab
            </GlassCapsuleButton>
          </GlassCard>

          <GlassCard interactive padding="p-6" className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5 text-[#12261A] font-semibold">
                <Activity className="h-5 w-5 text-[#4D7326]" />
                <h3>User Activities &amp; Audit Trail</h3>
              </div>
              <span className="liquid-capsule px-2.5 py-0.5 text-xs font-mono text-[#4D7326]">
                {stats?.totalActivities ?? 0}
              </span>
            </div>
            <p className="text-xs text-[#506658] leading-relaxed">
              Review signups, logins, failed password attempts, started webcam sessions, and administrator audit events chronologically.
            </p>
            <GlassCapsuleButton
              variant="secondary"
              onClick={() => setActiveTab("activities")}
              icon={<Activity className="h-4 w-4" />}
            >
              Open Activities Tab
            </GlassCapsuleButton>
          </GlassCard>

          <GlassCard interactive padding="p-6" className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5 text-[#12261A] font-semibold">
                <History className="h-5 w-5 text-[#4D7326]" />
                <h3>Cross-User Analysis Sessions</h3>
              </div>
              <span className="liquid-capsule px-2.5 py-0.5 text-xs font-mono text-[#4D7326]">
                {stats?.totalSessions ?? 0}
              </span>
            </div>
            <p className="text-xs text-[#506658] leading-relaxed">
              Inspect dominant facial expressions, frame counts, and average model confidence across all recorded user sessions.
            </p>
            <GlassCapsuleButton
              variant="secondary"
              onClick={() => setActiveTab("sessions")}
              icon={<History className="h-4 w-4" />}
            >
              Open Sessions Tab
            </GlassCapsuleButton>
          </GlassCard>

          <GlassCard interactive padding="p-6" className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5 text-[#12261A] font-semibold">
                <Cpu className="h-5 w-5 text-[#4D7326]" />
                <h3>System &amp; CNN Model Control</h3>
              </div>
              <span className="liquid-capsule px-2.5 py-0.5 text-xs font-mono text-[#4D7326]">
                {modelStatus?.status || "READY"}
              </span>
            </div>
            <p className="text-xs text-[#506658] leading-relaxed">
              Reload the Custom CNN engine, upload verified `.keras` / `.h5` weights, or jump to Insights, History, and PDF Reports.
            </p>
            <GlassCapsuleButton
              variant="secondary"
              onClick={() => setActiveTab("system")}
              icon={<Cpu className="h-4 w-4" />}
            >
              Open System Control
            </GlassCapsuleButton>
          </GlassCard>
        </div>
      )}

      {/* TAB 1: Users Directory & Access Control */}
      {activeTab === "users" && (
        <GlassCard padding="p-5 sm:p-6" className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="h-4 w-4 text-[#506658] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search users by name or email..."
                className="liquid-input w-full rounded-full pl-10 pr-4 py-2 text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(["all", "admins", "users", "suspended", "locked"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setUserFilter(f)}
                  className={`liquid-capsule px-3 py-1 text-[11px] capitalize ${
                    userFilter === f
                      ? "border-[#4D7326] text-[#12261A] bg-[#E7F2E9] font-semibold"
                      : "text-[#506658]"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {filteredUsers.length === 0 ? (
            <p className="text-xs text-[#506658] py-6 text-center">
              {loading ? "Loading user accounts..." : "No matching user accounts found."}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#12261A]/10 text-[#506658]">
                    <th className="py-2.5 pr-4 font-semibold">User Details</th>
                    <th className="py-2.5 pr-4 font-semibold">Role</th>
                    <th className="py-2.5 pr-4 font-semibold">Account Status</th>
                    <th className="py-2.5 pr-4 font-semibold">Usage</th>
                    <th className="py-2.5 pr-4 font-semibold">Last Activity</th>
                    <th className="py-2.5 text-right font-semibold">Admin Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#12261A]/10">
                  {filteredUsers.map((u) => {
                    const isSelf =
                      u.id === currentUser?.id ||
                      u.email.toLowerCase() === (currentUser?.email || "").toLowerCase();
                    const isLocked = Boolean(
                      u.lockedUntil && new Date(u.lockedUntil).getTime() > Date.now()
                    );
                    const isBusy = busyUserId === u.id;

                    return (
                      <tr key={u.id} className="hover:bg-[#12261A]/[0.02]">
                        <td className="py-3 pr-4">
                          <div className="font-semibold text-[#12261A] flex items-center gap-1.5">
                            <span>{u.name}</span>
                            {isSelf && (
                              <span className="liquid-capsule px-2 py-0.5 text-[10px] text-[#4D7326]">
                                You
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#506658]">{u.email}</div>
                          <div className="text-[10px] text-[#506658]/80">
                            Joined {formatDateTime(u.createdAt)}
                          </div>
                        </td>

                        <td className="py-3 pr-4">
                          <span
                            className={`liquid-capsule px-2.5 py-0.5 text-[11px] font-semibold inline-flex items-center gap-1 ${
                              u.role === "ROLE_ADMIN"
                                ? "border-[#4D7326] bg-[#E7F2E9] text-[#12261A]"
                                : "text-[#506658]"
                            }`}
                          >
                            {u.role === "ROLE_ADMIN" ? "Admin" : "User"}
                          </span>
                        </td>

                        <td className="py-3 pr-4">
                          <div className="flex flex-wrap items-center gap-1">
                            <span
                              className={`liquid-capsule px-2 py-0.5 text-[10px] font-medium ${
                                u.isActive
                                  ? "text-[#4D7326] border-[#4D7326]/40"
                                  : "text-red-700 border-red-300 bg-red-50"
                              }`}
                            >
                              {u.isActive ? "Active" : "Suspended"}
                            </span>
                            {u.emailVerified && (
                              <span className="liquid-capsule px-2 py-0.5 text-[10px] text-[#506658]">
                                OTP Verified
                              </span>
                            )}
                            {isLocked && (
                              <span className="liquid-capsule px-2 py-0.5 text-[10px] text-amber-800 border-amber-300 bg-amber-50">
                                Locked ({u.failedLoginAttempts})
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 pr-4 font-mono text-[11px] text-[#12261A] tabular-nums">
                          <div>{u.sessionsCount} sessions</div>
                          <div className="text-[10px] text-[#506658]">{u.totalFrames} frames</div>
                        </td>

                        <td className="py-3 pr-4 text-[11px] text-[#506658]">
                          {formatDateTime(u.lastActivityAt)}
                        </td>

                        <td className="py-3 text-right">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy || (isSelf && u.role === "ROLE_ADMIN")}
                              onClick={() =>
                                void handleUpdateUser(u, {
                                  role: u.role === "ROLE_ADMIN" ? "ROLE_USER" : "ROLE_ADMIN",
                                })
                              }
                              className="liquid-capsule px-2.5 py-1 text-[11px] text-[#12261A] hover:border-[#4D7326] disabled:opacity-40"
                              title={u.role === "ROLE_ADMIN" ? "Demote to User" : "Promote to Admin"}
                            >
                              {u.role === "ROLE_ADMIN" ? "Set User" : "Make Admin"}
                            </button>

                            <button
                              type="button"
                              disabled={isBusy || isSelf}
                              onClick={() => void handleUpdateUser(u, { isActive: !u.isActive })}
                              className={`liquid-capsule px-2.5 py-1 text-[11px] inline-flex items-center gap-1 disabled:opacity-40 ${
                                u.isActive ? "text-amber-800" : "text-[#4D7326]"
                              }`}
                            >
                              {u.isActive ? (
                                <>
                                  <UserX className="h-3 w-3" />
                                  <span>Suspend</span>
                                </>
                              ) : (
                                <>
                                  <UserCheck className="h-3 w-3" />
                                  <span>Activate</span>
                                </>
                              )}
                            </button>

                            {isLocked && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleUpdateUser(u, { unlockAccount: true })}
                                className="liquid-capsule px-2.5 py-1 text-[11px] text-[#4D7326] inline-flex items-center gap-1"
                              >
                                <Unlock className="h-3 w-3" />
                                <span>Unlock</span>
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={isBusy || isSelf}
                              onClick={() => void handleDeleteUser(u)}
                              className="liquid-capsule px-2.5 py-1 text-[11px] text-red-700 border-red-200 inline-flex items-center gap-1 disabled:opacity-40"
                              title="Delete account"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </GlassCard>
      )}

      {/* TAB 2: User Activities & Audit Logs */}
      {activeTab === "activities" && (
        <GlassCard padding="p-5 sm:p-6" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-[#12261A]">
                Live User Activities &amp; Security Audit Log
              </h3>
              <p className="text-xs text-[#506658]">
                Tracks OTP signups, sign-ins, failed password attempts, analysis sessions, and admin actions.
              </p>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="h-4 w-4 text-[#506658] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={activitySearch}
                onChange={(e) => setActivitySearch(e.target.value)}
                placeholder="Filter by user email or event..."
                className="liquid-input w-full rounded-full pl-10 pr-4 py-2 text-xs"
              />
            </div>
          </div>

          {filteredActivities.length === 0 ? (
            <p className="text-xs text-[#506658] py-6 text-center">
              No activity events recorded yet.
            </p>
          ) : (
            <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
              {filteredActivities.map((act) => (
                <div
                  key={act.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl bg-[#12261A]/[0.03] border border-[#12261A]/10 px-4 py-2.5 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="liquid-capsule px-2 py-0.5 text-[10px] font-mono text-[#4D7326]">
                        {act.eventType}
                      </span>
                      <span className="font-semibold text-[#12261A]">
                        {act.userName || act.userEmail || "System"}
                      </span>
                      {act.userEmail && (
                        <span className="text-[11px] text-[#506658]">{act.userEmail}</span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#506658]">{act.summary}</p>
                  </div>
                  <span className="text-[11px] font-mono text-[#506658] shrink-0">
                    {formatDateTime(act.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      )}

      {/* TAB 3: All User Sessions */}
      {activeTab === "sessions" && (
        <GlassCard padding="p-5 sm:p-6" className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-[#12261A]">
                All Users Analysis Sessions
              </h3>
              <p className="text-xs text-[#506658]">
                Cross-user recorded webcam expression sessions stored in Supabase.
              </p>
            </div>
            <span className="liquid-capsule px-3 py-1 text-xs font-mono text-[#506658]">
              {data?.sessions.length ?? 0} sessions
            </span>
          </div>

          {!data?.sessions.length ? (
            <p className="text-xs text-[#506658] py-6 text-center">
              No analysis sessions have been recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#12261A]/10 text-[#506658]">
                    <th className="py-2 pr-4 font-semibold">User</th>
                    <th className="py-2 pr-4 font-semibold">Session Title</th>
                    <th className="py-2 pr-4 font-semibold">Dominant Expression</th>
                    <th className="py-2 pr-4 font-semibold">Frames</th>
                    <th className="py-2 pr-4 font-semibold">Model</th>
                    <th className="py-2 text-right font-semibold">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#12261A]/10">
                  {data.sessions.map((s) => (
                    <tr key={s.id} className="hover:bg-[#12261A]/[0.02]">
                      <td className="py-2.5 pr-4">
                        <div className="font-semibold text-[#12261A]">{s.userName}</div>
                        <div className="text-[11px] text-[#506658]">{s.userEmail}</div>
                      </td>
                      <td className="py-2.5 pr-4 text-[#12261A]">{s.title}</td>
                      <td className="py-2.5 pr-4">
                        <EmotionBadge
                          emotion={s.dominantExpression || "neutral"}
                          confidence={s.averageConfidence || undefined}
                        />
                      </td>
                      <td className="py-2.5 pr-4 font-mono tabular-nums">{s.totalFrames}</td>
                      <td className="py-2.5 pr-4 font-mono text-[11px] text-[#506658]">
                        {s.modelVersion}
                      </td>
                      <td className="py-2.5 text-right text-[11px] text-[#506658]">
                        {formatDateTime(s.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </GlassCard>
      )}

      {/* TAB 4: Overall System & Model Engine Control */}
      {activeTab === "system" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <GlassCard padding="p-6" className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-base font-semibold text-[#12261A]">
                <Cpu className="h-4 w-4 text-[#4D7326]" />
                <h3>Custom CNN Model &amp; Integrity Control</h3>
              </div>
              <span className="liquid-capsule px-3 py-1 text-xs font-medium text-[#4D7326]">
                {modelStatus?.status || "CLIENT READY"}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-2xl bg-[#12261A]/[0.03] border border-[#12261A]/10 p-3.5 space-y-1">
                <span className="text-[#506658]">Active Model</span>
                <p className="font-mono font-semibold text-[#12261A] truncate">
                  {modelStatus?.modelName || "Custom_CNN_Emotion_Recognition"}
                </p>
              </div>
              <div className="rounded-2xl bg-[#12261A]/[0.03] border border-[#12261A]/10 p-3.5 space-y-1">
                <span className="text-[#506658]">Integrity &amp; Weights</span>
                <p className="font-semibold text-[#12261A]">
                  {modelStatus?.integrityVerified ? "SHA-256 Verified" : "Client + AI Ready"}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <GlassCapsuleButton
                onClick={() => void handleReloadModel()}
                disabled={reloadingModel}
                icon={<RefreshCw className={`h-4 w-4 ${reloadingModel ? "animate-spin" : ""}`} />}
              >
                {reloadingModel ? "Reloading Engine..." : "Reload CNN Model"}
              </GlassCapsuleButton>

              <input
                ref={modelFileRef}
                type="file"
                accept=".keras,.h5"
                className="hidden"
                onChange={handleUploadModel}
              />
              <GlassCapsuleButton
                variant="secondary"
                disabled={uploadingModel}
                onClick={() => modelFileRef.current?.click()}
                icon={<Upload className="h-4 w-4" />}
              >
                {uploadingModel ? "Uploading Weights..." : "Upload Model Weights (.keras/.h5)"}
              </GlassCapsuleButton>
            </div>
          </GlassCard>

          <GlassCard padding="p-6" className="lg:col-span-5 space-y-3">
            <div className="flex items-center gap-2 text-base font-semibold text-[#12261A]">
              <Lock className="h-4 w-4 text-[#4D7326]" />
              <h3>Admin-Only Governance Tools</h3>
            </div>
            <p className="text-xs text-[#506658] leading-relaxed">
              Regular users only see display features (Overview, Live Analysis, Image Analysis, 3D Avatar Studio, and Personal Settings). Full analytics, audit logs, and reports remain restricted to Admins:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => navigate("/app/insights")}
                className="liquid-capsule px-3.5 py-2 text-xs text-[#12261A] hover:border-[#4D7326] inline-flex items-center gap-2"
              >
                <BarChart3 className="h-3.5 w-3.5 text-[#4D7326]" />
                <span>Insights &amp; Charts</span>
              </button>
              <button
                type="button"
                onClick={() => navigate("/app/history")}
                className="liquid-capsule px-3.5 py-2 text-xs text-[#12261A] hover:border-[#4D7326] inline-flex items-center gap-2"
              >
                <History className="h-3.5 w-3.5 text-[#4D7326]" />
                <span>Analysis History</span>
              </button>
              <button
                type="button"
                onClick={() => navigate("/app/reports")}
                className="liquid-capsule px-3.5 py-2 text-xs text-[#12261A] hover:border-[#4D7326] inline-flex items-center gap-2"
              >
                <FileText className="h-3.5 w-3.5 text-[#4D7326]" />
                <span>Download Reports</span>
              </button>
              <button
                type="button"
                onClick={() => navigate("/app/about")}
                className="liquid-capsule px-3.5 py-2 text-xs text-[#12261A] hover:border-[#4D7326] inline-flex items-center gap-2"
              >
                <Brain className="h-3.5 w-3.5 text-[#4D7326]" />
                <span>About &amp; Architecture</span>
              </button>
            </div>
          </GlassCard>
        </div>
      )}
    </div>
  );
};
export default AdminDashboardPage;
