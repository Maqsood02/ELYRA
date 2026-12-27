import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import App, { AppRoutes } from "./App";
import { AuthProvider } from "./contexts/AuthContext";
import { CNN_EMOTIONS } from "./types/elyra";

// Mock Three.js Avatar3D & RealisticGlbAvatar in jsdom (WebGLRenderingContext unavailable in jsdom)
vi.mock("./components/Avatar3D", () => ({
  Avatar3D: ({ expression }: { expression: string }) => (
    <div data-testid="avatar-3d-mock">3D Avatar: {expression}</div>
  ),
}));
vi.mock("./components/RealisticGlbAvatar", () => ({
  RealisticGlbAvatar: ({ expression }: { expression?: string }) => (
    <div data-testid="realistic-glb-mock">3D GLB Avatar: {expression || "neutral"}</div>
  ),
}));

describe("ELYRA Frontend Application", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders the Landing Page hero heading, CTA buttons, and navigation", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "UNAUTHORIZED" }), {
        status: 401,
        headers: { "content-type": "application/json" },
      })
    );

    render(<App />);
    expect(
      await screen.findByText(/Understand Expressions\. Build Emotional Intelligence\./i)
    ).toBeInTheDocument();
    expect(screen.getAllByText(/Start Live Analysis/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Explore Dashboard/i)).toBeInTheDocument();
    expect(screen.getByTestId("realistic-glb-mock")).toBeInTheDocument();
  });

  it("enforces client-side strong password validation on RegisterPage", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "UNAUTHORIZED" }), {
        status: 401,
        headers: { "content-type": "application/json" },
      })
    );

    render(
      <MemoryRouter initialEntries={["/register"]}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    fireEvent.change(await screen.findByLabelText(/Full Name/i), { target: { value: "Test User" } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: "u@elyra.ai" } });
    fireEvent.change(screen.getByLabelText(/^Password$/i), { target: { value: "weakpass" } });
    fireEvent.click(screen.getByRole("button", { name: /Create Account/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/password security requirements/i);
  });

  it("displays all 7 actual notebook CNN emotion controls in AR Avatar studio", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/auth/session")) {
        return new Response(
          JSON.stringify({
            authenticated: true,
            user: {
              id: "1",
              name: "Aria Vance",
              email: "aria@elyra.ai",
              role: "ROLE_USER",
              createdAt: new Date().toISOString(),
              cameraPreferences: "{}",
              privacyPreferences: "{}",
              notificationPreferences: "{}",
              theme: "liquid-glass-emerald",
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.includes("/api/users/me")) {
        return new Response(
          JSON.stringify({
            id: "1",
            name: "Aria Vance",
            email: "aria@elyra.ai",
            role: "ROLE_USER",
            createdAt: new Date().toISOString(),
            cameraPreferences: "{}",
            privacyPreferences: "{}",
            notificationPreferences: "{}",
            theme: "liquid-glass-emerald",
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          status: "WEIGHTS_MISSING",
          modelName: "Custom_CNN_Emotion_Recognition",
          modelVersion: "1.0.0-fer2013",
          trainedWeightsLoaded: false,
          integrityVerified: false,
          sha256Checksum: null,
          inputShape: [48, 48, 1],
          emotionClasses: CNN_EMOTIONS,
          message: "Place weights in ai-service/model/",
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    });

    render(
      <MemoryRouter initialEntries={["/app/avatar"]}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Interactive 3D AR Avatar/i, {}, { timeout: 4000 })).toBeInTheDocument();
    for (const emotion of CNN_EMOTIONS) {
      expect(screen.getByRole("button", { name: new RegExp(`^${emotion}$`, "i") })).toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole("button", { name: /^happy$/i }));
    expect(screen.getByTestId("realistic-glb-mock")).toHaveTextContent("3D GLB Avatar: happy");
  });

  it("keeps the 3D avatar hidden on LiveAnalysisPage until face scanning completes", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/auth/session")) {
        return new Response(
          JSON.stringify({
            authenticated: true,
            user: {
              id: "1",
              name: "Aria Vance",
              email: "aria@elyra.ai",
              role: "ROLE_USER",
              createdAt: new Date().toISOString(),
              cameraPreferences: "{}",
              privacyPreferences: "{}",
              notificationPreferences: "{}",
              theme: "liquid-glass-emerald",
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          status: "WEIGHTS_MISSING",
          modelName: "Custom_CNN_Emotion_Recognition",
          modelVersion: "1.0.0-fer2013",
          trainedWeightsLoaded: false,
          integrityVerified: false,
          sha256Checksum: null,
          inputShape: [48, 48, 1],
          emotionClasses: CNN_EMOTIONS,
          message: "Place weights in ai-service/model/",
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    });

    render(
      <MemoryRouter initialEntries={["/app/live"]}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/3D Avatar Hidden Until Face Scan/i, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByTestId("avatar-3d-mock")).not.toBeInTheDocument();
    expect(screen.queryByTestId("realistic-glb-mock")).not.toBeInTheDocument();
  });

  it("hides the 3D avatar on OverviewPage for a first-time user until a face scan exists", async () => {
    window.localStorage.clear();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/auth/session")) {
        return new Response(
          JSON.stringify({
            authenticated: true,
            user: {
              id: "fresh-user-id",
              name: "Afsan",
              email: "afsan@gmail.com",
              role: "ROLE_USER",
              createdAt: new Date().toISOString(),
              cameraPreferences: "{}",
              privacyPreferences: "{}",
              notificationPreferences: "{}",
              theme: "liquid-glass-emerald",
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.includes("/api/insights/overview")) {
        return new Response(
          JSON.stringify({
            totalSessions: 0,
            totalFramesAnalyzed: 0,
            averageConfidence: 0,
            dominantExpression: "neutral",
            totalDurationSeconds: 0,
            latestSession: null,
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.includes("/api/insights/trends")) {
        return new Response(
          JSON.stringify({ recentSessions: [], points: [] }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ status: "READY" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    render(
      <MemoryRouter initialEntries={["/app/overview"]}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(
      await screen.findByText(/3D Avatar Locked Until Face Scan/i, {}, { timeout: 8000 })
    ).toBeInTheDocument();
    expect(screen.queryByTestId("realistic-glb-mock")).not.toBeInTheDocument();
    // Minimized sidebar for ROLE_USER hides admin-only routes
    expect(screen.queryByText(/Admin Dashboard/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Insights & Charts/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Analysis History/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Download Reports/i)).not.toBeInTheDocument();
  }, 15_000);

  it("renders AdminDashboardPage with users and activities only for ROLE_ADMIN", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/auth/session")) {
        return new Response(
          JSON.stringify({
            authenticated: true,
            user: {
              id: "admin-1",
              name: "Maqsood Admin",
              email: "elyra.emotionalai@gmail.com",
              role: "ROLE_ADMIN",
              createdAt: new Date().toISOString(),
              cameraPreferences: "{}",
              privacyPreferences: "{}",
              notificationPreferences: "{}",
              theme: "liquid-glass-emerald",
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.includes("/api/admin/dashboard")) {
        return new Response(
          JSON.stringify({
            stats: {
              totalUsers: 2,
              activeUsers: 2,
              adminUsers: 1,
              suspendedUsers: 0,
              verifiedUsers: 2,
              lockedUsers: 0,
              totalSessions: 4,
              totalFramesAnalyzed: 120,
              totalActivities: 2,
            },
            users: [
              {
                id: "admin-1",
                name: "Maqsood Admin",
                email: "elyra.emotionalai@gmail.com",
                role: "ROLE_ADMIN",
                isActive: true,
                emailVerified: true,
                failedLoginAttempts: 0,
                lockedUntil: null,
                sessionsCount: 2,
                totalFrames: 70,
                createdAt: new Date().toISOString(),
                lastActivityAt: new Date().toISOString(),
              },
              {
                id: "user-2",
                name: "Afsan",
                email: "afsan@gmail.com",
                role: "ROLE_USER",
                isActive: true,
                emailVerified: true,
                failedLoginAttempts: 0,
                lockedUntil: null,
                sessionsCount: 2,
                totalFrames: 50,
                createdAt: new Date().toISOString(),
                lastActivityAt: new Date().toISOString(),
              },
            ],
            activities: [
              {
                id: 1,
                userId: "user-2",
                userEmail: "afsan@gmail.com",
                userName: "Afsan",
                eventType: "LOGIN_SUCCESS",
                summary: "Signed in (ROLE_USER)",
                createdAt: new Date().toISOString(),
              },
            ],
            sessions: [],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ status: "READY" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    render(
      <MemoryRouter initialEntries={["/app/admin"]}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(
      await screen.findByText(/Admin Dashboard & Platform Control/i, {}, { timeout: 6000 })
    ).toBeInTheDocument();

    // Admin sidebar has ONLY Admin controls and does NOT include regular user feature links
    expect(screen.queryByText(/Live Analysis/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Image Analysis/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/3D Avatar Studio/i)).not.toBeInTheDocument();

    // Users table rows stay hidden until clicking the Users tab
    expect(screen.queryByText(/afsan@gmail\.com/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Users$/i }));

    expect(await screen.findByText(/afsan@gmail\.com/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Make Admin/i })).toBeInTheDocument();
  });
});
