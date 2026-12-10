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

const PageLoader: React.FC = () => (
  <div className="min-h-[60vh] flex items-center justify-center">
    <div className="liquid-capsule px-5 py-2.5 text-xs text-[#A8B5A5] flex items-center gap-2.5">
      <span className="h-2 w-2 rounded-full bg-[#829A55] animate-ping" />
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
            <h2 className="text-xl font-bold text-[#F5F8F2]">Connection Interrupted</h2>
            <p className="text-xs text-[#A8B5A5]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="liquid-capsule px-5 py-2 text-xs font-semibold text-[#F5F8F2] border-[#829A55]"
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
      <div className="min-h-screen flex items-center justify-center text-sm text-[#A8B5A5]">
        Verifying session...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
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
        <Route index element={<Navigate to="/app/overview" replace />} />
        <Route path="overview" element={<OverviewPage />} />
        <Route path="live" element={<LiveAnalysisPage />} />
        <Route path="upload" element={<ImageUploadPage />} />
        <Route path="avatar" element={<ArAvatarPage />} />
        <Route path="insights" element={<InsightsPage />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="about" element={<AboutPage />} />
        <Route path="settings" element={<SettingsPage />} />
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
