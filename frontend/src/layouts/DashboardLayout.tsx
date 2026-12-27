import React, { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  BarChart3,
  Brain,
  Camera,
  ChevronLeft,
  ChevronRight,
  FileText,
  History,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { api } from "../services/apiClient";
import type { ModelStatus } from "../types/elyra";
import { EmotiSenseLogo } from "../components/EmotiSenseLogo";
import { ElyraLogo } from "../components/ElyraLogo";
import { GlassCircleButton } from "../components/LiquidGlass";

const USER_NAV_ITEMS = [
  { to: "/app/overview", label: "Overview", icon: LayoutDashboard },
  { to: "/app/live", label: "Live Analysis", icon: Camera },
  { to: "/app/upload", label: "Image Analysis", icon: ImageIcon },
  { to: "/app/avatar", label: "3D Avatar Studio", icon: Sparkles },
  { to: "/app/settings", label: "Settings", icon: Settings },
];

const ADMIN_NAV_ITEMS = [
  { to: "/app/admin", label: "Admin Dashboard", icon: Shield, exactTab: "" },
  { to: "/app/admin?tab=users", label: "Users", icon: Activity, exactTab: "users" },
  { to: "/app/insights", label: "Insights & Charts", icon: BarChart3 },
  { to: "/app/history", label: "Analysis History", icon: History },
  { to: "/app/reports", label: "Download Reports", icon: FileText },
  { to: "/app/about", label: "About & Tech", icon: Brain },
];

const ALL_NAV_ITEMS = [...ADMIN_NAV_ITEMS, ...USER_NAV_ITEMS];

export const DashboardLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const isAdmin = user?.role === "ROLE_ADMIN";
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [modelStatus, setModelStatus] = useState<ModelStatus | null>(null);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    let mounted = true;
    api.model
      .status()
      .then((s) => {
        if (mounted) setModelStatus(s);
      })
      .catch(() => {
        if (mounted) setModelStatus(null);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const statusTone =
    modelStatus?.status === "READY"
      ? "bg-[#4D7326]"
      : modelStatus?.status === "WEIGHTS_MISSING"
      ? "bg-amber-500"
      : "bg-[#5C8232]";

  const statusText =
    modelStatus?.status === "READY"
      ? "CNN Active"
      : modelStatus?.status === "WEIGHTS_MISSING"
      ? "Weights Missing"
      : "Client AI Ready";

  const sidebarContent = (
    <div className="flex min-h-full flex-col justify-between p-4 gap-4">
      <div className="space-y-4">
        <div className="flex items-center justify-between px-1">
          <button
            type="button"
            onClick={() => navigate("/")}
            className="text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4D7326] rounded-2xl"
          >
            <EmotiSenseLogo showWordmark={!collapsed} subtitle={!collapsed ? "Emotional AI Platform" : undefined} />
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden lg:inline-flex liquid-circle h-8 w-8 items-center justify-center text-[#506658] hover:text-[#12261A]"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <nav className="space-y-1" aria-label="Dashboard navigation">
          {!isAdmin ? (
            USER_NAV_ITEMS.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `group flex items-center gap-2.5 rounded-full px-2.5 py-1.5 text-sm font-medium transition-all ${
                    isActive
                      ? "liquid-capsule text-[#12261A] border-[#4D7326]/40 shadow-sm"
                      : "text-[#506658] hover:text-[#12261A] hover:bg-[#12261A]/[0.05]"
                  } ${collapsed ? "justify-center px-2" : ""}`
                }
                title={collapsed ? label : undefined}
              >
                <span className="liquid-well inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full">
                  <Icon className="h-3.5 w-3.5 text-[#4D7326]" />
                </span>
                {!collapsed && <span className="truncate">{label}</span>}
              </NavLink>
            ))
          ) : (
            <div className="space-y-1">
              {!collapsed && (
                <p className="px-3 pb-1 text-[10px] uppercase tracking-[0.14em] font-semibold text-[#4D7326]">
                  Admin Control
                </p>
              )}
              {ADMIN_NAV_ITEMS.map(({ to, label, icon: Icon, exactTab }) => {
                const currentTab = new URLSearchParams(location.search).get("tab") || "";
                const customActive =
                  exactTab !== undefined
                    ? location.pathname === "/app/admin" && currentTab === exactTab
                    : location.pathname.startsWith(to);

                return (
                  <NavLink
                    key={to}
                    to={to}
                    className={() =>
                      `group flex items-center gap-2.5 rounded-full px-2.5 py-1.5 text-sm font-medium transition-all ${
                        customActive
                          ? "liquid-capsule text-[#12261A] border-[#4D7326]/40 shadow-sm"
                          : "text-[#506658] hover:text-[#12261A] hover:bg-[#12261A]/[0.05]"
                      } ${collapsed ? "justify-center px-2" : ""}`
                    }
                    title={collapsed ? label : undefined}
                  >
                    <span className="liquid-well inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full">
                      <Icon className="h-3.5 w-3.5 text-[#4D7326]" />
                    </span>
                    {!collapsed && <span className="truncate">{label}</span>}
                  </NavLink>
                );
              })}
            </div>
          )}
        </nav>
      </div>

      <div className="space-y-2.5 pt-3 border-t border-[#12261A]/10">
        {!collapsed && isAdmin && (
          <div className="liquid-glass rounded-2xl p-2.5 text-xs space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[#506658]">Model Engine</span>
              <span className="inline-flex items-center gap-1.5 font-medium text-[#12261A]">
                <span className={`h-2 w-2 rounded-full ${statusTone}`} />
                {statusText}
              </span>
            </div>
            <p className="text-[11px] text-[#506658] truncate font-mono">
              {modelStatus?.modelName || "MediaPipe + Custom CNN"}
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={handleLogout}
          className={`w-full liquid-capsule flex items-center gap-2.5 px-2.5 py-1.5 text-sm text-[#506658] hover:text-[#12261A] ${
            collapsed ? "justify-center" : ""
          }`}
        >
          <span className="liquid-well inline-flex h-7 w-7 items-center justify-center rounded-full shrink-0 text-[#4D7326]">
            <LogOut className="h-3.5 w-3.5" />
          </span>
          {!collapsed && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-300 p-4 pr-0 ${
          collapsed ? "w-[96px]" : "w-[272px]"
        }`}
      >
        <div className="liquid-glass rounded-[32px] max-h-[calc(100vh-2rem)] h-[calc(100vh-2rem)] sticky top-4 overflow-y-auto overflow-x-hidden">
          {sidebarContent}
        </div>
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 lg:hidden bg-[#12261A]/30 backdrop-blur-sm flex"
          >
            <motion.div
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: "spring", stiffness: 320, damping: 32 }}
              className="w-72 p-3 h-full"
            >
              <div className="liquid-glass rounded-[28px] h-full relative overflow-y-auto">
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close navigation menu"
                  className="liquid-circle h-9 w-9 inline-flex items-center justify-center absolute top-4 right-4 z-10"
                >
                  <X className="h-4 w-4" />
                </button>
                {sidebarContent}
              </div>
            </motion.div>
            <div className="flex-1" onClick={() => setMobileOpen(false)} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col p-4 lg:p-6 gap-5">
        <header className="liquid-glass rounded-[24px] px-4 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <GlassCircleButton
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden h-10 w-10"
            >
              <Menu className="h-5 w-5" />
            </GlassCircleButton>
            <div>
              <p className="text-xs uppercase tracking-[0.14em] text-[#506658]">
                EmotiSense Workspace
              </p>
              <h1 className="text-sm sm:text-base font-semibold text-[#12261A]">
                {ALL_NAV_ITEMS.find((n) =>
                  n.to.includes("?")
                    ? `${location.pathname}${location.search}` === n.to
                    : location.pathname.startsWith(n.to)
                )?.label || "Dashboard"}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {isAdmin ? (
              <button
                type="button"
                onClick={() => navigate("/app/admin")}
                className="hidden sm:flex liquid-capsule px-3 py-1.5 items-center gap-2 text-xs hover:border-[#4D7326]"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#4D7326]" />
                <span className="text-[#506658]">Admin:</span>
                <span className="text-[#12261A] font-medium">
                  {modelStatus?.integrityVerified ? "SHA-256 Verified" : statusText}
                </span>
              </button>
            ) : (
              <div className="hidden sm:flex liquid-capsule px-3 py-1.5 items-center gap-2 text-xs">
                <ShieldCheck className="h-3.5 w-3.5 text-[#4D7326]" />
                <span className="text-[#12261A] font-medium">Verified User</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => navigate(isAdmin ? "/app/admin?tab=system" : "/app/settings")}
              className="liquid-capsule px-3 py-1.5 flex items-center gap-2.5 text-sm"
            >
              <span className="liquid-well h-7 w-7 rounded-full inline-flex items-center justify-center text-xs font-semibold text-[#4D7326]">
                {user?.name?.charAt(0).toUpperCase() || "U"}
              </span>
              <span className="hidden md:inline text-[#12261A] font-medium max-w-[140px] truncate">
                {user?.name || "Account"}
              </span>
            </button>
          </div>
        </header>

        <main className="flex-1 min-w-0">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
              className="w-full min-w-0"
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
};

