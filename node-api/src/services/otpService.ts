import crypto from "node:crypto";
import nodemailer from "nodemailer";
import { config } from "../config/env.js";
import {
  createVerifiedUserAndClearOtp,
  type DbUserRecord,
  findUserByEmail,
  getOtpChallenge,
  hashPassword,
  incrementOtpAttempts,
  upsertOtpChallenge,
} from "./supabaseDb.js";

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_COOLDOWN_MS = 60 * 1000; // 60 seconds between sends per email
const OTP_WINDOW_MS = 60 * 60 * 1000; // 1 hour window
const MAX_OTPS_PER_WINDOW = 5;
const MAX_VERIFY_ATTEMPTS = 5;

const OTP_HMAC_SECRET =
  process.env.ELYRA_CLOUD_SESSION_SECRET ||
  process.env.ELYRA_AI_INTERNAL_SERVICE_TOKEN ||
  "elyra-otp-signing-secret";

export class OtpServiceError extends Error {
  status: number;
  code: string;
  retryAfterSeconds?: number;

  constructor(status: number, code: string, message: string, retryAfterSeconds?: number) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface EmailSendPayload {
  to: string;
  name: string;
  otp: string;
}

type MailSender = (payload: EmailSendPayload) => Promise<void>;

async function defaultGmailSender({ to, name, otp }: EmailSendPayload): Promise<void> {
  if (!config.smtpUser || !config.smtpPass) {
    throw new OtpServiceError(
      503,
      "SMTP_NOT_CONFIGURED",
      "Email OTP service credentials (SMTP_USER / SMTP_PASS) are not configured on the server."
    );
  }

  const transporter = nodemailer.createTransport({
    host: config.smtpHost,
    port: config.smtpPort,
    secure: config.smtpSecure,
    auth: {
      user: config.smtpUser,
      pass: config.smtpPass,
    },
  });

  await transporter.sendMail({
    from: config.smtpFrom,
    to,
    subject: `${otp} is your EmotiSense verification code`,
    text: `Hello ${name},\n\nYour EmotiSense / ELYRA verification OTP is: ${otp}\n\nThis code expires in 10 minutes. Do not share this code with anyone.\n`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#eef5f0; padding:32px; color:#12261a;">
        <div style="max-width:480px; margin:0 auto; background:#ffffff; border-radius:20px; border:1px solid #d5e5da; padding:28px; box-shadow:0 8px 24px rgba(18,38,26,0.06);">
          <h2 style="margin:0 0 8px; color:#12261a; font-size:20px;">Verify your EmotiSense account</h2>
          <p style="margin:0 0 20px; color:#4b6354; font-size:14px;">Hi ${name}, enter the 6-digit verification code below to complete your registration:</p>
          <div style="background:#e8f2eb; border:1px solid #4d7326; border-radius:14px; padding:16px; text-align:center; font-size:32px; font-weight:700; letter-spacing:8px; color:#12261a; font-family:monospace;">
            ${otp}
          </div>
          <p style="margin:20px 0 0; color:#4b6354; font-size:12px;">This code is valid for <strong>10 minutes</strong> and can be attempted up to 5 times. If you did not request this email, please ignore it.</p>
        </div>
      </div>
    `,
  });
}

let activeMailSender: MailSender = defaultGmailSender;

export function setOtpMailSenderForTest(sender: MailSender | null): void {
  activeMailSender = sender ?? defaultGmailSender;
}

function hashOtp(email: string, otp: string): string {
  return crypto
    .createHmac("sha256", OTP_HMAC_SECRET)
    .update(`${email.trim().toLowerCase()}:${otp.trim()}`)
    .digest("hex");
}

export async function requestSignupOtp(input: {
  name: string;
  email: string;
  password: string;
}): Promise<{
  message: string;
  expiresInSeconds: number;
  cooldownSeconds: number;
}> {
  const cleanEmail = input.email.trim().toLowerCase();
  const cleanName = input.name.trim();

  const existingUser = await findUserByEmail(cleanEmail);
  if (existingUser && existingUser.emailVerified) {
    throw new OtpServiceError(
      409,
      "EMAIL_ALREADY_EXISTS",
      "An account with this email is already registered and verified. Please sign in."
    );
  }

  const now = new Date();
  const existingOtp = await getOtpChallenge(cleanEmail);

  let sentCount = 1;
  let windowStartedAt = now;

  if (existingOtp) {
    const msSinceLastSend = now.getTime() - existingOtp.lastSentAt.getTime();
    if (msSinceLastSend < OTP_COOLDOWN_MS) {
      const waitSec = Math.max(1, Math.ceil((OTP_COOLDOWN_MS - msSinceLastSend) / 1000));
      throw new OtpServiceError(
        429,
        "OTP_COOLDOWN",
        `Please wait ${waitSec}s before requesting another OTP code.`,
        waitSec
      );
    }

    const msSinceWindow = now.getTime() - existingOtp.windowStartedAt.getTime();
    if (msSinceWindow < OTP_WINDOW_MS) {
      if (existingOtp.sentCount >= MAX_OTPS_PER_WINDOW) {
        const waitSec = Math.max(60, Math.ceil((OTP_WINDOW_MS - msSinceWindow) / 1000));
        throw new OtpServiceError(
          429,
          "OTP_HOURLY_LIMIT_EXCEEDED",
          "Maximum 5 OTP requests per hour reached for this email. Please try again later.",
          waitSec
        );
      }
      sentCount = existingOtp.sentCount + 1;
      windowStartedAt = existingOtp.windowStartedAt;
    }
  }

  const otp = String(crypto.randomInt(100_000, 1_000_000));
  const passwordHash = hashPassword(input.password);
  const otpHash = hashOtp(cleanEmail, otp);
  const expiresAt = new Date(now.getTime() + OTP_TTL_MS);

  await upsertOtpChallenge({
    email: cleanEmail,
    name: cleanName,
    passwordHash,
    otpHash,
    expiresAt,
    attempts: 0,
    sentCount,
    windowStartedAt,
    lastSentAt: now,
  });

  await activeMailSender({
    to: cleanEmail,
    name: cleanName,
    otp,
  });

  return {
    message: `Verification OTP sent to ${cleanEmail}.`,
    expiresInSeconds: 600,
    cooldownSeconds: 60,
  };
}

export async function verifySignupOtp(input: {
  email: string;
  otp: string;
}): Promise<DbUserRecord> {
  const cleanEmail = input.email.trim().toLowerCase();
  const cleanOtp = input.otp.trim();

  const record = await getOtpChallenge(cleanEmail);
  if (!record || !record.otpHash) {
    throw new OtpServiceError(
      400,
      "OTP_NOT_FOUND",
      "No active verification code found. Please request a new OTP."
    );
  }

  if (Date.now() > record.expiresAt.getTime()) {
    throw new OtpServiceError(
      400,
      "OTP_EXPIRED",
      "This OTP code has expired. Please request a new code."
    );
  }

  if (record.attempts >= MAX_VERIFY_ATTEMPTS) {
    await incrementOtpAttempts(cleanEmail, true);
    throw new OtpServiceError(
      429,
      "OTP_MAX_ATTEMPTS",
      "Maximum incorrect OTP attempts exceeded. Please wait for cooldown and request a new OTP."
    );
  }

  const suppliedHash = hashOtp(cleanEmail, cleanOtp);
  const a = Buffer.from(record.otpHash, "hex");
  const b = Buffer.from(suppliedHash, "hex");
  const matched = a.length === b.length && crypto.timingSafeEqual(a, b);

  if (!matched) {
    const nextAttempts = record.attempts + 1;
    await incrementOtpAttempts(cleanEmail, nextAttempts >= MAX_VERIFY_ATTEMPTS);
    const remaining = Math.max(0, MAX_VERIFY_ATTEMPTS - nextAttempts);
    if (remaining === 0) {
      throw new OtpServiceError(
        429,
        "OTP_MAX_ATTEMPTS",
        "Maximum incorrect OTP attempts exceeded. Request a new verification code."
      );
    }
    throw new OtpServiceError(
      400,
      "INVALID_OTP",
      `Invalid OTP code. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`
    );
  }

  return createVerifiedUserAndClearOtp(cleanEmail, record.name, record.passwordHash);
}
