import { z } from "zod";
import type { NextFunction, Request, Response } from "express";

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(255),
  password: z.string().min(10).max(128),
});

export const verifyOtpSchema = z.object({
  email: z.string().trim().email().max(255),
  otp: z.string().trim().regex(/^\d{6}$/, "OTP must be a 6-digit numeric code."),
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(1).max(128),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email().max(255),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(10).max(512),
  newPassword: z.string().min(10).max(128),
});

export const analyzeFrameSchema = z.object({
  image: z.string().min(16).max(3_000_000),
  isPreCropped: z.boolean().optional().default(false),
  selectedFaceBox: z
    .object({
      x: z.number().min(0).max(1),
      y: z.number().min(0).max(1),
      width: z.number().min(0.001).max(1),
      height: z.number().min(0.001).max(1),
    })
    .optional(),
  sessionId: z.string().trim().min(1).max(128).optional(),
  saveResult: z.boolean().optional().default(true),
});

export function validateBody<T extends z.ZodTypeAny>(schema: T) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "VALIDATION_ERROR",
        message: "Request payload validation failed.",
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }
    req.body = parsed.data;
    next();
  };
}

