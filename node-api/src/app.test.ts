import request from "supertest";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { createApp } from "./app.js";
import { config } from "./config/env.js";
import { setAvaturnFetchForTest } from "./routes/avaturnRoutes.js";
import { setMetapersonFetchForTest } from "./routes/metapersonRoutes.js";
import { setOtpMailSenderForTest } from "./services/otpService.js";
import { resetMemoryStoresForTest } from "./services/supabaseDb.js";
import { aiClient, javaClient } from "./services/upstreamClients.js";

describe("ELYRA Node.js Integration Gateway", () => {
  const app = createApp();

  beforeEach(() => {
    vi.restoreAllMocks();
    setOtpMailSenderForTest(null);
    setAvaturnFetchForTest(null);
    setMetapersonFetchForTest(null);
    config.avaturnApiKey = "";
    config.avatarSdkClientId = "";
    config.avatarSdkClientSecret = "";
    resetMemoryStoresForTest();
  });

  it("responds healthy on /api/health", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("UP");
    expect(res.body.service).toBe("elyra-node-api");
  });

  it("returns 200 unauthenticated on /api/auth/session when no cookies exist", async () => {
    const res = await request(app).get("/api/auth/session");
    expect(res.status).toBe(200);
    expect(res.body.authenticated).toBe(false);
    expect(res.body.user).toBeNull();
  });

  it("issues CSRF cookie and rejects state-changing requests without matching CSRF header", async () => {
    const csrfRes = await request(app).get("/api/auth/csrf");
    expect(csrfRes.status).toBe(200);
    expect(csrfRes.body.csrfToken).toBeTruthy();

    const rejected = await request(app)
      .post("/api/inference/analyze")
      .send({ image: "a".repeat(32) });
    expect(rejected.status).toBe(403);
    expect(rejected.body.error).toBe("CSRF_VALIDATION_FAILED");
  });

  it("stores tokens in HttpOnly cookies on login instead of leaking JWTs to browser JS", async () => {
    vi.spyOn(javaClient, "post").mockResolvedValueOnce({
      status: 200,
      data: {
        accessToken: "jwt-secret-access",
        refreshToken: "opaque-refresh-token",
        user: { id: "111", name: "Test", email: "test@elyra.ai", role: "ROLE_USER" },
      },
    } as never);

    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "test@elyra.ai", password: "StrongPass!2026" });

    expect(res.status).toBe(200);
    expect(res.body.authenticated).toBe(true);
    expect(res.body.accessToken).toBeUndefined();
    expect(res.body.refreshToken).toBeUndefined();

    const setCookies = res.headers["set-cookie"] as unknown as string[];
    expect(setCookies.some((c) => c.includes("elyra_access_token=jwt-secret-access") && c.includes("HttpOnly"))).toBe(true);
    expect(setCookies.some((c) => c.includes("elyra_refresh_token=opaque-refresh-token") && c.includes("HttpOnly"))).toBe(true);
  });

  it("validates inference input and rejects unauthenticated frame calls", async () => {
    const csrfRes = await request(app).get("/api/auth/csrf");
    const csrfToken = csrfRes.body.csrfToken;
    const cookies = csrfRes.headers["set-cookie"];

    const badPayload = await request(app)
      .post("/api/inference/analyze")
      .set("Cookie", cookies)
      .set("X-XSRF-TOKEN", csrfToken)
      .send({ image: "tiny" });
    expect(badPayload.status).toBe(400);

    const unauth = await request(app)
      .post("/api/inference/analyze")
      .set("Cookie", cookies)
      .set("X-XSRF-TOKEN", csrfToken)
      .send({ image: "data:image/png;base64," + "A".repeat(40) });
    expect(unauth.status).toBe(401);
  });

  it("orchestrates authenticated inference via Python AI service and saves to Java", async () => {
    vi.spyOn(javaClient, "get").mockResolvedValueOnce({
      status: 200,
      data: { id: "user-1", email: "test@elyra.ai" },
    } as never);
    vi.spyOn(aiClient, "post").mockResolvedValueOnce({
      status: 200,
      data: {
        success: true,
        modelVersion: "1.0.0-fer2013",
        modelName: "Custom_CNN_Emotion_Recognition",
        predictedExpression: "happy",
        confidence: 0.91,
        uncertain: false,
        confidenceThreshold: 0.45,
        probabilities: { angry: 0.01, disgust: 0.01, fear: 0.01, happy: 0.91, neutral: 0.04, sad: 0.01, surprise: 0.01 },
        faceDetected: true,
        facesCount: 1,
        inferenceLatencyMs: 11.2,
      },
    } as never);
    const javaPostSpy = vi.spyOn(javaClient, "post").mockResolvedValueOnce({
      status: 201,
      data: { id: 99 },
    } as never);

    const csrfRes = await request(app).get("/api/auth/csrf");
    const csrfToken = csrfRes.body.csrfToken;

    const res = await request(app)
      .post("/api/inference/analyze")
      .set("Cookie", [`XSRF-TOKEN=${csrfToken}`, "elyra_access_token=valid-jwt"])
      .set("X-XSRF-TOKEN", csrfToken)
      .send({
        image: "data:image/png;base64," + "A".repeat(40),
        isPreCropped: true,
        sessionId: "11111111-1111-4111-8111-111111111111",
        saveResult: true,
      });

    expect(res.status).toBe(200);
    expect(res.body.predictedExpression).toBe("happy");
    expect(res.body.persistedRecordId).toBe(99);
    expect(javaPostSpy).toHaveBeenCalledTimes(1);
  });

  it("enforces OTP email verification, cooldown rate-limit, and verifies signup cleanly", async () => {
    let capturedOtp = "";
    setOtpMailSenderForTest(async ({ otp }) => {
      capturedOtp = otp;
    });

    const req1 = await request(app)
      .post("/api/auth/register/request-otp")
      .send({
        name: "Maqsood MD",
        email: "verify-test@elyra.ai",
        password: "StrongPassword!2026",
      });

    expect(req1.status).toBe(200);
    expect(req1.body.success).toBe(true);
    expect(capturedOtp).toMatch(/^\d{6}$/);

    // Immediate resend triggers 429 cooldown rate limit
    const reqCooldown = await request(app)
      .post("/api/auth/register/request-otp")
      .send({
        name: "Maqsood MD",
        email: "verify-test@elyra.ai",
        password: "StrongPassword!2026",
      });
    expect(reqCooldown.status).toBe(429);
    expect(reqCooldown.body.error).toBe("OTP_COOLDOWN");

    // Wrong OTP is rejected
    const badVerify = await request(app)
      .post("/api/auth/register/verify-otp")
      .send({
        email: "verify-test@elyra.ai",
        otp: capturedOtp === "000000" ? "111111" : "000000",
      });
    expect(badVerify.status).toBe(400);
    expect(badVerify.body.error).toBe("INVALID_OTP");

    // Valid OTP creates verified account and sets HttpOnly session cookies
    const okVerify = await request(app)
      .post("/api/auth/register/verify-otp")
      .send({
        email: "verify-test@elyra.ai",
        otp: capturedOtp,
      });
    expect(okVerify.status).toBe(201);
    expect(okVerify.body.authenticated).toBe(true);
    expect(okVerify.body.emailVerified).toBe(true);
    expect(okVerify.body.user.email).toBe("verify-test@elyra.ai");

    // Verified user can subsequently log in with password
    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({
        email: "verify-test@elyra.ai",
        password: "StrongPassword!2026",
      });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.authenticated).toBe(true);
  });

  it("validates Avaturn selfie consent, SSRF GLB proxy allowlist, and API reconstruction flow", async () => {
    const statusRes = await request(app).get("/api/avaturn/status");
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.apiConfigured).toBe(false);

    const csrfRes = await request(app).get("/api/auth/csrf");
    const csrfToken = csrfRes.body.csrfToken;
    const cookies = csrfRes.headers["set-cookie"];

    // Missing explicit consent must be rejected
    const noConsent = await request(app)
      .post("/api/avaturn/avatars/selfie")
      .set("Cookie", cookies)
      .set("X-XSRF-TOKEN", csrfToken)
      .send({
        consentGranted: false,
        bodyType: "male",
        imageFrontal: "data:image/jpeg;base64," + "A".repeat(96),
      });
    expect(noConsent.status).toBe(400);
    expect(noConsent.body.error).toBe("CONSENT_OR_INPUT_REQUIRED");

    // SSRF guard rejects non-Avaturn GLB proxy URLs
    const badProxy = await request(app).get("/api/avaturn/proxy-glb?url=http://169.254.169.254/latest");
    expect(badProxy.status).toBe(400);
    expect(badProxy.body.error).toBe("INVALID_AVATURN_GLB_URL");

    // Configured AVATURN_API_KEY orchestrates /users/new -> /avatars/new -> upload -> /sessions/new
    config.avaturnApiKey = "test-avaturn-secret";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "av-user-1" }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ avatar_id: "av-model-9", upload_url: "https://uploads.avaturn.me/u1" }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ url: "https://api.avaturn.me/iframe?s=abc", id: "sess-1" }),
          { status: 200 }
        )
      );
    setAvaturnFetchForTest(fetchMock as unknown as typeof fetch);

    const okSelfie = await request(app)
      .post("/api/avaturn/avatars/selfie")
      .set("Cookie", cookies)
      .set("X-XSRF-TOKEN", csrfToken)
      .send({
        consentGranted: true,
        bodyType: "male",
        imageFrontal: "data:image/jpeg;base64," + Buffer.from("fake-jpeg-bytes-1234567890".repeat(4)).toString("base64"),
      });

    expect(okSelfie.status).toBe(201);
    expect(okSelfie.body.avatarId).toBe("av-model-9");
    expect(okSelfie.body.userId).toBe("av-user-1");
    expect(okSelfie.body.sessionUrl).toBe("https://api.avaturn.me/iframe?s=abc");
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("validates MetaPerson consent, SSRF GLB proxy allowlist, and OAuth/GLB pipeline", async () => {
    const statusRes = await request(app).get("/api/metaperson/status");
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.localPipelineReady).toBe(true);
    expect(statusRes.body.apiConfigured).toBe(false);

    const csrfRes = await request(app).get("/api/auth/csrf");
    const csrfToken = csrfRes.body.csrfToken;
    const cookies = csrfRes.headers["set-cookie"];

    const badProxy = await request(app).get("/api/metaperson/proxy-glb?url=http://localhost:8080/x.glb");
    expect(badProxy.status).toBe(400);

    config.avatarSdkClientId = "mp-client";
    config.avatarSdkClientSecret = "mp-secret";
    const mpFetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "mp-oauth-tok" }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: "mp-avatar-77", status: "Queued" }), { status: 201 })
      );
    setMetapersonFetchForTest(mpFetchMock as unknown as typeof fetch);

    const created = await request(app)
      .post("/api/metaperson/avatars")
      .set("Cookie", cookies)
      .set("X-XSRF-TOKEN", csrfToken)
      .send({
        consentGranted: true,
        photoFrontal: "data:image/jpeg;base64," + "B".repeat(96),
      });
    expect(created.status).toBe(201);
    expect(created.body.avatarCode).toBe("mp-avatar-77");
    expect(mpFetchMock).toHaveBeenCalledTimes(2);
  });

  it("enforces admin RBAC, blocks regular users from admin controls, and allows admin user management + activity audit", async () => {
    let lastOtp = "";
    setOtpMailSenderForTest(async ({ otp }) => {
      lastOtp = otp;
    });

    const extractCookieVal = (cookies: string[] | string | undefined, key: string) => {
      const list = Array.isArray(cookies) ? cookies : cookies ? [cookies] : [];
      for (const c of list) {
        const m = c.match(new RegExp(`^${key}=([^;]+)`));
        if (m) return decodeURIComponent(m[1]);
      }
      return "";
    };

    // 1. Register regular user (ROLE_USER)
    await request(app)
      .post("/api/auth/register/request-otp")
      .send({ name: "Regular User", email: "member@elyra.ai", password: "StrongPassword!2026" });
    const memberVerify = await request(app)
      .post("/api/auth/register/verify-otp")
      .send({ email: "member@elyra.ai", otp: lastOtp });
    expect(memberVerify.status).toBe(201);
    expect(memberVerify.body.user.role).toBe("ROLE_USER");
    const memberCookies = memberVerify.headers["set-cookie"];
    const memberCsrf = extractCookieVal(memberCookies, "XSRF-TOKEN");

    // Regular user cannot access /api/admin/dashboard or /api/model/reload
    const memberDash = await request(app).get("/api/admin/dashboard").set("Cookie", memberCookies);
    expect(memberDash.status).toBe(403);
    expect(memberDash.body.error).toBe("ADMIN_ONLY");

    const memberReload = await request(app)
      .post("/api/model/reload")
      .set("Cookie", memberCookies)
      .set("X-XSRF-TOKEN", memberCsrf)
      .send({});
    expect(memberReload.status).toBe(403);

    // 2. Register configured platform admin email -> automatically assigned ROLE_ADMIN
    await request(app)
      .post("/api/auth/register/request-otp")
      .send({ name: "Admin Owner", email: "elyra.emotionalai@gmail.com", password: "StrongPassword!2026" });
    const adminVerify = await request(app)
      .post("/api/auth/register/verify-otp")
      .send({ email: "elyra.emotionalai@gmail.com", otp: lastOtp });
    expect(adminVerify.status).toBe(201);
    expect(adminVerify.body.user.role).toBe("ROLE_ADMIN");
    const adminCookies = adminVerify.headers["set-cookie"];
    const adminCsrf = extractCookieVal(adminCookies, "XSRF-TOKEN");

    const adminDash = await request(app).get("/api/admin/dashboard").set("Cookie", adminCookies);
    expect(adminDash.status).toBe(200);
    expect(adminDash.body.stats.totalUsers).toBe(2);
    expect(adminDash.body.stats.adminUsers).toBe(1);
    expect(adminDash.body.activities.length).toBeGreaterThanOrEqual(2);

    // 3. Admin suspends member@elyra.ai -> login immediately blocked with 403 ACCOUNT_SUSPENDED
    const memberId = memberVerify.body.user.id;
    const suspendRes = await request(app)
      .patch(`/api/admin/users/${memberId}`)
      .set("Cookie", adminCookies)
      .set("X-XSRF-TOKEN", adminCsrf)
      .send({ isActive: false });
    expect(suspendRes.status).toBe(200);
    expect(suspendRes.body.user.isActive).toBe(false);

    const blockedLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "member@elyra.ai", password: "StrongPassword!2026" });
    expect(blockedLogin.status).toBe(403);
    expect(blockedLogin.body.error).toBe("ACCOUNT_SUSPENDED");
  });
});

