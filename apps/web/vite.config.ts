import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function loadRootEnv() {
  const envPath = resolve(__dirname, "../../.env");
  const values: Record<string, string> = {};

  try {
    const content = readFileSync(envPath, "utf8");
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;

      const [key, ...valueParts] = trimmed.split("=");
      values[key] = valueParts.join("=").replace(/^"|"$/g, "");
    }
  } catch {
    // Root .env is optional in deployed environments.
  }

  return values;
}

const rootEnv = loadRootEnv();

export default defineConfig({
  envDir: resolve(__dirname, "../.."),
  plugins: [react()],
  server: {
    host: rootEnv.WEB_HOST || "0.0.0.0",
    port: Number(rootEnv.WEB_PORT || 5173),
  },
  preview: {
    host: rootEnv.WEB_HOST || "0.0.0.0",
    port: Number(rootEnv.WEB_PREVIEW_PORT || 4173),
  },
});
