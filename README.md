# ELYRA — AI-Based Human Emotion Recognition with Augmented Reality Avatar

ELYRA is a full-stack AI facial expression recognition and 3D Augmented Reality avatar platform built with **React + TypeScript + Three.js + MediaPipe**, **Node.js (Express)**, **Java 21 (Spring Boot + Spring Security)**, **Python (FastAPI + TensorFlow/Keras + OpenCV + MediaPipe)**, and **PostgreSQL**, styled with an Apple-inspired botanical **Liquid Glass** design system.

## Core Capabilities

- **Existing Trained CNN Integration**: Built strictly around `Custom_CNN_Emotion_Recognition` from `Emotion_Recognition_CNN (1).ipynb` (`48×48×1` grayscale `[0.0, 1.0]`, 7 emotion classes: `angry`, `disgust`, `fear`, `happy`, `neutral`, `sad`, `surprise`, `61.28%` test accuracy on FER-2013).
- **Real-Time Face Tracking**: MediaPipe FaceLandmarker + OpenCV face localization, multi-face selection, and aspect-ratio-safe mirrored overlay.
- **Interactive 3D AR Avatar**: Three.js ARKit-rigged Male (`elyra-avatar-male.glb`) and Female (`elyra-avatar-female.glb`) 3D avatars with facial landmark calibration scan, damped morph targets, OrbitControls, and RoomEnvironment IBL lighting.
- **Analytics & PDF Reports**: Real PostgreSQL-backed overview metrics, Recharts distribution/trend charts, paginated analysis history, and SHA-256 fingerprinted PDF report exports.
- **Defense-in-Depth Security**: Argon2id password hashing, HttpOnly cookie BFF, rotating refresh tokens with reuse detection, CSRF double-submit verification, SHA-256 model integrity checks, and isolated internal AI service auth.

## Project Structure

- `frontend/` — React, Vite, Tailwind CSS, Framer Motion, Three.js, Recharts, MediaPipe
- `node-api/` — Express TypeScript API gateway & inference orchestrator
- `java-backend/` — Java 21 Spring Boot REST API, Spring Security, JPA, Flyway, OpenPDF
- `ai-service/` — Python FastAPI internal CNN inference & preprocessing service
- `database/` — PostgreSQL schema & Flyway SQL migrations
- `docker/` & `docker-compose.yml` — Multi-service container deployment
- `docs/` — Architecture, API, Model, Security, and Installation documentation

## Important: Trained CNN Weights Integration

Place your exported model artifact (`emotion_custom_cnn.keras`, `.h5`, `.weights.h5`, or `_weights.npz`) from `Emotion_Recognition_CNN (1).ipynb` into `ai-service/model/`. See [ai-service/model/README.md](ai-service/model/README.md) and [docs/installation.md](docs/installation.md) for verification and startup commands.

