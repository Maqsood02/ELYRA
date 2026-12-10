import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, KeyRound, Lock, Mail, ShieldCheck, Sparkles, User } from "lucide-react";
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
          <h1 className="text-2xl font-bold text-[#F5F8F2]">{title}</h1>
          <p className="text-sm text-[#A8B5A5]">{subtitle}</p>
        </div>
        {children}
      </GlassCard>
      <p className="text-center text-xs text-[#A8B5A5] flex items-center justify-center gap-1.5">
        <ShieldCheck className="h-3.5 w-3.5 text-[#829A55]" />
        Protected by Argon2id hashing &amp; HttpOnly session tokens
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
      setError(err instanceof ApiError ? err.message : "Unable to sign in. Please try again or use Demo Mode.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleGuestEnter = async () => {
    await loginAsGuest("Maqsood MD");
    navigate("/app/overview");
  };

  return (
    <AuthShell title="Welcome to EmotiSense" subtitle="Sign in to your Emotional AI workspace">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div role="alert" className="rounded-2xl bg-red-950/60 border border-red-400/35 px-4 py-3 text-xs text-red-100 space-y-2">
            <p>{error}</p>
            <button
              type="button"
              onClick={handleGuestEnter}
              className="text-[#829A55] hover:text-[#B4CF78] underline font-medium block"
            >
              Continue in Demo Mode instead →
            </button>
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="login-email" className="block text-xs font-medium text-[#A8B5A5]">
            Email Address
          </label>
          <div className="relative">
            <Mail className="h-4 w-4 text-[#A8B5A5] absolute left-3.5 top-1/2 -translate-y-1/2" />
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
            <label htmlFor="login-password" className="block text-xs font-medium text-[#A8B5A5]">
              Password
            </label>
            <Link to="/forgot-password" className="text-xs text-[#829A55] hover:text-[#F5F8F2]">
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Lock className="h-4 w-4 text-[#A8B5A5] absolute left-3.5 top-1/2 -translate-y-1/2" />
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

      {/* Guest Demo Mode Quick Entry */}
      <div className="relative py-1">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-white/10" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-[#0b1c12] px-2 text-[#A8B5A5]">Or Quick Test</span>
        </div>
      </div>

      <button
        type="button"
        onClick={handleGuestEnter}
        className="w-full liquid-capsule py-2.5 px-4 text-xs font-semibold text-[#F5F8F2] hover:border-[#829A55] flex items-center justify-center gap-2 bg-[#829A55]/15 border-[#829A55]/40"
      >
        <Sparkles className="h-4 w-4 text-[#829A55]" />
        <span>Instant Guest Access (Demo Mode)</span>
      </button>

      <p className="text-center text-xs text-[#A8B5A5]">
        New to EmotiSense?{" "}
        <Link to="/register" className="text-[#F5F8F2] underline decoration-[#829A55]">
          Create an account
        </Link>
      </p>
    </AuthShell>
  );
};

