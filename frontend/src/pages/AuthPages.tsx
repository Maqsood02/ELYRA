import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, CheckCircle2, KeyRound, Lock, Mail, RefreshCw, ShieldCheck, Sparkles, User } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { api, ApiError } from "../services/apiClient";
import { EmotiSenseLogo } from "../components/EmotiSenseLogo";
import { GlassCapsuleButton, GlassCard } from "../components/LiquidGlass";

const AuthShell: React.FC<{
  title: string;
  subtitle: string;
  children: React.ReactNode;
}> = ({ title, subtitle, children }) => (
  <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10">
    <div className="w-full max-w-md space-y-6">
      <div className="flex justify-center">
        <Link to="/" className="focus:outline-none">
          <EmotiSenseLogo size={46} subtitle="Emotional AI Platform" />
        </Link>
      </div>
      <GlassCard className="p-7 sm:p-8 space-y-6">
        <div className="space-y-1.5 text-center">
          <h1 className="text-2xl font-bold text-[#12261A]">{title}</h1>
          <p className="text-sm text-[#506658]">{subtitle}</p>
        </div>
        {children}
      </GlassCard>
      <p className="text-center text-xs text-[#506658] flex items-center justify-center gap-1.5">
        <ShieldCheck className="h-3.5 w-3.5 text-[#4D7326]" />
        Protected by Email OTP Verification, Rate Limiting &amp; Supabase Postgres
      </p>
    </div>
  </div>
);

