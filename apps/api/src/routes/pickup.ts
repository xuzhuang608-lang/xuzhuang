import type { FastifyInstance, FastifyRequest } from "fastify";
import { isValidOrderNo, normalizeOrderNo } from "@xianyu/shared";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import { hashValue } from "../lib/crypto.js";
import { decryptText } from "../lib/crypto.js";
import { prisma } from "../lib/prisma.js";

const createPickupOrderSchema = z.object({
  orderNo: z.string().min(1),
  specCode: z.enum(["ONE_HOUR", "TWO_HOURS", "ONE_DAY"]),
  agreed: z.literal(true),
});

const pickupOrderParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
});

type AccessAction = "VALIDATE_ORDER" | "GET_PHONE" | "GET_CODE";

const rateLimitRules: Record<AccessAction, { windowMinutes: number; maxHits: number }> = {
  VALIDATE_ORDER: { windowMinutes: 10, maxHits: 30 },
  GET_PHONE: { windowMinutes: 10, maxHits: 20 },
  GET_CODE: { windowMinutes: 10, maxHits: 40 },
};

function getHeaderValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function getClientIdentity(request: FastifyRequest, config: AppConfig) {
  const forwardedFor = getHeaderValue(request.headers["x-forwarded-for"]);
  const realIp = getHeaderValue(request.headers["x-real-ip"]);
  const ip = (forwardedFor?.split(",")[0]?.trim() || realIp || request.ip || "").trim();
  const userAgent = getHeaderValue(request.headers["user-agent"])?.trim() || "";
  const deviceSeed = userAgent ? `${userAgent}|${getHeaderValue(request.headers["accept-language"]) ?? ""}` : "";

  return {
    ipHash: ip ? hashValue(`${config.ADMIN_SESSION_SECRET}:ip:${ip}`) : null,
    deviceHash: deviceSeed ? hashValue(`${config.ADMIN_SESSION_SECRET}:device:${deviceSeed}`) : null,
  };
}

async function checkPickupRateLimit(
  identity: ReturnType<typeof getClientIdentity>,
  action: AccessAction,
  config: AppConfig,
) {
  const rule = {
    ...rateLimitRules[action],
    ...(action === "GET_CODE" ? { maxHits: config.GET_CODE_RATE_LIMIT_MAX } : {}),
  };
  const selectors = [
    identity.ipHash ? { ipHash: identity.ipHash } : null,
    identity.deviceHash ? { deviceHash: identity.deviceHash } : null,
  ].filter((item): item is { ipHash: string } | { deviceHash: string } => item !== null);

  if (selectors.length === 0) {
    return { limited: false };
  }

  const since = new Date(Date.now() - rule.windowMinutes * 60 * 1000);
  const hits = await prisma.pickupAccessLog.count({
    where: {
      action,
      createdAt: { gte: since },
      OR: selectors,
    },
  });

  return {
    limited: hits >= rule.maxHits,
    message: `访问过于频繁，请${rule.windowMinutes}分钟后再试，或通过闲鱼留言处理。`,
  };
}

function buildOrderView(order: {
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
  codeSuccessAt: Date | null;
  useExpireAt: Date | null;
}) {
  return {
    id: order.id,
    orderNo: order.orderNo,
    status: order.status,
    spec: {
      code: order.spec.code,
      name: order.spec.name,
      durationMinutes: order.spec.durationMinutes,
    },
    phoneMasked: order.phone?.phoneMasked ?? null,
    phoneStatus: order.phone?.status ?? null,
    phoneRetryCount: order.phoneRetryCount,
    codeSuccessAt: order.codeSuccessAt,
    useExpireAt: order.useExpireAt,
  };
}

function tryDecryptText(payload: string, secret: string) {
  try {
    return decryptText(payload, secret);
  } catch {
    return null;
  }
}

