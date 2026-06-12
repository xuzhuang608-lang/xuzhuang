import { PrismaClient } from "@prisma/client";
import { pbkdf2Sync, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const prisma = new PrismaClient();

const productSpecs = [
  {
    code: "ONE_HOUR",
    name: "1小时",
    durationMinutes: 60,
    shortCooldownMinutes: 10,
    normalCooldownMinutes: 30,
    maxPhoneRetry: 3,
  },
  {
    code: "TWO_HOURS",
    name: "2小时",
    durationMinutes: 120,
    shortCooldownMinutes: 10,
    normalCooldownMinutes: 30,
    maxPhoneRetry: 3,
  },
  {
    code: "ONE_DAY",
    name: "1天",
    durationMinutes: 1440,
    shortCooldownMinutes: 10,
    normalCooldownMinutes: 30,
    maxPhoneRetry: 3,
  },
];

function loadDotEnv() {
  const envPath = resolve(process.cwd(), ".env");

  try {
    const content = readFileSync(envPath, "utf8");
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;

      const [key, ...valueParts] = trimmed.split("=");
      if (!key || process.env[key]) continue;

      const rawValue = valueParts.join("=");
      process.env[key] = rawValue.replace(/^"|"$/g, "");
    }
  } catch {
    // .env is optional for deployment environments that inject variables directly.
  }
}

function hashPassword(password) {
  const iterations = 120000;
  const salt = randomBytes(16).toString("hex");
  const hash = pbkdf2Sync(password, salt, iterations, 32, "sha256").toString("hex");

  return `pbkdf2_sha256$${iterations}$${salt}$${hash}`;
}

async function seedProductSpecs() {
  for (const spec of productSpecs) {
    await prisma.productSpec.upsert({
      where: { code: spec.code },
      update: {
        name: spec.name,
        durationMinutes: spec.durationMinutes,
        shortCooldownMinutes: spec.shortCooldownMinutes,
        normalCooldownMinutes: spec.normalCooldownMinutes,
        maxPhoneRetry: spec.maxPhoneRetry,
        status: "ACTIVE",
      },
      create: {
        ...spec,
        status: "ACTIVE",
      },
    });
  }
}

async function seedAdminUser() {
  const username = process.env.ADMIN_USERNAME || "admin";
  const password = process.env.ADMIN_PASSWORD || "change-me";

  const existing = await prisma.adminUser.findUnique({
    where: { username },
  });

  if (existing) return;

  await prisma.adminUser.create({
    data: {
      username,
      passwordHash: hashPassword(password),
      status: "ACTIVE",
    },
  });
}

loadDotEnv();

try {
  await seedProductSpecs();
  await seedAdminUser();

  const [specCount, adminCount] = await Promise.all([
    prisma.productSpec.count(),
    prisma.adminUser.count(),
  ]);

  console.log(`Seed completed: ${specCount} product specs, ${adminCount} admin user(s).`);
} finally {
  await prisma.$disconnect();
}
