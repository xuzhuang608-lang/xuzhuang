import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";

const listAccessLogsQuerySchema = z.object({
  orderNo: z.string().trim().optional(),
  action: z
    .enum(["VALIDATE_ORDER", "GET_PHONE", "GET_CODE", "VIEW_STATUS", "ADMIN_ACTION"])
    .optional(),
  result: z.enum(["SUCCESS", "FAILED", "LIMITED", "MANUAL_REQUIRED"]).optional(),
  abnormalOnly: z.coerce.boolean().default(false),
  limit: z.coerce.number().int().positive().max(200).default(80),
});

export function registerAdminLogRoutes(server: FastifyInstance) {
  server.get("/admin/access-logs", async (request) => {
    const query = listAccessLogsQuerySchema.parse(request.query);

    const logs = await prisma.pickupAccessLog.findMany({
      where: {
        ...(query.orderNo ? { orderNo: { contains: query.orderNo } } : {}),
        ...(query.action ? { action: query.action } : {}),
        ...(query.result
          ? { result: query.result }
          : query.abnormalOnly
            ? { result: { in: ["FAILED", "LIMITED", "MANUAL_REQUIRED"] } }
            : {}),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: query.limit,
      select: {
        id: true,
        orderNo: true,
        action: true,
        result: true,
        message: true,
        createdAt: true,
        order: {
          select: {
            id: true,
            status: true,
            phone: {
              select: {
                phoneMasked: true,
              },
            },
          },
        },
      },
    });

    const metrics = await prisma.pickupAccessLog.groupBy({
      by: ["result"],
      _count: {
        result: true,
      },
    });

    return {
      ok: true,
      metrics: metrics.map((item) => ({
        result: item.result,
        count: item._count.result,
      })),
      logs: logs.map((item) => ({
        id: item.id,
        orderNo: item.orderNo,
        action: item.action,
        result: item.result,
        message: item.message,
        createdAt: item.createdAt,
        orderId: item.order?.id ?? null,
        orderStatus: item.order?.status ?? null,
        phoneMasked: item.order?.phone?.phoneMasked ?? null,
      })),
    };
  });
}
