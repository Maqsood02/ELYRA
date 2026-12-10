import { createApp } from "./app.js";
import { config } from "./config/env.js";

const app = createApp();

if (!process.env.VERCEL) {
  app.listen(config.port, () => {
    console.log(`[elyra-node-api] Listening on http://localhost:${config.port}`);
  });
}

export default app;
