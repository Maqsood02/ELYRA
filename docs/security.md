# ELYRA Defense-in-Depth Security Architecture

## 1. Password Security (Argon2id)
- Implemented in Java Spring Security using `Argon2PasswordEncoder(16, 32, 1, 65536, 3)` backed by BouncyCastle (`bcprov-jdk18on`).
- Every password receives a unique 16-byte cryptographic salt (`$argon2id$...`).
- Enforces minimum 10-character complexity policy (uppercase, lowercase, numeric, special character).
- Plain SHA-256 is **never** used for password hashing.

## 2. Token & Session Security
- **HttpOnly BFF Cookies**: Node.js stores JWT access tokens (`15 min`) and opaque refresh tokens (`7 days`) in `HttpOnly`, `SameSite=Lax` (`Secure` in production) cookies. Browser JavaScript cannot read auth tokens from `localStorage` or `document.cookie`.
- **Refresh Token Rotation & Reuse Detection**: Opaque refresh tokens are hashed with SHA-256 before persistence in PostgreSQL (`refresh_tokens.token_hash`). Replaying a previously rotated token immediately revokes the entire token family and invalidates the active `user_sessions` record, terminating access tokens bound to that `sid` claim.
- **CSRF Protection**: State-changing calls require an `X-XSRF-TOKEN` header validated in constant time (`crypto.timingSafeEqual`) against the `XSRF-TOKEN` cookie.
- **Brute-Force Lockout**: 5 consecutive failed logins trigger a temporary 15-minute account lock, logged to `audit_logs`.

## 3. SHA-256 Integrity Verification
- **CNN Model Artifact**: `ai-service` verifies the trained model file's SHA-256 checksum on startup (`ELYRA_AI_EXPECTED_MODEL_SHA256` or `ai-service/model/model_checksum.sha256`). If mismatched, inference refuses to start (`INTEGRITY_FAILED`).
- **Exported Reports**: Every generated report & PDF binary computes a SHA-256 digest stored in `reports.sha256_checksum` and returned in the `X-Report-SHA256` download header.

## 4. Internal AI Service Isolation
- `ai-service` exposes no public Swagger/OpenAPI docs (`docs_url=None`, `openapi_url=None`) and sits on the private `elyra-internal` Docker bridge network.
- All inference calls require constant-time verification of `X-Internal-Service-Token`.
- Incoming image payloads are size-capped (`2 MB`), base64-validated, MIME-checked (`JPEG`, `PNG`, `WEBP`), dimension-bounded (`24px`–`2048px`), and decoded cleanly through Pillow before TensorFlow sees any pixels.

## 5. Database & Privacy Controls
- Parameterized JPA/Hibernate queries + Flyway migrations eliminate SQL injection.
- Every query for sessions, results, insights, and reports strictly scopes by authenticated `user_id` (`findByIdAndUserId`), preventing cross-user IDOR access.
- Webcam capture requires explicit UI consent, crops locally around the detected face, and never persists raw image frames to disk or database by default.

