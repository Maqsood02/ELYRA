import React, { Component, Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { BotanicalBackdrop } from "./components/LiquidGlass";
import { LandingPage } from "./pages/LandingPage";
import {
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
} from "./pages/AuthPages";

// Lazy-load dashboard shell and heavy feature pages so initial load is instantaneous
const DashboardLayout = lazy(() =>
  import("./layouts/DashboardLayout").then((m) => ({ default: m.DashboardLayout }))
);
const OverviewPage = lazy(() =>
  import("./pages/OverviewPage").then((m) => ({ default: m.OverviewPage }))
);
const LiveAnalysisPage = lazy(() =>
  import("./pages/LiveAnalysisPage").then((m) => ({ default: m.LiveAnalysisPage }))
);
const ImageUploadPage = lazy(() =>
  import("./pages/ImageUploadPage").then((m) => ({ default: m.ImageUploadPage }))
);
const ArAvatarPage = lazy(() =>
  import("./pages/ArAvatarPage").then((m) => ({ default: m.ArAvatarPage }))
);
const InsightsPage = lazy(() =>
  import("./pages/InsightsPage").then((m) => ({ default: m.InsightsPage }))
);
const HistoryPage = lazy(() =>
  import("./pages/HistoryPage").then((m) => ({ default: m.HistoryPage }))
);
const ReportsPage = lazy(() =>
  import("./pages/ReportsPage").then((m) => ({ default: m.ReportsPage }))
);
const AboutPage = lazy(() =>
  import("./pages/AboutPage").then((m) => ({ default: m.AboutPage }))
);
const SettingsPage = lazy(() =>
  import("./pages/SettingsPage").then((m) => ({ default: m.SettingsPage }))
);
const AdminDashboardPage = lazy(() =>
  import("./pages/AdminDashboardPage").then((m) => ({ default: m.AdminDashboardPage }))
);

const PageLoader: React.FC = () => (
  <div className="min-h-[60vh] flex items-center justify-center">
    <div className="liquid-capsule px-5 py-2.5 text-xs text-[#506658] flex items-center gap-2.5">
      <span className="h-2 w-2 rounded-full bg-[#4D7326] animate-ping" />
      <span>Loading EmotiSense...</span>
    </div>
  </div>
);

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error?.message || "Failed to load application view." };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center px-4">
          <div className="liquid-glass rounded-3xl p-8 max-w-md text-center space-y-4">
            <h2 className="text-xl font-bold text-[#12261A]">Connection Interrupted</h2>
            <p className="text-xs text-[#506658]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="liquid-capsule px-5 py-2 text-xs font-semibold text-[#12261A] border-[#4D7326]"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-[#506658]">
        Verifying session...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

const UserOnlyRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-[#506658]">
        Verifying session...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (user.role === "ROLE_ADMIN") {
    return <Navigate to="/app/admin" replace />;
  }
  return <>{children}</>;
};

const RoleIndexRedirect: React.FC = () => {
  const { user } = useAuth();
  return <Navigate to={user?.role === "ROLE_ADMIN" ? "/app/admin" : "/app/overview"} replace />;
};

const AdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-[#506658]">
        Verifying administrator privileges...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (user.role !== "ROLE_ADMIN") {
    return <Navigate to="/app/overview" replace />;
  }
  return <>{children}</>;
};

export const AppRoutes: React.FC = () => (
  <Suspense fallback={<PageLoader />}>
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />

      <Route
        path="/app"
        element={
          <ProtectedRoute>
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<RoleIndexRedirect />} />
        <Route path="overview" element={<UserOnlyRoute><OverviewPage /></UserOnlyRoute>} />
        <Route path="live" element={<UserOnlyRoute><LiveAnalysisPage /></UserOnlyRoute>} />
        <Route path="upload" element={<UserOnlyRoute><ImageUploadPage /></UserOnlyRoute>} />
        <Route path="avatar" element={<UserOnlyRoute><ArAvatarPage /></UserOnlyRoute>} />
        <Route path="settings" element={<UserOnlyRoute><SettingsPage /></UserOnlyRoute>} />
        <Route
          path="admin"
          element={
            <AdminRoute>
              <AdminDashboardPage />
            </AdminRoute>
          }
        />
        <Route
          path="insights"
          element={
            <AdminRoute>
              <InsightsPage />
            </AdminRoute>
          }
        />
        <Route
          path="history"
          element={
            <AdminRoute>
              <HistoryPage />
            </AdminRoute>
          }
        />
        <Route
          path="reports"
          element={
            <AdminRoute>
              <ReportsPage />
            </AdminRoute>
          }
        />
        <Route
          path="about"
          element={
            <AdminRoute>
              <AboutPage />
            </AdminRoute>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </Suspense>
);

export function App() {
  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AuthProvider>
        <BotanicalBackdrop>
          <AppErrorBoundary>
            <AppRoutes />
          </AppErrorBoundary>
        </BotanicalBackdrop>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
