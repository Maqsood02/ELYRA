import { Router } from "express";
import { config } from "../config/env.js";
import { inferenceRateLimiter } from "../middleware/security.js";
import { isCloudModeEnabled, verifyCloudToken } from "../services/cloudFallback.js";
import { isSupabaseConfigured, saveSupabaseExpressionResult } from "../services/supabaseDb.js";
import { aiClient, buildJavaAuthHeaders, forwardError, javaClient } from "../services/upstreamClients.js";
import { analyzeFrameSchema, validateBody } from "../validators/schemas.js";

export const inferenceRouter = Router();

inferenceRouter.post(
  "/analyze",
  inferenceRateLimiter,
  validateBody(analyzeFrameSchema),
  async (req, res) => {
    const authHeaders = buildJavaAuthHeaders(req);
    const accessCookie = req.cookies?.[config.accessCookieName];
    const cloudUser = verifyCloudToken(accessCookie);

    if (!authHeaders["Authorization"] && !isCloudModeEnabled() && !cloudUser) {
      res.status(401).json({
        error: "UNAUTHORIZED",
        message: "Sign in to run live CNN facial expression inference.",
      });
      return;
    }

    try {
      const useSupabaseOrCloud = isSupabaseConfigured() || isCloudModeEnabled() || Boolean(cloudUser);

      if (!useSupabaseOrCloud) {
        // Verify active session with Java Spring Boot before dispatching to internal Python AI
        const userCheck = await javaClient.get("/api/users/me", { headers: authHeaders });
        if (userCheck.status !== 200) {
          res.status(401).json({
            error: "UNAUTHORIZED",
            message: "Session expired or invalid.",
          });
          return;
        }
      }

      const { image, isPreCropped, selectedFaceBox, sessionId, saveResult } = req.body;
      const aiResponse = await aiClient.post(
        "/internal/inference/predict",
        {
          image,
          is_pre_cropped: isPreCropped,
          selected_face_box: selectedFaceBox ?? null,
        },
        {
          headers: {
            "X-Internal-Service-Token": config.aiInternalToken,
          },
        }
      );

      if (aiResponse.status !== 200) {
        res.status(aiResponse.status).json(aiResponse.data);
        return;
      }

      const prediction = aiResponse.data;
      let persistedResultId: number | null = null;

      if (sessionId && saveResult && prediction?.success) {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          sessionId
        );
        if (isSupabaseConfigured() && isUuid) {
          persistedResultId = await saveSupabaseExpressionResult(sessionId, {
            expressionClass: prediction.predictedExpression,
            confidence: prediction.confidence,
            uncertain: prediction.uncertain,
            probabilities: prediction.probabilities,
            inferenceLatencyMs: prediction.inferenceLatencyMs,
            modelVersion: prediction.modelVersion,
          });
        } else if (!useSupabaseOrCloud) {
          const persistResp = await javaClient.post(
            `/api/analysis/sessions/${encodeURIComponent(sessionId)}/results`,
            {
              expressionClass: prediction.predictedExpression,
              confidence: prediction.confidence,
              uncertain: prediction.uncertain,
              probabilities: prediction.probabilities,
              inferenceLatencyMs: prediction.inferenceLatencyMs,
              modelVersion: prediction.modelVersion,
            },
            { headers: authHeaders }
          );
          if (persistResp.status >= 200 && persistResp.status < 300) {
            persistedResultId = persistResp.data?.id ?? null;
          }
        }
      }

      res.json({
        ...prediction,
        persistedRecordId: persistedResultId,
      });
    } catch (err) {
      forwardError(res, err, "Inference orchestration failed.");
    }
  }
);
