export const ORDER_NO_PATTERN = /^\d{18,20}$/;
export const PHONE_PATTERN = /^1\d{10}$/;

export const PRODUCT_SPECS = [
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
] as const;

export const PHONE_STATUSES = [
  "AVAILABLE",
  "LOCKED",
  "WAITING_CODE",
  "IN_USE",
  "SHORT_COOLDOWN",
  "COOLDOWN",
  "NEEDS_CHECK",
  "ABNORMAL",
  "DISABLED",
] as const;

export const PICKUP_ORDER_STATUSES = [
  "CREATED",
  "PHONE_ASSIGNED",
  "WAITING_CODE",
  "IN_USE",
  "EXPIRED",
  "MANUAL_REQUIRED",
  "CLOSED",
  "BLACKLISTED",
] as const;

export const SMS_CODE_STATUSES = [
  "RECEIVED",
  "MATCHED",
  "SHOWN",
  "EXPIRED",
  "UNMATCHED",
  "IGNORED",
] as const;

export type ProductSpecCode = (typeof PRODUCT_SPECS)[number]["code"];
export type PhoneStatus = (typeof PHONE_STATUSES)[number];
export type PickupOrderStatus = (typeof PICKUP_ORDER_STATUSES)[number];
export type SmsCodeStatus = (typeof SMS_CODE_STATUSES)[number];

export function isValidOrderNo(orderNo: string) {
  return ORDER_NO_PATTERN.test(orderNo.trim());
}

export function normalizeOrderNo(orderNo: string) {
  return orderNo.trim();
}

export function normalizePhone(phone: string) {
  return phone.replace(/\s+/g, "");
}

export function isValidPhone(phone: string) {
  return PHONE_PATTERN.test(normalizePhone(phone));
}

export function getProductSpecByCode(code: ProductSpecCode) {
  return PRODUCT_SPECS.find((spec) => spec.code === code);
}

export function maskPhone(phone: string) {
  const normalized = normalizePhone(phone);
  if (normalized.length < 7) return normalized;
  return `${normalized.slice(0, 3)}****${normalized.slice(-4)}`;
}

export function maskSmsCode(code: string) {
  const normalized = code.trim();
  if (normalized.length <= 2) return "**";
  return `${normalized.slice(0, 1)}${"*".repeat(Math.max(2, normalized.length - 2))}${normalized.slice(-1)}`;
}