export const RegisterPage: React.FC = () => {
  const { register, loginAsGuest } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordValid) {
      setError("Please satisfy all password security requirements.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await register(name.trim(), email.trim(), password);
      navigate("/app/overview");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Registration failed. Backend may be offline — you can enter as Guest Demo below."
      );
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
      title="Create Account"
      subtitle="Start analyzing facial expressions with your animated 2D avatar"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div role="alert" className="rounded-2xl bg-red-950/60 border border-red-400/35 px-4 py-3 text-xs text-red-100 space-y-2">
            <p>{error}</p>
            <button
              type="button"
              onClick={handleGuestEnter}
              className="text-[#829A55] hover:text-[#B4CF78] underline font-medium block"
            >
              Continue as Guest (Demo Mode) →
            </button>
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="reg-name" className="block text-xs font-medium text-[#A8B5A5]">
            Full Name
          </label>
          <div className="relative">
            <User className="h-4 w-4 text-[#A8B5A5] absolute left-3.5 top-1/2 -translate-y-1/2" />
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
          <label htmlFor="reg-email" className="block text-xs font-medium text-[#A8B5A5]">
            Email Address
          </label>
          <div className="relative">
            <Mail className="h-4 w-4 text-[#A8B5A5] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="reg-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="maqsoodmd.ac.in@gmail.com"
              className="liquid-input w-full rounded-full pl-10 pr-4 py-2.5 text-sm"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="reg-password" className="block text-xs font-medium text-[#A8B5A5]">
            Password
          </label>
          <div className="relative">
            <Lock className="h-4 w-4 text-[#A8B5A5] absolute left-3.5 top-1/2 -translate-y-1/2" />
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
          <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px] text-[#A8B5A5]">
            <span className={policyChecks.length ? "text-[#829A55]" : ""}>• 10+ characters</span>
            <span className={policyChecks.upper ? "text-[#829A55]" : ""}>• Uppercase letter</span>
            <span className={policyChecks.lower ? "text-[#829A55]" : ""}>• Lowercase letter</span>
            <span className={policyChecks.digit ? "text-[#829A55]" : ""}>• Numeric digit</span>
            <span className={policyChecks.special ? "text-[#829A55]" : ""}>• Special symbol</span>
          </div>
        </div>

        <GlassCapsuleButton
          type="submit"
          disabled={submitting}
          icon={<ArrowRight className="h-4 w-4" />}
          className="w-full py-2.5 mt-2"
        >
          {submitting ? "Creating Account..." : "Create Account"}
        </GlassCapsuleButton>
      </form>

      {/* Guest Demo Mode Quick Entry */}
      <div className="relative py-1">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-white/10" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-[#0b1c12] px-2 text-[#A8B5A5]">Or Quick Test</span>
        </div>
      </div>

      <button
        type="button"
        onClick={handleGuestEnter}
        className="w-full liquid-capsule py-2.5 px-4 text-xs font-semibold text-[#F5F8F2] hover:border-[#829A55] flex items-center justify-center gap-2 bg-[#829A55]/15 border-[#829A55]/40"
      >
        <Sparkles className="h-4 w-4 text-[#829A55]" />
        <span>Instant Guest Access (Demo Mode)</span>
      </button>

      <p className="text-center text-xs text-[#A8B5A5]">
        Already registered?{" "}
        <Link to="/login" className="text-[#F5F8F2] underline decoration-[#829A55]">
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
          <div className="rounded-2xl bg-[#173B25]/80 border border-[#829A55]/45 px-4 py-3 text-xs text-[#F5F8F2]">
            {message}
          </div>
        )}
        {error && (
          <div className="rounded-2xl bg-red-950/60 border border-red-400/35 px-4 py-3 text-xs text-red-100">
            {error}
          </div>
        )}
        <div className="space-y-1.5">
          <label htmlFor="forgot-email" className="block text-xs font-medium text-[#A8B5A5]">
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
      <p className="text-center text-xs text-[#A8B5A5]">
        Remembered password?{" "}
        <Link to="/login" className="text-[#F5F8F2] underline decoration-[#829A55]">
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
          <div className="rounded-2xl bg-red-950/60 border border-red-400/35 px-4 py-3 text-xs text-red-100">
            {error}
          </div>
        )}
        <div className="space-y-1.5">
          <label htmlFor="reset-token" className="block text-xs font-medium text-[#A8B5A5]">
            Reset Token
          </label>
          <div className="relative">
            <KeyRound className="h-4 w-4 text-[#A8B5A5] absolute left-3.5 top-1/2 -translate-y-1/2" />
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
          <label htmlFor="reset-password" className="block text-xs font-medium text-[#A8B5A5]">
            New Password
          </label>
          <div className="relative">
            <Lock className="h-4 w-4 text-[#A8B5A5] absolute left-3.5 top-1/2 -translate-y-1/2" />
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
