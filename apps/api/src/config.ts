import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_HOST: z.string().default("127.0.0.1"),
  API_PORT: z.coerce.number().int().positive().default(3001),
  CORS_ORIGINS: z.string().default("http://127.0.0.1:5173,http://localhost:5173"),
  DATABASE_URL: z.string().default("file:../data/xianyu-dev.sqlite"),
  SMS_WEBHOOK_SECRET: z.string().default("replace-me"),
  ADMIN_SESSION_SECRET: z.string().default("replace-admin-session-secret"),
  CODE_WAIT_TIMEOUT_MINUTES: z.coerce.number().int().positive().default(5),
  GET_CODE_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(40),
  SMS_WEBHOOK_DEBUG_LOG: z.coerce.boolean().default(false),
});

export type AppConfig = z.infer<typeof envSchema>;

export function loadConfig(): AppConfig {
  return envSchema.parse(process.env);
}
