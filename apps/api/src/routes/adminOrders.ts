import type { FastifyInstance } from "fastify";
import { maskSmsCode } from "@xianyu/shared";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import type { AppConfig } from "../config.js";
import { encryptText, hashValue } from "../lib/crypto.js";

const listOrdersQuerySchema = z.object({
  status: z
    .enum([
      "CREATED",
      "PHONE_ASSIGNED",
      "WAITING_CODE",
      "IN_USE",
      "EXPIRED",
      "MANUAL_REQUIRED",
      "CLOSED",
      "BLACKLISTED",
    ])
    .optional(),
  limit: z.coerce.number().int().positive().max(100).default(50),
});

const orderParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
});

const updateOrderActionSchema = z.object({
  action: z.enum(["ALLOW_RETRY", "CLOSE", "BLACKLIST"]),
  reason: z.string().trim().max(200).optional(),
});

const manualSmsCodeSchema = z.object({
  orderNo: z.string().trim().regex(/^\d{18,20}$/),
  code: z.string().trim().regex(/^\d{4,8}$/),
  reason: z.string().trim().max(200).optional(),
});

function toOrderView(order: {
  id: number;
  orderNo: string;
  status: string;
  spec: {
    code: string;
    name: string;
    durationMinutes: number;
  };
  phone?: {
    phoneMasked: string;
    status: string;
  } | null;
  phoneRetryCount: number;
  manualFlag: boolean;
  blacklistedFlag: boolean;
  codeSuccessAt: Date | null;
  useExpireAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: order.id,
    orderNo: order.orderNo,
    status: order.status,
    spec: order.spec,
    phoneMasked: order.phone?.phoneMasked ?? null,
    phoneStatus: order.phone?.status ?? null,
    phoneRetryCount: order.phoneRetryCount,
    manualFlag: order.manualFlag,
    blacklistedFlag: order.blacklistedFlag,
    codeSuccessAt: order.codeSuccessAt,
    useExpireAt: order.useExpireAt,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}

export function registerAdminOrderRoutes(server: FastifyInstance, config: AppConfig) {
  server.get("/admin/orders", async (request) => {
    const query = listOrdersQuerySchema.parse(request.query);

    const orders = await prisma.pickupOrder.findMany({
      where: query.status ? { status: query.status } : undefined,
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: query.limit,
      include: {
        spec: {
          select: {
            code: true,
            name: true,
            durationMinutes: true,
          },
        },
        phone: {
          select: {
            phoneMasked: true,
            status: true,
          },
        },
      },
    });

    const metrics = await prisma.pickupOrder.groupBy({
      by: ["status"],
      _count: {
        status: true,
      },
    });

    return {
      ok: true,
      metrics: metrics.map((item) => ({
        status: item.status,
        count: item._count.status,
      })),
      orders: orders.map(toOrderView),
    };
  });

  server.post("/admin/orders/:id/action", async (request, reply) => {
    const params = orderParamsSchema.parse(request.params);
    const input = updateOrderActionSchema.parse(request.body);
    const now = new Date();

    const result = await prisma.$transaction(async (tx) => {
      const order = await tx.pickupOrder.findUnique({
        where: { id: params.id },
        include: {
          spec: true,
          phone: {
            select: {
              phoneMasked: true,
              status: true,
            },
          },
        },
      });

      if (!order) {
        return {
          statusCode: 404,
          body: {
            ok: false,
            message: "订单不存在",
          },
        };
      }

      if (order.phoneId && order.phone) {
        const cooldownMinutes =
          input.action === "ALLOW_RETRY"
            ? order.spec.shortCooldownMinutes
            : order.spec.normalCooldownMinutes;
        const nextPhoneStatus = input.action === "ALLOW_RETRY" ? "SHORT_COOLDOWN" : "COOLDOWN";

        await tx.memberPhone.update({
          where: { id: order.phoneId },
          data: {
            status: nextPhoneStatus,
            currentOrderNo: null,
            cooldownUntil: new Date(now.getTime() + cooldownMinutes * 60 * 1000),
          },
        });

        await tx.phoneStatusLog.create({
          data: {
            phoneId: order.phoneId,
            orderId: order.id,
            fromStatus: order.phone.status,
            toStatus: nextPhoneStatus,
            reason: input.reason || `后台订单操作：${input.action}`,
            operator: "admin",
          },
        });
      }

      const nextOrderData =
        input.action === "ALLOW_RETRY"
          ? {
              status: "CREATED" as const,
              phoneId: null,
              phoneRetryCount: 0,
              codeSuccessAt: null,
              useExpireAt: null,
              manualFlag: false,
              blacklistedFlag: false,
            }
          : input.action === "BLACKLIST"
            ? {
                status: "BLACKLISTED" as const,
                phoneId: null,
                manualFlag: true,
                blacklistedFlag: true,
              }
            : {
                status: "CLOSED" as const,
                phoneId: null,
              };

      const updated = await tx.pickupOrder.update({
        where: { id: order.id },
        data: nextOrderData,
        include: {
          spec: {
            select: {
              code: true,
              name: true,
              durationMinutes: true,
            },
          },
          phone: {
            select: {
              phoneMasked: true,
              status: true,
            },
          },
        },
      });

      await tx.pickupAccessLog.create({
        data: {
          orderNo: order.orderNo,
          orderId: order.id,
          action: "ADMIN_ACTION",
          result: "SUCCESS",
          message: input.reason || `后台订单操作：${input.action}`,
        },
      });

      await tx.adminOperationLog.create({
        data: {
          targetType: "pickup_order",
          targetId: String(order.id),
          action: input.action,
          reason: input.reason,
        },
      });

      return {
        statusCode: 200,
        body: {
          ok: true,
          order: toOrderView(updated),
        },
      };
    });

    return reply.status(result.statusCode).send(result.body);
  });

  server.post("/admin/sms-codes/manual", async (request, reply) => {
    const input = manualSmsCodeSchema.parse(request.body);
    const now = new Date();
    const expireAt = new Date(now.getTime() + 5 * 60 * 1000);

    const result = await prisma.$transaction(async (tx) => {
      const order = await tx.pickupOrder.findUnique({
        where: { orderNo: input.orderNo },
        include: {
          spec: true,
          phone: {
            select: {
              id: true,
              phoneMasked: true,
              status: true,
            },
          },
        },
      });

      if (!order) {
        return {
          statusCode: 404,
          body: {
            ok: false,
            message: "订单不存在",
          },
        };
      }

      if (order.status !== "WAITING_CODE" || !order.phoneId || !order.phone) {
        return {
          statusCode: 409,
          body: {
            ok: false,
            message: "该订单当前不在等待验证码状态，不能手动补码",
          },
        };
      }

      const smsCode = await tx.smsCodeRecord.create({
        data: {
          phoneId: order.phoneId,
          orderId: order.id,
          codeHash: hashValue(input.code),
          codeCipher: encryptText(input.code, config.SMS_WEBHOOK_SECRET),
          codeMasked: maskSmsCode(input.code),
          contentHash: null,
          receivedAt: now,
          expireAt,
          status: "MATCHED",
          source: "admin-manual",
        },
        select: {
          id: true,
          orderId: true,
          status: true,
          codeMasked: true,
          receivedAt: true,
          expireAt: true,
        },
      });

      await tx.pickupAccessLog.create({
        data: {
          orderNo: order.orderNo,
          orderId: order.id,
          action: "ADMIN_ACTION",
          result: "SUCCESS",
          message: input.reason || "后台手动补验证码",
        },
      });

      await tx.adminOperationLog.create({
        data: {
          targetType: "pickup_order",
          targetId: String(order.id),
          action: "MANUAL_SMS_CODE",
          reason: input.reason,
        },
      });

      return {
        statusCode: 201,
        body: {
          ok: true,
          smsCode,
          order: toOrderView(order),
        },
      };
    });

    return reply.status(result.statusCode).send(result.body);
  });
}
