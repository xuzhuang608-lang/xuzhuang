import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import { createAdminToken, verifyAdminToken, verifyPassword } from "../lib/adminAuth.js";
import { prisma } from "../lib/prisma.js";

const loginSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1),
});

function getBearerToken(request: FastifyRequest) {
  const header = request.headers.authorization;
  if (!header?.startsWith("Bearer ")) return null;
  return header.slice("Bearer ".length).trim();
}

export function registerAdminAuthRoutes(server: FastifyInstance, config: AppConfig) {
  server.post("/admin/login", async (request, reply) => {
    const input = loginSchema.parse(request.body);

    const admin = await prisma.adminUser.findUnique({
      where: { username: input.username },
      select: {
        id: true,
        username: true,
        passwordHash: true,
        status: true,
      },
    });

    if (!admin || admin.status !== "ACTIVE" || !verifyPassword(input.password, admin.passwordHash)) {
      return reply.status(401).send({
        ok: false,
        message: "账号或密码不正确",
      });
    }

    await prisma.adminUser.update({
      where: { id: admin.id },
      data: { lastLoginAt: new Date() },
    });

    return {
      ok: true,
      token: createAdminToken(
        {
          sub: admin.id,
          username: admin.username,
        },
        config.ADMIN_SESSION_SECRET,
      ),
      admin: {
        id: admin.id,
        username: admin.username,
      },
    };
  });
}

export async function requireAdminAuth(
  request: FastifyRequest,
  reply: FastifyReply,
  config: AppConfig,
) {
  const token = getBearerToken(request);
  const payload = token ? verifyAdminToken(token, config.ADMIN_SESSION_SECRET) : null;

  if (!payload) {
    return reply.status(401).send({
      ok: false,
      message: "请先登录后台",
    });
  }
}
