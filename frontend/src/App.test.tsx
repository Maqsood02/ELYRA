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
    expect(screen.getByTestId("avatar-3d-mock")).toBeInTheDocument();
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
      await screen.findByText(/3D Avatar Locked Until Face Scan/i, {}, { timeout: 4000 })
    ).toBeInTheDocument();
    expect(screen.queryByTestId("realistic-glb-mock")).not.toBeInTheDocument();
  });
});
