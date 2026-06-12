import type { FastifyInstance } from "fastify";
import { appendFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { isValidPhone, maskSmsCode, normalizePhone } from "@xianyu/shared";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import { encryptText, hashValue } from "../lib/crypto.js";
import { prisma } from "../lib/prisma.js";

const smsDebugLogPath = resolve(process.cwd(), "../../data/sms-webhook-debug.jsonl");

const receiveSmsSchema = z
  .object({
    phone: z.string().trim().optional(),
    receiver: z.string().trim().optional(),
    receiverPhone: z.string().trim().optional(),
    simPhone: z.string().trim().optional(),
    sim_phone: z.string().trim().optional(),
    to: z.string().trim().optional(),
    mobile: z.string().trim().optional(),
    code: z.string().trim().regex(/^\d{4,8}$/).optional(),
    content: z.string().trim().max(1000).optional(),
    message: z.string().trim().max(1000).optional(),
    msg: z.string().trim().max(1000).optional(),
    text: z.string().trim().max(1000).optional(),
    body: z.string().trim().max(1000).optional(),
    org_content: z.string().trim().max(1000).optional(),
    receivedAt: z.union([z.coerce.date(), z.string(), z.number()]).optional(),
    receive_time: z.union([z.string(), z.number()]).optional(),
    timestamp: z.union([z.string(), z.number()]).optional(),
    source: z.string().trim().max(80).optional(),
    device_mark: z.string().trim().max(80).optional(),
    app: z.string().trim().max(80).optional(),
    secret: z.string().optional(),
  })
  .passthrough();

function normalizeSmsRequestBody(body: unknown) {
  if (typeof body !== "string") return body;

  const trimmed = body.trim();
  if (!trimmed) return {};

  if (trimmed.startsWith("{")) {
    try {
      return JSON.parse(trimmed) as unknown;
    } catch {
      return { msg: trimmed };
    }
  }

  if (trimmed.includes("=")) {
    return Object.fromEntries(new URLSearchParams(trimmed));
  }

  return { msg: trimmed };
}

function extractSmsCode(content?: string) {
  if (!content) return null;

  const keywordPatterns = [
    /(?:验证码|校验码|动态码|登录码|确认码|安全码|code)[^\d]{0,20}(\d{4,8})(?!\d)/i,
    /(?<!\d)(\d{4,8})[^\d]{0,12}(?:验证码|校验码|动态码|登录码|确认码|安全码|code)/i,
  ];

  for (const pattern of keywordPatterns) {
    const match = content.match(pattern);
    if (match?.[1]) return match[1];
  }

  const candidates = Array.from(content.matchAll(/(?<!\d)\d{4,8}(?!\d)/g), (match) => match[0]);
  const nonYearCandidates = candidates.filter((candidate) => !/^(?:19|20)\d{2}$/.test(candidate));

  return (
    nonYearCandidates.find((candidate) => candidate.length === 6) ??
    nonYearCandidates[0] ??
    candidates.find((candidate) => candidate.length === 6) ??
    null
  );
}

function firstText(...values: Array<unknown>) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return undefined;
}

function parseSmsTime(...values: Array<unknown>) {
  const maxAcceptedTime = Date.now() + 2 * 60 * 1000;
  const usableDate = (date: Date) =>
    !Number.isNaN(date.getTime()) && date.getTime() <= maxAcceptedTime ? date : undefined;

  for (const value of values) {
    if (value instanceof Date) {
      const date = usableDate(value);
      if (date) return date;
    }

    if (typeof value === "number" && Number.isFinite(value)) {
      const timestamp = value < 10_000_000_000 ? value * 1000 : value;
      const date = new Date(timestamp);
      const parsed = usableDate(date);
      if (parsed) return parsed;
    }

    if (typeof value === "string" && value.trim()) {
      const numericValue = Number(value);
      if (Number.isFinite(numericValue)) {
        const timestamp = numericValue < 10_000_000_000 ? numericValue * 1000 : numericValue;
        const date = new Date(timestamp);
        const parsed = usableDate(date);
        if (parsed) return parsed;
      }

      const date = new Date(value);
      const parsed = usableDate(date);
      if (parsed) return parsed;
    }
  }

  return undefined;
}

async function writeSmsDebugLog(config: AppConfig, event: Record<string, unknown>) {
  if (!config.SMS_WEBHOOK_DEBUG_LOG) return;

  try {
    await mkdir(dirname(smsDebugLogPath), { recursive: true });
    await appendFile(smsDebugLogPath, `${JSON.stringify({ at: new Date().toISOString(), ...event })}\n`);
  } catch {
    // Debug logging must never block SMS receiving.
  }
}