export function registerPickupRoutes(server: FastifyInstance, config: AppConfig) {
  server.post("/pickup/orders", async (request, reply) => {
    const identity = getClientIdentity(request, config);
    const input = createPickupOrderSchema.parse(request.body);
    const orderNo = normalizeOrderNo(input.orderNo);
    const rateLimit = await checkPickupRateLimit(identity, "VALIDATE_ORDER", config);

    if (rateLimit.limited) {
      await prisma.pickupAccessLog.create({
        data: {
          orderNo,
          ipHash: identity.ipHash,
          deviceHash: identity.deviceHash,
          action: "VALIDATE_ORDER",
          result: "LIMITED",
          message: "订单校验访问过于频繁",
        },
      });

      return reply.status(429).send({
        ok: false,
        message: rateLimit.message,
      });
    }

    if (!isValidOrderNo(orderNo)) {
      await prisma.pickupAccessLog.create({
        data: {
          orderNo,
          ipHash: identity.ipHash,
          deviceHash: identity.deviceHash,
          action: "VALIDATE_ORDER",
          result: "FAILED",
          message: "订单号格式不正确",
        },
      });

      return reply.status(400).send({
        ok: false,
        message: "订单号必须为18-20位纯数字",
      });
    }

    const spec = await prisma.productSpec.findUnique({
      where: { code: input.specCode },
      select: {
        id: true,
        code: true,
        name: true,
        durationMinutes: true,
        status: true,
      },
    });

    if (!spec || spec.status !== "ACTIVE") {
      return reply.status(400).send({
        ok: false,
        message: "商品规格不可用",
      });
    }

    const existing = await prisma.pickupOrder.findUnique({
      where: { orderNo },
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

    if (existing) {
      return {
        ok: true,
        order: buildOrderView(existing),
      };
    }

    const created = await prisma.pickupOrder.create({
      data: {
        orderNo,
        specId: spec.id,
        status: "CREATED",
        lastIpHash: identity.ipHash,
        lastDeviceHash: identity.deviceHash,
      },
      select: {
        id: true,
        orderNo: true,
        status: true,
        phoneRetryCount: true,
        codeSuccessAt: true,
        useExpireAt: true,
      },
    });

    await prisma.pickupAccessLog.create({
      data: {
        orderNo,
        orderId: created.id,
        ipHash: identity.ipHash,
        deviceHash: identity.deviceHash,
        action: "VALIDATE_ORDER",
        result: "SUCCESS",
        message: "买家进入自助领取流程",
      },
    });

    return reply.status(201).send({
      ok: true,
      order: {
        ...created,
        spec: {
          code: spec.code,
          name: spec.name,
          durationMinutes: spec.durationMinutes,
        },
        phoneMasked: null,
        phoneStatus: null,
      },
    });
  });

  server.post("/pickup/orders/:id/phone", async (request, reply) => {
    const identity = getClientIdentity(request, config);
    const rateLimit = await checkPickupRateLimit(identity, "GET_PHONE", config);

    if (rateLimit.limited) {
      await prisma.pickupAccessLog.create({
        data: {
          ipHash: identity.ipHash,
          deviceHash: identity.deviceHash,
          action: "GET_PHONE",
          result: "LIMITED",
          message: "获取手机号访问过于频繁",
        },
      });

      return reply.status(429).send({
        ok: false,
        message: rateLimit.message,
      });
    }

    const params = pickupOrderParamsSchema.parse(request.params);
    const now = new Date();

    const result = await prisma.$transaction(async (tx) => {
      const order = await tx.pickupOrder.findUnique({
        where: { id: params.id },
        include: {
          spec: true,
          phone: {
            select: {
              id: true,
              phoneCipher: true,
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
            message: "订单不存在，请重新输入订单号",
          },
        };
      }

      if (order.blacklistedFlag || order.status === "BLACKLISTED") {
        await tx.pickupAccessLog.create({
          data: {
            orderNo: order.orderNo,
            orderId: order.id,
            ipHash: identity.ipHash,
            deviceHash: identity.deviceHash,
            action: "GET_PHONE",
            result: "LIMITED",
            message: "订单已被限制自助领取",
          },
        });

        return {
          statusCode: 403,
          body: {
            ok: false,
            message: "该订单暂不能自助领取，请通过闲鱼留言处理",
          },
        };
      }

      if (order.manualFlag || order.status === "MANUAL_REQUIRED") {
        return {
          statusCode: 409,
          body: {
            ok: false,
            message: "该订单需要人工处理，请通过闲鱼留言处理",
          },
        };
      }

      if (["IN_USE", "EXPIRED", "CLOSED"].includes(order.status)) {
        return {
          statusCode: 409,
          body: {
            ok: false,
            message: "该订单当前不能重新获取手机号，请通过闲鱼留言处理",
          },
        };
      }

      if (order.phone) {
        const phone = tryDecryptText(order.phone.phoneCipher, config.SMS_WEBHOOK_SECRET);

        if (!phone) {
          await tx.pickupAccessLog.create({
            data: {
              orderNo: order.orderNo,
              orderId: order.id,
              ipHash: identity.ipHash,
              deviceHash: identity.deviceHash,
              action: "GET_PHONE",
              result: "FAILED",
              message: "手机号密钥不匹配，无法解密",
            },
          });

          return {
            statusCode: 500,
            body: {
              ok: false,
              message: "手机号配置异常，请通过闲鱼留言处理",
            },
          };
        }

        await tx.pickupAccessLog.create({
          data: {
            orderNo: order.orderNo,
            orderId: order.id,
            ipHash: identity.ipHash,
            deviceHash: identity.deviceHash,
            action: "GET_PHONE",
            result: "SUCCESS",
            message: "买家重复查看已分配手机号",
          },
        });

        return {
          statusCode: 200,
          body: {
            ok: true,
            order: buildOrderView(order),
            phone,
          },
        };
      }

      if (order.phoneRetryCount >= order.spec.maxPhoneRetry) {
        const updated = await tx.pickupOrder.update({
          where: { id: order.id },
          data: {
            status: "MANUAL_REQUIRED",
            manualFlag: true,
          },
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

        await tx.pickupAccessLog.create({
          data: {
            orderNo: order.orderNo,
            orderId: order.id,
            ipHash: identity.ipHash,
            deviceHash: identity.deviceHash,
            action: "GET_PHONE",
            result: "MANUAL_REQUIRED",
            message: "手机号获取次数达到上限",
          },
        });

        return {
          statusCode: 409,
          body: {
            ok: false,
            order: buildOrderView(updated),
            message: "自动领取次数已达上限，请通过闲鱼留言处理",
          },
        };
      }

      const requiredMemberExpireAt = new Date(
        now.getTime() + order.spec.durationMinutes * 60 * 1000,
      );
      const phone = await tx.memberPhone.findFirst({
        where: {
          status: "AVAILABLE",
          currentOrderNo: null,
          memberExpireAt: { gt: requiredMemberExpireAt },
          OR: [{ cooldownUntil: null }, { cooldownUntil: { lte: now } }],
        },
        orderBy: [{ memberExpireAt: "asc" }, { id: "asc" }],
        select: {
          id: true,
          phoneCipher: true,
          phoneMasked: true,
          status: true,
        },
      });

      if (!phone) {
        await tx.pickupAccessLog.create({
          data: {
            orderNo: order.orderNo,
            orderId: order.id,
            ipHash: identity.ipHash,
            deviceHash: identity.deviceHash,
            action: "GET_PHONE",
            result: "FAILED",
            message: "暂无可用手机号",
          },
        });

        return {
          statusCode: 409,
          body: {
            ok: false,
            message: "暂时没有可用手机号，请稍后重试或通过闲鱼留言处理",
          },
        };
      }

      const updatedOrder = await tx.pickupOrder.update({
        where: { id: order.id },
        data: {
          phoneId: phone.id,
          phoneRetryCount: { increment: 1 },
          status: "WAITING_CODE",
          lastIpHash: identity.ipHash,
          lastDeviceHash: identity.deviceHash,
        },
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

      await tx.memberPhone.update({
        where: { id: phone.id },
        data: {
          status: "WAITING_CODE",
          currentOrderNo: order.orderNo,
          cooldownUntil: null,
        },
      });

      await tx.phoneStatusLog.create({
        data: {
          phoneId: phone.id,
          orderId: order.id,
          fromStatus: phone.status,
          toStatus: "WAITING_CODE",
          reason: "买家获取手机号",
          operator: "buyer",
        },
      });

      await tx.pickupAccessLog.create({
        data: {
          orderNo: order.orderNo,
          orderId: order.id,
          ipHash: identity.ipHash,
          deviceHash: identity.deviceHash,
          action: "GET_PHONE",
          result: "SUCCESS",
          message: "买家获取手机号成功",
        },
      });

      const decryptedPhone = tryDecryptText(phone.phoneCipher, config.SMS_WEBHOOK_SECRET);

      if (!decryptedPhone) {
        await tx.pickupAccessLog.create({
          data: {
            orderNo: order.orderNo,
            orderId: order.id,
            ipHash: identity.ipHash,
            deviceHash: identity.deviceHash,
            action: "GET_PHONE",
            result: "FAILED",
            message: "手机号密钥不匹配，无法解密",
          },
        });

        return {
          statusCode: 500,
          body: {
            ok: false,
            message: "手机号配置异常，请通过闲鱼留言处理",
          },
        };
      }

      return {
        statusCode: 200,
        body: {
          ok: true,
          order: buildOrderView({
            ...updatedOrder,
            phone: {
              phoneMasked: phone.phoneMasked,
              status: "WAITING_CODE",
            },
          }),
          phone: decryptedPhone,
        },
      };
    });

    return reply.status(result.statusCode).send(result.body);
  });

  server.post("/pickup/orders/:id/code", async (request, reply) => {
    const identity = getClientIdentity(request, config);
    const rateLimit = await checkPickupRateLimit(identity, "GET_CODE", config);

    if (rateLimit.limited) {
      await prisma.pickupAccessLog.create({
        data: {
          ipHash: identity.ipHash,
          deviceHash: identity.deviceHash,
          action: "GET_CODE",
          result: "LIMITED",
          message: "获取验证码访问过于频繁",
        },
      });

      return reply.status(429).send({
        ok: false,
        message: rateLimit.message,
      });
    }

    const params = pickupOrderParamsSchema.parse(request.params);
    const now = new Date();

    const result = await prisma.$transaction(async (tx) => {
      const order = await tx.pickupOrder.findUnique({
        where: { id: params.id },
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
            message: "订单不存在，请重新输入订单号",
          },
        };
      }

      if (order.manualFlag || order.status === "MANUAL_REQUIRED") {
        return {
          statusCode: 409,
          body: {
            ok: false,
            message: "该订单需要人工处理，请通过闲鱼留言处理",
          },
        };
      }

      if (order.status === "IN_USE") {
        return {
          statusCode: 409,
          body: {
            ok: false,
            message: "验证码已展示过，如需售后请通过闲鱼留言处理",
          },
        };
      }

      if (order.status !== "WAITING_CODE" || !order.phoneId || !order.phone) {
        return {
          statusCode: 409,
          body: {
            ok: false,
            message: "请先获取手机号并触发验证码",
          },
        };
      }

      const smsCode = await tx.smsCodeRecord.findFirst({
        where: {
          orderId: order.id,
          phoneId: order.phoneId,
          status: "MATCHED",
          receivedAt: { lte: now },
          OR: [{ expireAt: null }, { expireAt: { gt: now } }],
        },
        orderBy: [{ receivedAt: "desc" }, { id: "desc" }],
        select: {
          id: true,
          codeCipher: true,
          codeMasked: true,
        },
      });

      if (!smsCode) {
        const latestPhoneAccess = await tx.pickupAccessLog.findFirst({
          where: {
            orderId: order.id,
            action: "GET_PHONE",
            result: "SUCCESS",
          },
          orderBy: { createdAt: "desc" },
          select: { createdAt: true },
        });
        const assignedAt = latestPhoneAccess?.createdAt ?? order.updatedAt;
        const codeWaitTimeoutMinutes = config.CODE_WAIT_TIMEOUT_MINUTES;
        const codeWaitDeadline = new Date(assignedAt.getTime() + codeWaitTimeoutMinutes * 60 * 1000);

        if (codeWaitDeadline <= now) {
          const cooldownUntil = new Date(
            now.getTime() + order.spec.shortCooldownMinutes * 60 * 1000,
          );
          const shouldManual = order.phoneRetryCount >= order.spec.maxPhoneRetry;

          await tx.memberPhone.update({
            where: { id: order.phoneId },
            data: {
              status: "SHORT_COOLDOWN",
              currentOrderNo: null,
              cooldownUntil,
            },
          });

          await tx.phoneStatusLog.create({
            data: {
              phoneId: order.phoneId,
              orderId: order.id,
              fromStatus: order.phone.status,
              toStatus: "SHORT_COOLDOWN",
              reason: `${codeWaitTimeoutMinutes}分钟未收到验证码`,
              operator: "system",
            },
          });

          const updatedOrder = await tx.pickupOrder.update({
            where: { id: order.id },
            data: shouldManual
              ? {
                  phoneId: null,
                  status: "MANUAL_REQUIRED",
                  manualFlag: true,
                  lastIpHash: identity.ipHash,
                  lastDeviceHash: identity.deviceHash,
                }
              : {
                  phoneId: null,
                  status: "CREATED",
                  lastIpHash: identity.ipHash,
                  lastDeviceHash: identity.deviceHash,
                },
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

          await tx.pickupAccessLog.create({
            data: {
              orderNo: order.orderNo,
              orderId: order.id,
              ipHash: identity.ipHash,
              deviceHash: identity.deviceHash,
              action: "GET_CODE",
              result: shouldManual ? "MANUAL_REQUIRED" : "LIMITED",
              message: shouldManual
                ? "验证码等待超时且自动次数达到上限"
                : "验证码等待超时，释放手机号并允许重试",
            },
          });

          return {
            statusCode: shouldManual ? 409 : 408,
            body: {
              ok: false,
              order: buildOrderView(updatedOrder),
              retryAllowed: !shouldManual,
              message: shouldManual
                ? "自动领取次数已达上限，请通过闲鱼留言处理"
                : `超过${codeWaitTimeoutMinutes}分钟未收到验证码，请重新获取手机号`,
            },
          };
        }

        await tx.pickupAccessLog.create({
          data: {
          orderNo: order.orderNo,
          orderId: order.id,
          ipHash: identity.ipHash,
          deviceHash: identity.deviceHash,
          action: "GET_CODE",
          result: "FAILED",
          message: "暂无可展示验证码",
          },
        });

        return {
          statusCode: 404,
          body: {
            ok: false,
            order: buildOrderView(order),
            message: "暂未收到验证码，请确认已在公考雷达触发发送后再试",
          },
        };
      }

      const useExpireAt = new Date(now.getTime() + order.spec.durationMinutes * 60 * 1000);

      await tx.smsCodeRecord.update({
        where: { id: smsCode.id },
        data: {
          status: "SHOWN",
          shownAt: now,
        },
      });

      const updatedOrder = await tx.pickupOrder.update({
        where: { id: order.id },
        data: {
          status: "IN_USE",
          codeSuccessAt: now,
          useExpireAt,
          lastIpHash: identity.ipHash,
          lastDeviceHash: identity.deviceHash,
        },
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

      await tx.memberPhone.update({
        where: { id: order.phoneId },
        data: {
          status: "IN_USE",
          cooldownUntil: null,
        },
      });

      await tx.phoneStatusLog.create({
        data: {
          phoneId: order.phoneId,
          orderId: order.id,
          fromStatus: order.phone.status,
          toStatus: "IN_USE",
          reason: "买家成功获取验证码",
          operator: "buyer",
        },
      });

      await tx.pickupAccessLog.create({
        data: {
          orderNo: order.orderNo,
          orderId: order.id,
          ipHash: identity.ipHash,
          deviceHash: identity.deviceHash,
          action: "GET_CODE",
          result: "SUCCESS",
          message: "买家成功获取验证码",
        },
      });

      return {
        statusCode: 200,
        body: {
          ok: true,
          order: buildOrderView({
            ...updatedOrder,
            phone: {
              phoneMasked: order.phone.phoneMasked,
              status: "IN_USE",
            },
          }),
          code: decryptText(smsCode.codeCipher, config.SMS_WEBHOOK_SECRET),
          codeMasked: smsCode.codeMasked,
        },
      };
    });

    return reply.status(result.statusCode).send(result.body);
  });
}
