# ELYRA REST API Documentation

All browser requests flow through the Node.js Integration Gateway (`http://localhost:4000/api`) with `credentials: include` and `X-XSRF-TOKEN` headers on state-changing requests.

## 1. Authentication (`/api/auth`)

- `GET /api/auth/csrf` — Issues `XSRF-TOKEN` cookie and returns `{ csrfToken }`.
- `POST /api/auth/register` — Registers user with Argon2id password hash, creates default `user_settings`, sets HttpOnly `elyra_access_token` & `elyra_refresh_token` cookies.
  - Body: `{ "name": string, "email": string, "password": string }`
- `POST /api/auth/login` — Authenticates credentials with brute-force lockout protection and sets HttpOnly session cookies.
  - Body: `{ "email": string, "password": string }`
- `POST /api/auth/refresh` — Rotates HttpOnly refresh token. Replay of an already-rotated token revokes the entire token family & active session.
- `POST /api/auth/logout` — Revokes active session & refresh token family and clears browser cookies.
- `POST /api/auth/forgot-password` — Generates time-limited SHA-256 hashed password reset token.
- `POST /api/auth/reset-password` — Resets password with Argon2id and revokes all prior sessions.

## 2. User & Preferences (`/api/users`)

- `GET /api/users/me` — Returns authenticated user profile + camera/privacy/notification/theme preferences.
- `PUT /api/users/me` — Updates display name and settings JSON blobs.
- `PUT /api/users/me/password` — Verifies current password and re-hashes new password with Argon2id, invalidating existing sessions.
- `DELETE /api/users/me` — Permanently deletes user account and cascades associated records.

## 3. Live Inference (`/api/inference`)

- `POST /api/inference/analyze` *(Authenticated + Rate-Limited)*
  - Request: `{ "image": "data:image/jpeg;base64,...", "isPreCropped": true, "selectedFaceBox"?: {...}, "sessionId"?: "uuid", "saveResult"?: true }`
  - Response:
    ```json
    {
      "success": true,
      "modelVersion": "1.0.0-fer2013",
      "modelName": "Custom_CNN_Emotion_Recognition",
      "predictedExpression": "happy",
      "confidence": 0.892,
      "uncertain": false,
      "confidenceThreshold": 0.45,
      "probabilities": {
        "angry": 0.01, "disgust": 0.01, "fear": 0.02,
        "happy": 0.892, "neutral": 0.04, "sad": 0.01, "surprise": 0.018
      },
      "faceDetected": true,
      "facesCount": 1,
      "inferenceLatencyMs": 14.3,
      "persistedRecordId": 42
    }
    ```

## 4. Analysis Sessions (`/api/analysis/sessions`)

- `POST /api/analysis/sessions` — Starts a new analysis session owned by the current user.
- `POST /api/analysis/sessions/{id}/results` — Records an individual CNN classification result and updates incremental `expression_statistics`.
- `POST /api/analysis/sessions/{id}/complete` — Marks session completed and records duration.
- `GET /api/analysis/sessions?page=0&size=10` — Paginated sessions for the authenticated user only.
- `GET /api/analysis/sessions/{id}` — Full session summary, statistics, and chronological frame results.
- `DELETE /api/analysis/sessions/{id}` — Deletes owned session and cascades results.

## 5. Insights (`/api/insights`)

- `GET /api/insights/overview` — Aggregated session count, total frames, duration, dominant emotion, mean confidence, latest session.
- `GET /api/insights/distribution?from=YYYY-MM-DD&to=YYYY-MM-DD` — Per-class occurrence counts, shares, and mean confidence.
- `GET /api/insights/trends?from=YYYY-MM-DD&to=YYYY-MM-DD` — Daily historical series and recent sessions.

## 6. Reports (`/api/reports`)

- `POST /api/reports` — Generates structured report JSON + SHA-256 digest for an owned `sessionId`.
- `GET /api/reports?page=0&size=10` — Paginated user reports.
- `GET /api/reports/{id}` — Report detail JSON.
- `GET /api/reports/{id}/export` — Streams formatted `application/pdf` binary with `X-Report-SHA256` integrity header.

## 7. Model Management (`/api/model` & Internal AI Service)

- `GET /api/model/status` — Public sanitized model readiness (`READY`, `WEIGHTS_MISSING`, `INTEGRITY_FAILED`, `AI_SERVICE_OFFLINE`) without internal paths.
- `GET /api/model/version` — Model metadata, input shape `[48,48,1]`, and 7-class mapping.
- **Internal Only (`ai-service:8001`)**:
  - `POST /internal/inference/predict` *(Requires `X-Internal-Service-Token`)*
  - `GET /internal/model/status` *(Requires `X-Internal-Service-Token`)*