export function registerSmsWebhookRoutes(server: FastifyInstance, config: AppConfig) {
  server.post("/sms/webhook", async (request, reply) => {
    const body = normalizeSmsRequestBody(request.body);
    const query = typeof request.query === "object" && request.query !== null ? request.query : {};
    const input = receiveSmsSchema.parse({
      ...query,
      ...(typeof body === "object" && body !== null ? body : {}),
    });
    const content = firstText(
      input.content,
      input.message,
      input.msg,
      input.text,
      input.body,
      input.org_content,
    );
    const phoneInput = firstText(
      input.phone,
      input.receiver,
      input.receiverPhone,
      input.simPhone,
      input.sim_phone,
      input.to,
      input.mobile,
    );
    const code = input.code ?? extractSmsCode(content);
    const source = firstText(input.source, input.app, input.device_mark) ?? "sms-webhook";
    const headerSecret = request.headers["x-sms-secret"];
    const providedSecret = Array.isArray(headerSecret) ? headerSecret[0] : headerSecret;

    if ((providedSecret || input.secret) !== config.SMS_WEBHOOK_SECRET) {
      await writeSmsDebugLog(config, {
        result: "BAD_SECRET",
        keys: Object.keys(input),
        phoneInput,
        source,
        contentPreview: content?.slice(0, 120),
        codeMasked: code ? maskSmsCode(code) : null,
      });
      return reply.status(401).send({
        ok: false,
        message: "短信接收密钥不正确",
      });
    }

    if (!phoneInput) {
      await writeSmsDebugLog(config, {
        result: "MISSING_PHONE",
        keys: Object.keys(input),
        source,
        contentPreview: content?.slice(0, 120),
        codeMasked: code ? maskSmsCode(code) : null,
      });
      return reply.status(400).send({
        ok: false,
        message: "请在短信转发模板中传入接收验证码的手机号 phone",
      });
    }

    const phone = normalizePhone(phoneInput);
    if (!isValidPhone(phone)) {
      await writeSmsDebugLog(config, {
        result: "BAD_PHONE",
        keys: Object.keys(input),
        phoneInput,
        source,
        contentPreview: content?.slice(0, 120),
        codeMasked: code ? maskSmsCode(code) : null,
      });
      return reply.status(400).send({
        ok: false,
        message: "手机号格式不正确",
      });
    }

    if (!code) {
      await writeSmsDebugLog(config, {
        result: "NO_CODE",
        keys: Object.keys(input),
        phoneMasked: maskSmsCode(phone),
        source,
        contentPreview: content?.slice(0, 120),
      });
      return reply.status(200).send({
        ok: true,
        smsCode: {
          id: null,
          orderId: null,
          status: "NO_CODE",
          codeMasked: null,
          receivedAt: new Date(),
          expireAt: null,
        },
        message: "未识别到验证码，已忽略该短信",
      });
    }

    const receivedAt = parseSmsTime(input.receivedAt, input.receive_time, input.timestamp) ?? new Date();
    const expireAt = new Date(receivedAt.getTime() + 5 * 60 * 1000);
    const phoneHash = hashValue(phone);

    const saved = await prisma.$transaction(async (tx) => {
      const phoneRecord = await tx.memberPhone.findUnique({
        where: { phoneHash },
        select: {
          id: true,
          currentOrderNo: true,
        },
      });

      if (!phoneRecord) {
        return {
          id: null,
          orderId: null,
          status: "IGNORED",
          codeMasked: maskSmsCode(code),
          receivedAt,
          expireAt,
        };
      }

      const order = phoneRecord.currentOrderNo
        ? await tx.pickupOrder.findFirst({
            where: {
              orderNo: phoneRecord.currentOrderNo,
              phoneId: phoneRecord.id,
              status: "WAITING_CODE",
            },
            select: {
              id: true,
              orderNo: true,
            },
          })
        : null;

      const codeRecord = await tx.smsCodeRecord.create({
        data: {
          phoneId: phoneRecord.id,
          orderId: order?.id,
          codeHash: hashValue(code),
          codeCipher: encryptText(code, config.SMS_WEBHOOK_SECRET),
          codeMasked: maskSmsCode(code),
          contentHash: content ? hashValue(content) : null,
          receivedAt,
          expireAt,
          status: order ? "MATCHED" : "UNMATCHED",
          source,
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

      return codeRecord;
    });

    await writeSmsDebugLog(config, {
      result: saved.status,
      keys: Object.keys(input),
      phoneMasked: maskSmsCode(phone),
      source,
      contentPreview: content?.slice(0, 120),
      codeMasked: maskSmsCode(code),
      orderId: saved.orderId,
    });

    return reply.status(200).send({
      ok: true,
      smsCode: saved,
    });
  });
}