export const LoginPage: React.FC = () => {
  const { login, loginAsGuest } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      navigate("/app/overview");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to sign in. Please check your credentials or use Demo Mode.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleGuestEnter = async () => {
    await loginAsGuest("Maqsood MD");
    navigate("/app/overview");
  };

  return (
    <AuthShell title="Welcome to EmotiSense" subtitle="Sign in with your verified account">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div role="alert" className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-800 space-y-2">
            <p>{error}</p>
            <button
              type="button"
              onClick={handleGuestEnter}
              className="text-[#4D7326] hover:text-[#5C8232] underline font-medium block"
            >
              Continue in Demo Mode instead →
            </button>
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="login-email" className="block text-xs font-medium text-[#506658]">
            Email Address
          </label>
          <div className="relative">
            <Mail className="h-4 w-4 text-[#506658] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@domain.com"
              className="liquid-input w-full rounded-full pl-10 pr-4 py-2.5 text-sm"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="login-password" className="block text-xs font-medium text-[#506658]">
              Password
            </label>
            <Link to="/forgot-password" className="text-xs text-[#4D7326] hover:text-[#12261A]">
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Lock className="h-4 w-4 text-[#506658] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="liquid-input w-full rounded-full pl-10 pr-4 py-2.5 text-sm"
            />
          </div>
        </div>

        <GlassCapsuleButton
          type="submit"
          disabled={submitting}
          icon={<ArrowRight className="h-4 w-4" />}
          className="w-full py-2.5 mt-2"
        >
          {submitting ? "Signing In..." : "Sign In"}
        </GlassCapsuleButton>
      </form>

      <div className="relative py-1">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-[#12261A]/10" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-[#F8FBF9] px-2 text-[#506658] rounded-full">Or Quick Test</span>
        </div>
      </div>

      <button
        type="button"
        onClick={handleGuestEnter}
        className="w-full liquid-capsule py-2.5 px-4 text-xs font-semibold text-[#12261A] hover:border-[#4D7326] flex items-center justify-center gap-2 bg-[#4D7326]/15 border-[#4D7326]/40"
      >
        <Sparkles className="h-4 w-4 text-[#4D7326]" />
        <span>Instant Guest Access (Demo Mode)</span>
      </button>

      <p className="text-center text-xs text-[#506658]">
        New to EmotiSense?{" "}
        <Link to="/register" className="text-[#12261A] underline decoration-[#4D7326]">
          Create an account
        </Link>
      </p>
    </AuthShell>
  );
};

export const RegisterPage: React.FC = () => {
  const { requestRegisterOtp, verifyRegisterOtp, loginAsGuest } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState<"details" | "otp">("details");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [cooldownSec, setCooldownSec] = useState(0);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const policyChecks = {
    length: password.length >= 10,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    digit: /\d/.test(password),
    special: /[^A-Za-z0-9\s]/.test(password),
  };
  const passwordValid = Object.values(policyChecks).every(Boolean);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  const handleRequestOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!passwordValid) {
      setError("Please satisfy all password security requirements.");
      return;
    }
    setError(null);
    setStatusNotice(null);
    setSubmitting(true);
    try {
      const res = await requestRegisterOtp(name.trim(), email.trim(), password);
      setStep("otp");
      setCooldownSec(res.cooldownSeconds || 60);
      setStatusNotice(res.message);
    } catch (err) {
      if (err instanceof ApiError) {
        const retryAfter = (err.details as { retryAfterSeconds?: number } | undefined)?.retryAfterSeconds;
        if (err.status === 429 && typeof retryAfter === "number") {
          setCooldownSec(retryAfter);
        }
        setError(err.message);
      } else {
        setError("Failed to send OTP. Ensure backend is running or continue with Guest Demo below.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(otp.trim())) {
      setError("Please enter the 6-digit numeric OTP code sent to your email.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await verifyRegisterOtp(email.trim(), otp.trim());
      navigate("/app/overview");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "OTP verification failed. Please check the code and retry.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleGuestEnter = async () => {
    await loginAsGuest(name || "Maqsood MD");
    navigate("/app/overview");
  };

  return (
    <AuthShell
      title={step === "details" ? "Create Account" : "Verify Email OTP"}
      subtitle={
        step === "details"
          ? "Create an OTP-verified account stored securely in Supabase"
          : `Enter the 6-digit code sent from elyra.emotionalai@gmail.com to ${email}`
      }
    >
      {step === "details" ? (
        <form onSubmit={handleRequestOtp} className="space-y-4">
          {error && (
            <div role="alert" className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-800 space-y-2">
              <p>{error}</p>
              <button
                type="button"
                onClick={handleGuestEnter}
                className="text-[#4D7326] hover:text-[#5C8232] underline font-medium block"
              >
                Continue as Guest (Demo Mode) →
              </button>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="reg-name" className="block text-xs font-medium text-[#506658]">
              Full Name
            </label>
            <div className="relative">
              <User className="h-4 w-4 text-[#506658] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="reg-name"
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Maqsood MD"
                className="liquid-input w-full rounded-full pl-10 pr-4 py-2.5 text-sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="reg-email" className="block text-xs font-medium text-[#506658]">
              Email Address
            </label>
            <div className="relative">
              <Mail className="h-4 w-4 text-[#506658] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="reg-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@domain.com"
                className="liquid-input w-full rounded-full pl-10 pr-4 py-2.5 text-sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="reg-password" className="block text-xs font-medium text-[#506658]">
              Password
            </label>
            <div className="relative">
              <Lock className="h-4 w-4 text-[#506658] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="reg-password"
                type="password"
                required
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 10 characters"
                className="liquid-input w-full rounded-full pl-10 pr-4 py-2.5 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px] text-[#506658]">
              <span className={policyChecks.length ? "text-[#4D7326] font-medium" : ""}>• 10+ characters</span>
              <span className={policyChecks.upper ? "text-[#4D7326] font-medium" : ""}>• Uppercase letter</span>
              <span className={policyChecks.lower ? "text-[#4D7326] font-medium" : ""}>• Lowercase letter</span>
              <span className={policyChecks.digit ? "text-[#4D7326] font-medium" : ""}>• Numeric digit</span>
              <span className={policyChecks.special ? "text-[#4D7326] font-medium" : ""}>• Special symbol</span>
            </div>
          </div>

          <GlassCapsuleButton
            type="submit"
            disabled={submitting}
            icon={<Mail className="h-4 w-4" />}
            className="w-full py-2.5 mt-2"
          >
            {submitting ? "Sending OTP..." : "Create Account & Send OTP"}
          </GlassCapsuleButton>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="space-y-4">
          {statusNotice && (
            <div className="rounded-2xl bg-[#E7F2E9] border border-[#4D7326]/35 px-4 py-3 text-xs text-[#12261A] flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#4D7326] shrink-0" />
              <span>{statusNotice}</span>
            </div>
          )}

          {error && (
            <div role="alert" className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-800">
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="reg-otp" className="block text-xs font-medium text-[#506658]">
              6-Digit Verification OTP
            </label>
            <div className="relative">
              <KeyRound className="h-4 w-4 text-[#506658] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="reg-otp"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="123456"
                className="liquid-input w-full rounded-full pl-10 pr-4 py-2.5 text-center text-lg font-mono tracking-[0.4em]"
              />
            </div>
            <p className="text-[11px] text-[#506658] text-center">
              Expires in 10 minutes · Max 5 verification attempts
            </p>
          </div>

          <GlassCapsuleButton
            type="submit"
            disabled={submitting || otp.length !== 6}
            icon={<CheckCircle2 className="h-4 w-4" />}
            className="w-full py-2.5"
          >
            {submitting ? "Verifying OTP..." : "Verify OTP & Activate Account"}
          </GlassCapsuleButton>

          <div className="flex items-center justify-between gap-2 pt-1 text-xs">
            <button
              type="button"
              onClick={() => {
                setStep("details");
                setOtp("");
                setError(null);
              }}
              className="text-[#506658] hover:text-[#12261A] inline-flex items-center gap-1"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Edit details
            </button>

            <button
              type="button"
              disabled={cooldownSec > 0 || submitting}
              onClick={() => void handleRequestOtp()}
              className={`inline-flex items-center gap-1 font-medium ${
                cooldownSec > 0 ? "text-[#506658] opacity-60 cursor-not-allowed" : "text-[#4D7326] hover:text-[#12261A]"
              }`}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {cooldownSec > 0 ? `Resend OTP in ${cooldownSec}s` : "Resend OTP"}
            </button>
          </div>
        </form>
      )}

      <div className="relative py-1">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-[#12261A]/10" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-[#F8FBF9] px-2 text-[#506658] rounded-full">Or Quick Test</span>
        </div>
      </div>

      <button
        type="button"
        onClick={handleGuestEnter}
        className="w-full liquid-capsule py-2.5 px-4 text-xs font-semibold text-[#12261A] hover:border-[#4D7326] flex items-center justify-center gap-2 bg-[#4D7326]/15 border-[#4D7326]/40"
      >
        <Sparkles className="h-4 w-4 text-[#4D7326]" />
        <span>Instant Guest Access (Demo Mode)</span>
      </button>

      <p className="text-center text-xs text-[#506658]">
        Already registered?{" "}
        <Link to="/login" className="text-[#12261A] underline decoration-[#4D7326]">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
};

export const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.auth.forgotPassword(email.trim());
      setMessage(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Forgot Password" subtitle="Request a time-limited password reset token">
      <form onSubmit={handleSubmit} className="space-y-4">
        {message && (
          <div className="rounded-2xl bg-[#E7F2E9] border border-[#4D7326]/45 px-4 py-3 text-xs text-[#12261A]">
            {message}
          </div>
        )}
        {error && (
          <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-800">
            {error}
          </div>
        )}
        <div className="space-y-1.5">
          <label htmlFor="forgot-email" className="block text-xs font-medium text-[#506658]">
            Account Email
          </label>
          <input
            id="forgot-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@domain.com"
            className="liquid-input w-full rounded-full px-4 py-2.5 text-sm"
          />
        </div>
        <GlassCapsuleButton type="submit" disabled={busy} className="w-full py-2.5">
          {busy ? "Sending..." : "Send Reset Link"}
        </GlassCapsuleButton>
      </form>
      <p className="text-center text-xs text-[#506658]">
        Remembered password?{" "}
        <Link to="/login" className="text-[#12261A] underline decoration-[#4D7326]">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
};

export const ResetPasswordPage: React.FC = () => {
  const navigate = useNavigate();
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.auth.resetPassword(token.trim(), password);
      navigate("/login");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Password reset failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Set New Password" subtitle="Enter your reset token and new credentials">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-800">
            {error}
          </div>
        )}
        <div className="space-y-1.5">
          <label htmlFor="reset-token" className="block text-xs font-medium text-[#506658]">
            Reset Token
          </label>
          <div className="relative">
            <KeyRound className="h-4 w-4 text-[#506658] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="reset-token"
              type="text"
              required
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Paste token from email"
              className="liquid-input w-full rounded-full pl-10 pr-4 py-2.5 text-sm"
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="reset-password" className="block text-xs font-medium text-[#506658]">
            New Password
          </label>
          <div className="relative">
            <Lock className="h-4 w-4 text-[#506658] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="reset-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 10 characters"
              className="liquid-input w-full rounded-full pl-10 pr-4 py-2.5 text-sm"
            />
          </div>
        </div>
        <GlassCapsuleButton type="submit" disabled={busy} className="w-full py-2.5">
          {busy ? "Updating..." : "Reset Password"}
        </GlassCapsuleButton>
      </form>
    </AuthShell>
  );
};
