import { Router, type NextFunction, type Request, type Response } from "express";
import { config } from "../config/env.js";
import { verifyCloudToken } from "../services/cloudFallback.js";
import {
  deleteUserByAdmin,
  findUserByEmail,
  getAdminDashboardData,
  recordUserActivity,
  updateUserByAdmin,
} from "../services/supabaseDb.js";
import { z } from "zod";
import { validateBody } from "../validators/schemas.js";

export const adminRouter = Router();

interface AdminIdentity {
  id: string;
  name: string;
  email: string;
  role: string;
}

const adminUserPatchSchema = z.object({
  role: z.enum(["ROLE_USER", "ROLE_ADMIN"]).optional(),
  isActive: z.boolean().optional(),
  unlockAccount: z.boolean().optional(),
});

async function requireAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  const tokenUser = verifyCloudToken(req.cookies?.[config.accessCookieName]);
  if (!tokenUser) {
    res.status(401).json({
      error: "UNAUTHORIZED",
      message: "Sign in to access administrator controls.",
    });
    return;
  }

  let effectiveRole = tokenUser.role;
  let effectiveActive = true;
  const dbUser = await findUserByEmail(tokenUser.email);
  if (dbUser) {
    effectiveRole = dbUser.role;
    effectiveActive = dbUser.isActive;
  }

  if (!effectiveActive) {
    res.status(403).json({
      error: "ACCOUNT_SUSPENDED",
      message: "This account has been suspended by an administrator.",
    });
    return;
  }

  if (effectiveRole !== "ROLE_ADMIN") {
    res.status(403).json({
      error: "ADMIN_ONLY",
      message: "Administrator privileges are required for this action.",
    });
    return;
  }

  res.locals.adminUser = {
    id: dbUser?.id || tokenUser.id,
    name: dbUser?.name || tokenUser.name,
    email: dbUser?.email || tokenUser.email,
    role: effectiveRole,
  } satisfies AdminIdentity;
  next();
}

adminRouter.use((req, res, next) => {
  void requireAdmin(req, res, next);
});

adminRouter.get("/dashboard", async (_req, res) => {
  try {
    const data = await getAdminDashboardData();
    res.json(data);
  } catch (err) {
    res.status(500).json({
      error: "ADMIN_DASHBOARD_ERROR",
      message: err instanceof Error ? err.message : "Failed to load admin dashboard metrics.",
    });
  }
});

adminRouter.patch("/users/:id", validateBody(adminUserPatchSchema), async (req, res) => {
  const adminUser = res.locals.adminUser as AdminIdentity;
  const targetUserId = String(req.params.id || "");
  try {
    const updated = await updateUserByAdmin(targetUserId, adminUser.id, req.body);
    if (!updated) {
      res.status(404).json({ error: "USER_NOT_FOUND", message: "User account not found." });
      return;
    }
    await recordUserActivity({
      userId: adminUser.id,
      userEmail: adminUser.email,
      userName: adminUser.name,
      eventType: "ADMIN_USER_UPDATE",
      summary: `Updated ${updated.email} (role=${updated.role}, active=${updated.isActive})`,
    });
    res.json({ success: true, user: updated });
  } catch (err) {
    if (err instanceof Error && err.message === "SELF_MODIFICATION_FORBIDDEN") {
      res.status(400).json({
        error: "SELF_MODIFICATION_FORBIDDEN",
        message: "Administrators cannot demote or suspend their own active account.",
      });
      return;
    }
    res.status(500).json({
      error: "ADMIN_UPDATE_FAILED",
      message: err instanceof Error ? err.message : "Failed to update user account.",
    });
  }
});

adminRouter.delete("/users/:id", async (req, res) => {
  const adminUser = res.locals.adminUser as AdminIdentity;
  const targetUserId = String(req.params.id || "");
  try {
    const deleted = await deleteUserByAdmin(targetUserId, adminUser.id);
    if (!deleted) {
      res.status(404).json({ error: "USER_NOT_FOUND", message: "User account not found." });
      return;
    }
    await recordUserActivity({
      userId: adminUser.id,
      userEmail: adminUser.email,
      userName: adminUser.name,
      eventType: "ADMIN_USER_DELETE",
      summary: `Removed user account ${deleted.email}`,
    });
    res.json({ success: true });
  } catch (err) {
    if (err instanceof Error && err.message === "SELF_MODIFICATION_FORBIDDEN") {
      res.status(400).json({
        error: "SELF_MODIFICATION_FORBIDDEN",
        message: "Administrators cannot delete their own active account.",
      });
      return;
    }
    res.status(500).json({
      error: "ADMIN_DELETE_FAILED",
      message: err instanceof Error ? err.message : "Failed to remove user account.",
    });
  }
});
