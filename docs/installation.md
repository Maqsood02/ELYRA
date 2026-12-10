# ELYRA Installation & Deployment Guide

## 1. Prerequisites

- **Trained CNN Model Weights** (exported from your `Emotion_Recognition_CNN (1).ipynb` notebook):
  Place one of the following files into `ai-service/model/`:
  - `emotion_custom_cnn.keras` *(preferred)*
  - `emotion_custom_cnn.h5`
  - `emotion_custom_cnn.weights.h5`
  - `emotion_custom_cnn_weights.npz`
- **Local Development Runtimes** (if running without Docker):
  - Node.js `20+` / `22+`
  - Java `21+` & Maven `3.9+`
  - Python `3.10`–`3.12` (recommended for TensorFlow 2.16–2.21 & MediaPipe wheels)
  - PostgreSQL `16`
- **Containerized Deployment**: Docker Desktop / Docker Compose v2

## 2. Step 1 — Configure Model & SHA-256 Checksum

Copy your exported `emotion_custom_cnn.keras` into `ai-service/model/`, then generate and pin its SHA-256 digest:

```powershell
(Get-FileHash .\ai-service\model\emotion_custom_cnn.keras -Algorithm SHA256).Hash.ToLower() | Out-File -Encoding ascii -NoNewline .\ai-service\model\model_checksum.sha256
```

Verify the model independently before launching the stack:

```powershell
python ai-service/scripts/verify_model.py
```

## 3. Step 2 — Configure Environment

```powershell
Copy-Item .env.example .env
```

Edit `.env` and replace all placeholder secrets (`POSTGRES_PASSWORD`, `ELYRA_JWT_SECRET`, `ELYRA_AI_INTERNAL_SERVICE_TOKEN`).

## 4. Option A — Run Full Stack with Docker Compose (Recommended)

```powershell
docker compose up --build -d
```

- Web App (Nginx + React): `http://localhost`
- Node.js API Gateway: `http://localhost:4000`
- PostgreSQL, Java Spring Boot (`8085`), and Python AI (`8001`) remain isolated on the internal bridge network.

## 5. Option B — Local Development Startup (Service by Service)

> **Shortcut:** On Windows, run `.\start-elyra.ps1` from the repository root to launch all 4 local services in separate terminals automatically (using the `local` H2-PostgreSQL compatibility profile if PostgreSQL 16 is not yet running on port `5432`).

1. **PostgreSQL**: Start PostgreSQL 16 and create database `elyra` with user `elyra_app`. Flyway applies `V1` and `V2` automatically on Java startup. (Or start Java with `-Dspring-boot.run.profiles=local` for local H2 PostgreSQL-mode storage.)
2. **Python AI Inference Service**:
   ```powershell
   cd ai-service
   python -m uvicorn main:app --host 127.0.0.1 --port 8001
   ```
   *(For full TensorFlow + MediaPipe inference, use Python `3.10`–`3.12` or Docker with `pip install -r requirements.txt`.)*
3. **Java Spring Boot Backend**:
   ```powershell
   cd java-backend
   mvn spring-boot:run
   ```
4. **Node.js Integration Gateway**:
   ```powershell
   cd node-api
   npm install
   npm run dev
   ```
5. **React Frontend**:
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
   Open `http://localhost:5173`.

## 6. Production HTTPS Guidance

Terminate TLS `1.2/1.3` at a reverse proxy (Nginx / Caddy / Cloud Load Balancer) in front of the `frontend` and `node-api` services, set `NODE_ENV=production` so cookies receive the `Secure` attribute, and configure `ELYRA_ALLOWED_ORIGINS` to your exact HTTPS origin.

