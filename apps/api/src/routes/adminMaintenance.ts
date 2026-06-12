import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";

export async function runMaintenance() {
  const now = new Date();
  let expiredOrders = 0;
  let releasedPhones = 0;

  const orders = await prisma.pickupOrder.findMany({
    where: {
      status: "IN_USE",
      useExpireAt: {
        lte: now,
      },
    },
    include: {
      spec: true,
      phone: {
        select: {
          id: true,
          status: true,
        },
      },
    },
  });

  for (const order of orders) {
    await prisma.$transaction(async (tx) => {
      await tx.pickupOrder.update({
        where: { id: order.id },
        data: {
          status: "EXPIRED",
        },
      });

      if (order.phoneId && order.phone) {
        const cooldownUntil = new Date(
          now.getTime() + order.spec.normalCooldownMinutes * 60 * 1000,
        );

        await tx.memberPhone.update({
          where: { id: order.phoneId },
          data: {
            status: "COOLDOWN",
            currentOrderNo: null,
            cooldownUntil,
          },
        });

        await tx.phoneStatusLog.create({
          data: {
            phoneId: order.phoneId,
            orderId: order.id,
            fromStatus: order.phone.status,
            toStatus: "COOLDOWN",
            reason: "订单使用到期",
            operator: "system",
          },
        });
      }

      await tx.pickupAccessLog.create({
        data: {
          orderNo: order.orderNo,
          orderId: order.id,
          action: "ADMIN_ACTION",
          result: "SUCCESS",
          message: "系统自动处理到期订单",
        },
      });
    });

    expiredOrders += 1;
  }

  const cooldownPhones = await prisma.memberPhone.findMany({
    where: {
      status: {
        in: ["SHORT_COOLDOWN", "COOLDOWN"],
      },
      cooldownUntil: {
        lte: now,
      },
    },
    select: {
      id: true,
      status: true,
    },
  });

  for (const phone of cooldownPhones) {
    await prisma.$transaction(async (tx) => {
      await tx.memberPhone.update({
        where: { id: phone.id },
        data: {
          status: "AVAILABLE",
          currentOrderNo: null,
          cooldownUntil: null,
        },
      });

      await tx.phoneStatusLog.create({
        data: {
          phoneId: phone.id,
          fromStatus: phone.status,
          toStatus: "AVAILABLE",
          reason: "冷却到期自动恢复",
          operator: "system",
        },
      });
    });

    releasedPhones += 1;
  }

  const expiredSmsCodes = await prisma.smsCodeRecord.updateMany({
    where: {
      status: {
        in: ["RECEIVED", "MATCHED", "UNMATCHED"],
      },
      expireAt: {
        lte: now,
      },
    },
    data: {
      status: "EXPIRED",
    },
  });

  return {
    expiredOrders,
    releasedPhones,
    expiredSmsCodes: expiredSmsCodes.count,
  };
}

export function registerAdminMaintenanceRoutes(server: FastifyInstance) {
  server.post("/admin/maintenance/run", async () => ({
    ok: true,
    result: await runMaintenance(),
  }));
}

export function startMaintenanceScheduler(server: FastifyInstance) {
  const timer = setInterval(() => {
    runMaintenance().catch((error: unknown) => {
      server.log.error(error);
    });
  }, 60 * 1000);

  server.addHook("onClose", async () => {
    clearInterval(timer);
  });
}
