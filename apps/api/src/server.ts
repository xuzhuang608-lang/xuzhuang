import cors from "@fastify/cors";
import Fastify from "fastify";
import { PRODUCT_SPECS } from "@xianyu/shared";
import type { AppConfig } from "./config.js";
import { registerAdminAuthRoutes, requireAdminAuth } from "./routes/adminAuth.js";
import {
  registerAdminMaintenanceRoutes,
  startMaintenanceScheduler,
} from "./routes/adminMaintenance.js";
import { registerAdminLogRoutes } from "./routes/adminLogs.js";
import { registerAdminOrderRoutes } from "./routes/adminOrders.js";
import { registerAdminPhoneRoutes } from "./routes/adminPhones.js";
import { registerPickupRoutes } from "./routes/pickup.js";
import { registerSmsWebhookRoutes } from "./routes/smsWebhook.js";

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "请求处理失败";
}

function getStatusCode(error: unknown) {
  if (typeof error !== "object" || error === null || !("statusCode" in error)) {
    return 500;
  }

  const statusCode = Number(error.statusCode);
  return Number.isInteger(statusCode) && statusCode >= 400 ? statusCode : 500;
}

export function buildServer(config: AppConfig) {
  const server = Fastify({
    logger: {
      level: config.NODE_ENV === "development" ? "info" : "warn",
    },
  });

  const corsOrigins = config.CORS_ORIGINS.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  server.register(cors, {
    origin: corsOrigins,
    allowedHeaders: ["Content-Type", "Authorization"],
  });

  server.addContentTypeParser("text/plain", { parseAs: "string" }, (_request, body, done) => {
    done(null, body);
  });

  server.addContentTypeParser(
    "application/x-www-form-urlencoded",
    { parseAs: "string" },
    (_request, body, done) => {
      done(null, body);
    },
  );

  server.get("/health", async () => ({
    ok: true,
    service: "xianyu-auto-delivery-api",
    env: config.NODE_ENV,
    productSpecCount: PRODUCT_SPECS.length,
    time: new Date().toISOString(),
  }));

  registerAdminAuthRoutes(server, config);
  server.addHook("preHandler", async (request, reply) => {
    if (
      request.method !== "OPTIONS" &&
      request.url.startsWith("/admin/") &&
      !request.url.startsWith("/admin/login")
    ) {
      return requireAdminAuth(request, reply, config);
    }
  });

  registerAdminOrderRoutes(server, config);
  registerAdminLogRoutes(server);
  registerAdminMaintenanceRoutes(server);
  registerAdminPhoneRoutes(server, config);
  registerPickupRoutes(server, config);
  registerSmsWebhookRoutes(server, config);
  startMaintenanceScheduler(server);

  server.setErrorHandler((error, request, reply) => {
    request.log.error(error);

    const statusCode = getStatusCode(error);
    const message = statusCode >= 500 ? "服务暂时不可用" : getErrorMessage(error);

    reply.status(statusCode).send({
      ok: false,
      message,
    });
  });

  return server;
}
