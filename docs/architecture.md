# ELYRA System Architecture

## 1. Layered Overview

```
React 18 + Three.js + MediaPipe Frontend (Port 5173 / 80)
        │  HTTPS / HttpOnly Cookies + X-XSRF-TOKEN
        ▼
Node.js + Express + TypeScript Integration Layer (Port 4000)
        ├─── Auth / Business / DB Proxy ───▶ Java 21 Spring Boot Backend (Port 8085)
        │                                            │
        │                                            ▼
        │                                    PostgreSQL 16 (Flyway Migrations)
        │
        └─── Protected Internal Token ─────▶ Python AI Inference Service (Port 8001)
             (X-Internal-Service-Token)              │
                                                     ▼
                                     Custom_CNN_Emotion_Recognition
                                     (SHA-256 Verified Model Artifact)
```

## 2. Service Responsibilities

| Service | Responsibilities |
|---|---|
| **Frontend (`frontend/`)** | Liquid Glass UI, explicit webcam consent, MediaPipe FaceLandmarker overlay & multi-face tracking, face crop capture, Three.js morph-target 3D AR Avatar, Recharts analytics, history & PDF report UI. |
| **Node.js Gateway (`node-api/`)** | BFF HttpOnly cookie wrapper for JWT & refresh tokens, CSRF validation, Zod payload validation, Helmet security headers, tiered rate limiting, AI inference orchestration (`POST /api/inference/analyze`), binary PDF streaming. Never duplicates Java business logic. |
| **Java Backend (`java-backend/`)** | Spring Security authentication, Argon2id password hashing, rotating refresh tokens with reuse revocation, session management, user/settings management, analysis sessions, insights aggregation, OpenPDF report generation, audit logging, Flyway migrations. |
| **Python AI Service (`ai-service/`)** | Loads `Custom_CNN_Emotion_Recognition` once at startup after SHA-256 checksum verification, runs MediaPipe/OpenCV face detection fallback, applies exact `48x48` grayscale `float32 / 255.0` preprocessing, and returns 7-class probabilities & latency. |
| **PostgreSQL (`database/`)** | Normalized 12-table relational store (`roles`, `users`, `user_sessions`, `refresh_tokens`, `password_reset_tokens`, `analysis_sessions`, `expression_results`, `expression_statistics`, `reports`, `user_settings`, `audit_logs`, `model_versions`). |

## 3. Data Flow During Live Facial Analysis

1. Browser checks `GET /api/model/status` before live capture.
2. User grants explicit webcam consent and starts camera.
3. `requestAnimationFrame` renders MediaPipe landmarks onto an aspect-ratio-aligned `<canvas>`.
4. On each inference interval (default `450ms`–`550ms`), only the selected face ROI is cropped and sent via `POST /api/inference/analyze`.
5. Node.js verifies active session with Java Spring Boot, then forwards the crop to Python `POST /internal/inference/predict` with `X-Internal-Service-Token`.
6. Python applies exact notebook preprocessing, executes `Custom_CNN_Emotion_Recognition`, flags `uncertain` if max probability `< 0.45`, and returns JSON.
7. If session recording is enabled, Node.js persists the numerical probabilities (never raw webcam images) via Java `POST /api/analysis/sessions/{id}/results`.
8. Frontend smoothly drives the Three.js 3D AR Avatar using the CNN probability vector.

