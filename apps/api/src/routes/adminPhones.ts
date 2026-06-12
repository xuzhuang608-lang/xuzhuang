import type { FastifyInstance } from "fastify";
import { isValidPhone, maskPhone, normalizePhone } from "@xianyu/shared";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import { encryptText, hashValue } from "../lib/crypto.js";
import { prisma } from "../lib/prisma.js";

const createPhoneSchema = z.object({
  phone: z.string().min(1),
  memberExpireAt: z.coerce.date(),
  remark: z.string().trim().max(200).optional(),
});

const updatePhoneStatusSchema = z.object({
  status: z.enum(["AVAILABLE", "ABNORMAL", "DISABLED", "COOLDOWN", "NEEDS_CHECK"]),
  reason: z.string().trim().max(200).optional(),
});

export function registerAdminPhoneRoutes(server: FastifyInstance, config: AppConfig) {
  server.get("/admin/phones", async () => {
    const phones = await prisma.memberPhone.findMany({
      orderBy: [{ status: "asc" }, { memberExpireAt: "asc" }],
      select: {
        id: true,
        phoneMasked: true,
        memberExpireAt: true,
        status: true,
        currentOrderNo: true,
        cooldownUntil: true,
        remark: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return {
      ok: true,
      phones,
    };
  });

  server.post("/admin/phones", async (request, reply) => {
    const input = createPhoneSchema.parse(request.body);
    const phone = normalizePhone(input.phone);

    if (!isValidPhone(phone)) {
      return reply.status(400).send({
        ok: false,
        message: "手机号格式不正确",
      });
    }

    if (input.memberExpireAt <= new Date()) {
      return reply.status(400).send({
        ok: false,
        message: "会员到期时间必须晚于当前时间",
      });
    }

    const phoneHash = hashValue(phone);
    const existing = await prisma.memberPhone.findUnique({
      where: { phoneHash },
      select: { id: true },
    });

    if (existing) {
      return reply.status(409).send({
        ok: false,
        message: "手机号已存在",
      });
    }

    const created = await prisma.$transaction(async (tx) => {
      const phoneRecord = await tx.memberPhone.create({
        data: {
          phoneCipher: encryptText(phone, config.SMS_WEBHOOK_SECRET),
          phoneHash,
          phoneMasked: maskPhone(phone),
          memberExpireAt: input.memberExpireAt,
          status: "AVAILABLE",
          remark: input.remark,
        },
        select: {
          id: true,
          phoneMasked: true,
          memberExpireAt: true,
          status: true,
          remark: true,
          createdAt: true,
        },
      });

      await tx.phoneStatusLog.create({
        data: {
          phoneId: phoneRecord.id,
          toStatus: "AVAILABLE",
          reason: "管理员新增手机号",
          operator: "admin",
        },
      });

      return phoneRecord;
    });

    return reply.status(201).send({
      ok: true,
      phone: created,
    });
  });

  server.post("/admin/phones/:id/status", async (request, reply) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).parse(request.params);
    const input = updatePhoneStatusSchema.parse(request.body);

    const current = await prisma.memberPhone.findUnique({
      where: { id: params.id },
      select: { id: true, status: true },
    });

    if (!current) {
      return reply.status(404).send({
        ok: false,
        message: "手机号不存在",
      });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const phone = await tx.memberPhone.update({
        where: { id: params.id },
        data: {
          status: input.status,
          currentOrderNo: input.status === "AVAILABLE" ? null : undefined,
          cooldownUntil: ["AVAILABLE", "ABNORMAL", "DISABLED"].includes(input.status)
            ? null
            : undefined,
        },
        select: {
          id: true,
          phoneMasked: true,
          memberExpireAt: true,
          status: true,
          currentOrderNo: true,
          cooldownUntil: true,
          remark: true,
          updatedAt: true,
        },
      });

      await tx.phoneStatusLog.create({
        data: {
          phoneId: params.id,
          fromStatus: current.status,
          toStatus: input.status,
          reason: input.reason,
          operator: "admin",
        },
      });

      return phone;
    });

    return {
      ok: true,
      phone: updated,
    };
  });
}
