import express from "express";
import { createApp } from "./app.js";
import { config } from "./config/env.js";

const app: express.Express = createApp();

if (!process.env.VERCEL) {
  app.listen(config.port, () => {
    console.log(`[elyra-node-api] Listening on http://localhost:${config.port}`);
  });
}

export default app;
