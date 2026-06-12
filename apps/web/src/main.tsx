import { StrictMode, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { ORDER_NO_PATTERN, PRODUCT_SPECS, type ProductSpecCode } from "@xianyu/shared";
import "./styles.css";

const API_BASE =
  import.meta.env.VITE_API_BASE_URL === undefined
    ? "http://127.0.0.1:3001"
    : import.meta.env.VITE_API_BASE_URL;
const ADMIN_TOKEN_KEY = "xianyu_admin_token";

type AppRoute = "pickup" | "admin-login" | "admin";
type ApiStatus = "checking" | "online" | "offline";
type PickupOrderStatus =
  | "CREATED"
  | "PHONE_ASSIGNED"
  | "WAITING_CODE"
  | "IN_USE"
  | "EXPIRED"
  | "MANUAL_REQUIRED"
  | "CLOSED"
  | "BLACKLISTED";
type PhoneStatus =
  | "AVAILABLE"
  | "LOCKED"
  | "WAITING_CODE"
  | "IN_USE"
  | "SHORT_COOLDOWN"
  | "COOLDOWN"
  | "NEEDS_CHECK"
  | "ABNORMAL"
  | "DISABLED";
type AccessAction = "VALIDATE_ORDER" | "GET_PHONE" | "GET_CODE" | "VIEW_STATUS" | "ADMIN_ACTION";
type AccessResult = "SUCCESS" | "FAILED" | "LIMITED" | "MANUAL_REQUIRED";

type PhoneRecord = {
  id: number;
  phoneMasked: string;
  memberExpireAt: string;
  status: PhoneStatus;
  currentOrderNo: string | null;
  cooldownUntil: string | null;
  remark: string | null;
  createdAt: string;
  updatedAt: string;
};

type AdminOrderRecord = {
  id: number;
  orderNo: string;
  status: PickupOrderStatus;
  spec: {
    code: ProductSpecCode;
    name: string;
    durationMinutes: number;
  };
  phoneMasked: string | null;
  phoneStatus: PhoneStatus | null;
  phoneRetryCount: number;
  manualFlag: boolean;
  blacklistedFlag: boolean;
  codeSuccessAt: string | null;
  useExpireAt: string | null;
  createdAt: string;
  updatedAt: string;
};

type AdminOrderMetric = {
  status: PickupOrderStatus;
  count: number;
};

type AdminAccessLog = {
  id: number;
  orderNo: string | null;
  action: AccessAction;
  result: AccessResult;
  message: string | null;
  createdAt: string;
  orderId: number | null;
  orderStatus: PickupOrderStatus | null;
  phoneMasked: string | null;
};

type AdminAccessLogMetric = {
  result: AccessResult;
  count: number;
};

type AdminOrderAction = "ALLOW_RETRY" | "CLOSE" | "BLACKLIST";

type PendingOrderAction = {
  id: number;
  action: AdminOrderAction;
  title: string;
  message: string;
  confirmText: string;
};

type PickupOrderView = {
  id: number;
  orderNo: string;
  status: PickupOrderStatus;
  spec: {
    code: ProductSpecCode;
    name: string;
    durationMinutes: number;
  };
  phoneMasked: string | null;
  phoneStatus: PhoneStatus | null;
  phoneRetryCount: number;
  codeSuccessAt: string | null;
  useExpireAt: string | null;
};

type PickupPhoneResponse = {
  ok: boolean;
  message?: string;
  order?: PickupOrderView;
  phone?: string;
};

type PickupCodeResponse = {
  ok: boolean;
  message?: string;
  order?: PickupOrderView;
  code?: string;
  codeMasked?: string;
  retryAllowed?: boolean;
};

function getRoute(): AppRoute {
  const path = window.location.pathname;
  if (path.startsWith("/admin/login")) return "admin-login";
  if (path.startsWith("/admin")) return "admin";
  return "pickup";
}

function formatDateTime(value: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleString();
}

function isAdminTokenExpired(token: string) {
  try {
    const [payload] = token.split(".");
    if (!payload) return true;

    const normalizedPayload = payload
      .replace(/-/g, "+")
      .replace(/_/g, "/")
      .padEnd(Math.ceil(payload.length / 4) * 4, "=");
    const data = JSON.parse(window.atob(normalizedPayload)) as {
      exp?: number;
    };
    return !data.exp || data.exp <= Math.floor(Date.now() / 1000);
  } catch {
    return true;
  }
}

function getAdminToken() {
  const token = window.localStorage.getItem(ADMIN_TOKEN_KEY);
  if (!token) return null;

  if (isAdminTokenExpired(token)) {
    window.localStorage.removeItem(ADMIN_TOKEN_KEY);
    return null;
  }

  return token;
}

function getAdminHeaders(extra?: HeadersInit) {
  const token = getAdminToken();
  return {
    ...extra,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function redirectToAdminLogin() {
  window.localStorage.removeItem(ADMIN_TOKEN_KEY);
  if (!window.location.pathname.startsWith("/admin/login")) {
    window.location.href = "/admin/login";
  }
}

function statusText(status: PhoneStatus) {
  const map: Record<PhoneStatus, string> = {
    AVAILABLE: "可用",
    LOCKED: "锁定",
    WAITING_CODE: "等待验证码",
    IN_USE: "使用中",
    SHORT_COOLDOWN: "短冷却",
    COOLDOWN: "冷却中",
    NEEDS_CHECK: "待检查",
    ABNORMAL: "异常",
    DISABLED: "停用",
  };
  return map[status];
}

function pickupStatusText(status: PickupOrderStatus) {
  const map: Record<PickupOrderStatus, string> = {
    CREATED: "已创建",
    PHONE_ASSIGNED: "已分配手机号",
    WAITING_CODE: "等待验证码",
    IN_USE: "使用中",
    EXPIRED: "已过期",
    MANUAL_REQUIRED: "需人工处理",
    CLOSED: "已关闭",
    BLACKLISTED: "不可领取",
  };
  return map[status];
}

function accessActionText(action: AccessAction) {
  const map: Record<AccessAction, string> = {
    VALIDATE_ORDER: "订单校验",
    GET_PHONE: "获取手机号",
    GET_CODE: "获取验证码",
    VIEW_STATUS: "查看状态",
    ADMIN_ACTION: "后台操作",
  };
  return map[action];
}

function accessResultText(result: AccessResult) {
  const map: Record<AccessResult, string> = {
    SUCCESS: "成功",
    FAILED: "失败",
    LIMITED: "受限",
    MANUAL_REQUIRED: "转人工",
  };
  return map[result];
}

async function fetchPhones() {
  const response = await fetch(`${API_BASE}/admin/phones`, {
    headers: getAdminHeaders(),
  });
  if (response.status === 401) redirectToAdminLogin();
  if (!response.ok) throw new Error("获取手机号列表失败");
  return (await response.json()) as { ok: boolean; phones: PhoneRecord[] };
}

async function fetchOrders() {
  const response = await fetch(`${API_BASE}/admin/orders`, {
    headers: getAdminHeaders(),
  });
  if (response.status === 401) redirectToAdminLogin();
  if (!response.ok) throw new Error("获取订单列表失败");
  return (await response.json()) as {
    ok: boolean;
    orders: AdminOrderRecord[];
    metrics: AdminOrderMetric[];
  };
}

async function fetchAccessLogs(filters?: {
  orderNo?: string;
  action?: string;
  result?: string;
  abnormalOnly?: boolean;
}) {
  const params = new URLSearchParams();
  if (filters?.orderNo) params.set("orderNo", filters.orderNo);
  if (filters?.action) params.set("action", filters.action);
  if (filters?.result) params.set("result", filters.result);
  if (filters?.abnormalOnly) params.set("abnormalOnly", "true");

  const response = await fetch(`${API_BASE}/admin/access-logs?${params.toString()}`, {
    headers: getAdminHeaders(),
  });
  if (response.status === 401) redirectToAdminLogin();
  if (!response.ok) throw new Error("获取操作日志失败");
  return (await response.json()) as {
    ok: boolean;
    logs: AdminAccessLog[];
    metrics: AdminAccessLogMetric[];
  };
}

function PickupPage() {
  const [apiStatus, setApiStatus] = useState<ApiStatus>("checking");
  const [apiCheckedAt, setApiCheckedAt] = useState<string>("");
  const [orderNo, setOrderNo] = useState("");
  const [specCode, setSpecCode] = useState<ProductSpecCode>("ONE_HOUR");
  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [phoneLoading, setPhoneLoading] = useState(false);
  const [codeLoading, setCodeLoading] = useState(false);
  const [pickupOrder, setPickupOrder] = useState<PickupOrderView | null>(null);
  const [phoneNumber, setPhoneNumber] = useState("");
  const [smsCode, setSmsCode] = useState("");
  const [formMessage, setFormMessage] = useState("");

  useEffect(() => {
    let active = true;

    async function checkApi() {
      try {
        const response = await fetch(`${API_BASE}/health`);
        if (!response.ok) throw new Error("API health check failed");
        const data = (await response.json()) as { time?: string };
        if (!active) return;
        setApiStatus("online");
        setApiCheckedAt(data.time ? new Date(data.time).toLocaleTimeString() : "");
      } catch {
        if (!active) return;
        setApiStatus("offline");
        setApiCheckedAt("");
      }
    }

    void checkApi();
    const timer = window.setInterval(checkApi, 30000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  async function handleCreatePickupOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setFormMessage("");

    try {
      const normalizedOrderNo = orderNo.trim();
      if (!ORDER_NO_PATTERN.test(normalizedOrderNo)) {
        throw new Error("订单号必须为18-20位数字");
      }

      if (!agreed) {
        throw new Error("请先确认已付款并同意使用规则");
      }

      const response = await fetch(`${API_BASE}/pickup/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderNo: normalizedOrderNo,
          specCode,
          agreed,
        }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        message?: string;
        order?: PickupOrderView;
      };

      if (!response.ok || !data.order) {
        throw new Error(data.message || "订单校验失败，请稍后重试");
      }

      setPickupOrder(data.order);
      setPhoneNumber("");
      setSmsCode("");
      setFormMessage("订单已确认，可以继续获取手机号。");
    } catch (error) {
      setPickupOrder(null);
      setFormMessage(error instanceof Error ? error.message : "订单校验失败，请稍后重试");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGetPhone() {
    if (!pickupOrder) return;

    setPhoneLoading(true);
    setFormMessage("");

    try {
      const response = await fetch(`${API_BASE}/pickup/orders/${pickupOrder.id}/phone`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = (await response.json()) as PickupPhoneResponse;

      if (!response.ok || !data.order || !data.phone) {
        throw new Error(data.message || "获取手机号失败，请稍后重试");
      }

      setPickupOrder(data.order);
      setPhoneNumber(data.phone);
      setSmsCode("");
      setFormMessage("手机号已分配，请在公考雷达登录并触发验证码。");
    } catch (error) {
      setFormMessage(error instanceof Error ? error.message : "获取手机号失败，请稍后重试");
    } finally {
      setPhoneLoading(false);
    }
  }

  async function handleGetCode() {
    if (!pickupOrder) return;

    setCodeLoading(true);
    setFormMessage("");

    try {
      const response = await fetch(`${API_BASE}/pickup/orders/${pickupOrder.id}/code`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = (await response.json()) as PickupCodeResponse;

      if (!response.ok || !data.order || !data.code) {
        if (data.order) {
          setPickupOrder(data.order);
          if (!data.order.phoneMasked || data.retryAllowed) {
            setPhoneNumber("");
            setSmsCode("");
          }
        }
        throw new Error(data.message || "获取验证码失败，请稍后重试");
      }

      setPickupOrder(data.order);
      setSmsCode(data.code);
      setFormMessage("验证码已获取，使用时长已开始计算。");
    } catch (error) {
      setFormMessage(error instanceof Error ? error.message : "获取验证码失败，请稍后重试");
    } finally {
      setCodeLoading(false);
    }
  }

  return (
    <main className="page pickup-page">
      <section className="mobile-shell">
        <header className="hero">
          <p className="eyebrow">闲鱼订单自助领取</p>
          <h1>公考雷达会员使用入口</h1>
          <p className="subtle">
            输入闲鱼订单号，领取手机号并获取验证码。售后请通过闲鱼留言处理。
          </p>
        </header>

        <form className="panel" onSubmit={handleCreatePickupOrder}>
          <label className="field">
            <span>闲鱼订单号</span>
            <input
              inputMode="numeric"
              maxLength={20}
              pattern={ORDER_NO_PATTERN.source}
              value={orderNo}
              onChange={(event) => setOrderNo(event.target.value.replace(/\D/g, ""))}
              placeholder="请输入18-20位订单号"
            />
          </label>

          <div className="field">
            <span>购买规格</span>
            <div className="spec-options" role="radiogroup" aria-label="购买规格">
              {PRODUCT_SPECS.map((spec) => (
                <label className="spec-option" key={spec.code} data-selected={specCode === spec.code}>
                  <input
                    type="radio"
                    name="specCode"
                    value={spec.code}
                    checked={specCode === spec.code}
                    onChange={() => setSpecCode(spec.code)}
                  />
                  <strong>{spec.name}</strong>
                </label>
              ))}
            </div>
          </div>

          <label className="check-row">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(event) => setAgreed(event.target.checked)}
            />
            <span>我已在闲鱼付款，并同意按购买时长使用。</span>
          </label>

          <button type="submit" className="primary-action" disabled={submitting}>
            {submitting ? "校验中" : "进入领取"}
          </button>
          {formMessage ? <p className="form-message">{formMessage}</p> : null}
        </form>

        {pickupOrder ? (
          <section className="pickup-result">
            <div>
              <span>订单状态</span>
              <strong>{pickupStatusText(pickupOrder.status)}</strong>
            </div>
            <div>
              <span>购买规格</span>
              <strong>{pickupOrder.spec.name}</strong>
            </div>
            {pickupOrder.phoneMasked ? (
              <div>
                <span>已分配手机号</span>
                <strong>{phoneNumber || pickupOrder.phoneMasked}</strong>
              </div>
            ) : null}
            <button
              type="button"
              className="secondary-action"
              disabled={phoneLoading || Boolean(phoneNumber)}
              onClick={() => void handleGetPhone()}
            >
              {phoneLoading ? "获取中" : phoneNumber ? "手机号已获取" : "获取手机号"}
            </button>
            {phoneNumber ? (
              <p>请使用上方手机号登录公考雷达并触发验证码。售后请通过闲鱼留言处理。</p>
            ) : (
              <p>下一步将分配可用手机号。售后请通过闲鱼留言处理。</p>
            )}
            {phoneNumber || pickupOrder.phoneMasked ? (
              <button
                type="button"
                className="primary-action"
                disabled={codeLoading || Boolean(smsCode)}
                onClick={() => void handleGetCode()}
              >
                {codeLoading ? "获取中" : smsCode ? "验证码已获取" : "获取验证码"}
              </button>
            ) : null}
            {smsCode ? (
              <div className="code-box">
                <span>验证码</span>
                <strong>{smsCode}</strong>
                <small>到期时间：{formatDateTime(pickupOrder.useExpireAt)}</small>
              </div>
            ) : null}
          </section>
        ) : null}

        <section className="status-grid" aria-label="领取流程">
          <div>
            <strong>1</strong>
            <span>获取手机号</span>
          </div>
          <div>
            <strong>2</strong>
            <span>触发验证码</span>
          </div>
          <div>
            <strong>3</strong>
            <span>查看倒计时</span>
          </div>
        </section>

        <section className="api-status" data-status={apiStatus}>
          <span className="status-dot" />
          <div>
            <strong>
              {apiStatus === "checking"
                ? "正在检查服务"
                : apiStatus === "online"
                  ? "发货服务在线"
                  : "发货服务未连接"}
            </strong>
            <p>
              {apiStatus === "online"
                ? `后端接口连接正常${apiCheckedAt ? `，检查时间 ${apiCheckedAt}` : ""}`
                : "如果长时间无法连接，请稍后重试或通过闲鱼留言。"}
            </p>
          </div>
        </section>
      </section>
    </main>
  );
}

function AdminLoginPage() {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (getAdminToken()) {
      window.location.href = "/admin";
    }
  }, []);

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setMessage("");

    try {
      const response = await fetch(`${API_BASE}/admin/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        token?: string;
        message?: string;
      };

      if (!response.ok || !data.token) {
        throw new Error(data.message || "登录失败");
      }

      window.localStorage.setItem(ADMIN_TOKEN_KEY, data.token);
      window.location.href = "/admin";
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "登录失败");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="page admin-page">
      <form className="login-card" onSubmit={handleLogin}>
        <p className="eyebrow">管理员后台</p>
        <h1>登录</h1>
        <label className="field">
          <span>账号</span>
          <input value={username} onChange={(event) => setUsername(event.target.value)} />
        </label>
        <label className="field">
          <span>密码</span>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="请输入密码"
          />
        </label>
        <button type="submit" className="primary-action" disabled={submitting}>
          {submitting ? "登录中" : "登录"}
        </button>
        {message ? <p className="form-message">{message}</p> : null}
      </form>
    </main>
  );
}

function AdminDashboardPage() {
  const [phones, setPhones] = useState<PhoneRecord[]>([]);
  const [orders, setOrders] = useState<AdminOrderRecord[]>([]);
  const [orderMetrics, setOrderMetrics] = useState<AdminOrderMetric[]>([]);
  const [accessLogs, setAccessLogs] = useState<AdminAccessLog[]>([]);
  const [accessLogMetrics, setAccessLogMetrics] = useState<AdminAccessLogMetric[]>([]);
  const [phone, setPhone] = useState("");
  const [memberExpireAt, setMemberExpireAt] = useState("");
  const [remark, setRemark] = useState("");
  const [manualCodeOrderNo, setManualCodeOrderNo] = useState("");
  const [manualSmsCode, setManualSmsCode] = useState("");
  const [orderKeyword, setOrderKeyword] = useState("");
  const [logOrderNo, setLogOrderNo] = useState("");
  const [logAction, setLogAction] = useState("");
  const [logResult, setLogResult] = useState("");
  const [abnormalOnly, setAbnormalOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [logsLoading, setLogsLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [pendingOrderAction, setPendingOrderAction] = useState<PendingOrderAction | null>(null);
  const [pendingOrderReason, setPendingOrderReason] = useState("");

  async function loadPhones() {
    if (!getAdminToken()) {
      window.location.href = "/admin/login";
      return;
    }

    setLoading(true);
    setMessage("");
    try {
      const data = await fetchPhones();
      setPhones(data.phones);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "获取手机号列表失败");
    } finally {
      setLoading(false);
    }
  }

  async function loadOrders() {
    if (!getAdminToken()) {
      window.location.href = "/admin/login";
      return;
    }

    setOrdersLoading(true);
    setMessage("");
    try {
      const data = await fetchOrders();
      setOrders(data.orders);
      setOrderMetrics(data.metrics);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "获取订单列表失败");
    } finally {
      setOrdersLoading(false);
    }
  }

  async function loadAccessLogs(
    filters = {
      orderNo: logOrderNo.trim(),
      action: logAction,
      result: logResult,
      abnormalOnly,
    },
  ) {
    if (!getAdminToken()) {
      window.location.href = "/admin/login";
      return;
    }

    setLogsLoading(true);
    setMessage("");
    try {
      const data = await fetchAccessLogs({
        orderNo: filters.orderNo,
        action: filters.action,
        result: filters.result,
        abnormalOnly: filters.abnormalOnly,
      });
      setAccessLogs(data.logs);
      setAccessLogMetrics(data.metrics);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "获取操作日志失败");
    } finally {
      setLogsLoading(false);
    }
  }

  async function loadAdminData() {
    await Promise.all([loadPhones(), loadOrders(), loadAccessLogs()]);
  }

  useEffect(() => {
    void loadAdminData();
  }, []);

  const metrics = useMemo(() => {
    const byStatus = (status: PhoneStatus) => phones.filter((item) => item.status === status).length;
    return [
      ["可用手机号", String(byStatus("AVAILABLE"))],
      ["使用中", String(byStatus("IN_USE"))],
      ["冷却中", String(byStatus("COOLDOWN") + byStatus("SHORT_COOLDOWN"))],
      ["待人工", String(byStatus("ABNORMAL") + byStatus("NEEDS_CHECK"))],
    ];
  }, [phones]);

  const orderSummary = useMemo(() => {
    const countByStatus = (status: PickupOrderStatus) =>
      orderMetrics.find((item) => item.status === status)?.count ?? 0;
    return [
      ["等待验证码", String(countByStatus("WAITING_CODE"))],
      ["使用中订单", String(countByStatus("IN_USE"))],
      ["需人工处理", String(countByStatus("MANUAL_REQUIRED"))],
      ["已关闭/过期", String(countByStatus("CLOSED") + countByStatus("EXPIRED"))],
    ];
  }, [orderMetrics]);

  const filteredOrders = useMemo(() => {
    const keyword = orderKeyword.trim();
    if (!keyword) return orders;
    return orders.filter((item) => item.orderNo.includes(keyword));
  }, [orderKeyword, orders]);

  const accessLogSummary = useMemo(() => {
    const countByResult = (result: AccessResult) =>
      accessLogMetrics.find((item) => item.result === result)?.count ?? 0;
    return [
      ["成功日志", String(countByResult("SUCCESS"))],
      ["失败日志", String(countByResult("FAILED"))],
      ["受限日志", String(countByResult("LIMITED"))],
      ["转人工", String(countByResult("MANUAL_REQUIRED"))],
    ];
  }, [accessLogMetrics]);

  async function handleFilterAccessLogs(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await loadAccessLogs();
  }

  async function handleResetAccessLogs() {
    setLogOrderNo("");
    setLogAction("");
    setLogResult("");
    setAbnormalOnly(false);
    await loadAccessLogs({ orderNo: "", action: "", result: "", abnormalOnly: false });
  }

  async function handleViewOrderLogs(orderNo: string) {
    setLogOrderNo(orderNo);
    setLogAction("");
    setLogResult("");
    setAbnormalOnly(false);
    await loadAccessLogs({ orderNo, action: "", result: "", abnormalOnly: false });
  }

  function handleLocateOrder(orderNo: string | null) {
    if (!orderNo) return;
    setOrderKeyword(orderNo);
    window.setTimeout(() => {
      document.querySelector(".order-list")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 0);
  }

  async function handleCreatePhone(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");

    try {
      const response = await fetch(`${API_BASE}/admin/phones`, {
        method: "POST",
        headers: getAdminHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          phone,
          memberExpireAt,
          remark: remark || undefined,
        }),
      });
      const data = (await response.json()) as { ok: boolean; message?: string };

      if (response.status === 401) {
        redirectToAdminLogin();
        return;
      }

      if (!response.ok) {
        throw new Error(data.message || "新增手机号失败");
      }

      setPhone("");
      setMemberExpireAt("");
      setRemark("");
      setMessage("手机号已新增");
      await loadAdminData();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "新增手机号失败");
    } finally {
      setSaving(false);
    }
  }

  async function handleManualSmsCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");

    try {
      const response = await fetch(`${API_BASE}/admin/sms-codes/manual`, {
        method: "POST",
        headers: getAdminHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          orderNo: manualCodeOrderNo,
          code: manualSmsCode,
          reason: "后台手动补验证码",
        }),
      });
      const data = (await response.json()) as { ok: boolean; message?: string };

      if (response.status === 401) {
        redirectToAdminLogin();
        return;
      }

      if (!response.ok) {
        throw new Error(data.message || "手动补验证码失败");
      }

      setManualCodeOrderNo("");
      setManualSmsCode("");
      setMessage("验证码已补入，买家可以重新点击获取验证码");
      await loadAdminData();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "手动补验证码失败");
    } finally {
      setSaving(false);
    }
  }

  async function updatePhoneStatus(id: number, status: "AVAILABLE" | "ABNORMAL" | "DISABLED") {
    setMessage("");

    try {
      const response = await fetch(`${API_BASE}/admin/phones/${id}/status`, {
        method: "POST",
        headers: getAdminHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          status,
          reason: "后台手动调整状态",
        }),
      });
      const data = (await response.json()) as { ok: boolean; message?: string };

      if (response.status === 401) {
        redirectToAdminLogin();
        return;
      }

      if (!response.ok) {
        throw new Error(data.message || "状态更新失败");
      }

      setMessage("手机号状态已更新");
      await loadAdminData();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "状态更新失败");
    }
  }

  function getOrderActionConfirm(id: number, action: AdminOrderAction): PendingOrderAction | null {
    if (action === "BLACKLIST") {
      return {
        id,
        action,
        title: "确认拉黑订单",
        message: "拉黑后买家将不能继续自助领取，后续需要通过闲鱼留言人工处理。",
        confirmText: "确认拉黑",
      };
    }

    if (action === "CLOSE") {
      return {
        id,
        action,
        title: "确认关闭订单",
        message: "关闭后该订单不会继续自助流程，如需恢复需要再次手动重试。",
        confirmText: "确认关闭",
      };
    }

    return null;
  }

  async function performOrderAction(id: number, action: AdminOrderAction, reason?: string) {
    setPendingOrderAction(null);
    setPendingOrderReason("");
    setMessage("");

    try {
      const response = await fetch(`${API_BASE}/admin/orders/${id}/action`, {
        method: "POST",
        headers: getAdminHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          action,
          reason: reason?.trim() || "后台手动处理订单",
        }),
      });
      const data = (await response.json()) as { ok: boolean; message?: string };

      if (response.status === 401) {
        redirectToAdminLogin();
        return;
      }

      if (!response.ok) {
        throw new Error(data.message || "订单处理失败");
      }

      setMessage("订单状态已更新");
      await loadAdminData();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "订单处理失败");
    }
  }

  async function updateOrderAction(id: number, action: AdminOrderAction) {
    const confirmData = getOrderActionConfirm(id, action);
    if (confirmData) {
      setPendingOrderReason("");
      setPendingOrderAction(confirmData);
      return;
    }

    await performOrderAction(id, action);
  }

  async function runMaintenance() {
    setMessage("");

    try {
      const response = await fetch(`${API_BASE}/admin/maintenance/run`, {
        method: "POST",
        headers: getAdminHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({}),
      });
      const data = (await response.json()) as {
        ok: boolean;
        message?: string;
        result?: {
          expiredOrders: number;
          releasedPhones: number;
          expiredSmsCodes: number;
        };
      };

      if (response.status === 401) {
        redirectToAdminLogin();
        return;
      }

      if (!response.ok || !data.result) {
        throw new Error(data.message || "维护任务执行失败");
      }

      setMessage(
        `维护完成：过期订单 ${data.result.expiredOrders}，恢复手机号 ${data.result.releasedPhones}，过期验证码 ${data.result.expiredSmsCodes}`,
      );
      await loadAdminData();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "维护任务执行失败");
    }
  }

  return (
    <main className="admin-layout">
      <aside className="sidebar">
        <h1>自助发货后台</h1>
        <nav>
          <a className="active">概览</a>
          <a>手机号资源</a>
          <a>订单记录</a>
          <a>操作日志</a>
          <a>异常处理</a>
        </nav>
      </aside>
      <section className="workspace">
        <header className="workspace-header">
          <div>
            <p className="eyebrow">MVP 控制台</p>
            <h2>手机号资源池</h2>
          </div>
          <div className="header-actions">
            <button type="button" className="secondary-action" onClick={() => void loadAdminData()}>
              刷新
            </button>
            <button type="button" className="secondary-action" onClick={() => void runMaintenance()}>
              维护
            </button>
            <button type="button" className="text-action" onClick={redirectToAdminLogin}>
              退出
            </button>
          </div>
        </header>

        <div className="metrics">
          {metrics.map(([label, value]) => (
            <article className="metric" key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
            </article>
          ))}
        </div>

        <div className="metrics order-metrics">
          {orderSummary.map(([label, value]) => (
            <article className="metric" key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
            </article>
          ))}
        </div>

        <div className="metrics order-metrics">
          {accessLogSummary.map(([label, value]) => (
            <article className="metric" key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
            </article>
          ))}
        </div>

        <section className="admin-grid">
          <form className="table-panel admin-form" onSubmit={handleCreatePhone}>
            <h3>新增手机号</h3>
            <label className="field">
              <span>手机号</span>
              <input
                inputMode="numeric"
                maxLength={11}
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="请输入11位手机号"
              />
            </label>
            <label className="field">
              <span>会员到期时间</span>
              <input
                type="datetime-local"
                value={memberExpireAt}
                onChange={(event) => setMemberExpireAt(event.target.value)}
              />
            </label>
            <label className="field">
              <span>备注</span>
              <input
                value={remark}
                onChange={(event) => setRemark(event.target.value)}
                placeholder="可选"
              />
            </label>
            <button type="submit" className="primary-action" disabled={saving}>
              {saving ? "保存中" : "保存手机号"}
            </button>
            {message ? <p className="form-message">{message}</p> : null}
          </form>

          <form className="table-panel admin-form" onSubmit={handleManualSmsCode}>
            <h3>手动补验证码</h3>
            <label className="field">
              <span>订单号</span>
              <input
                inputMode="numeric"
                maxLength={20}
                value={manualCodeOrderNo}
                onChange={(event) => setManualCodeOrderNo(event.target.value.replace(/\D/g, ""))}
                placeholder="等待验证码的订单号"
              />
            </label>
            <label className="field">
              <span>验证码</span>
              <input
                inputMode="numeric"
                maxLength={8}
                value={manualSmsCode}
                onChange={(event) => setManualSmsCode(event.target.value.replace(/\D/g, ""))}
                placeholder="4-8位数字"
              />
            </label>
            <button type="submit" className="primary-action" disabled={saving}>
              {saving ? "补入中" : "补验证码"}
            </button>
          </form>

          <section className="table-panel phone-list">
            <h3>手机号列表</h3>
            {loading ? (
              <p>正在加载...</p>
            ) : phones.length === 0 ? (
              <p>暂无手机号资源。</p>
            ) : (
              <div className="data-table" role="table">
                <div className="data-row data-head" role="row">
                  <span>手机号</span>
                  <span>状态</span>
                  <span>到期时间</span>
                  <span>备注</span>
                  <span>操作</span>
                </div>
                {phones.map((item) => (
                  <div className="data-row" role="row" key={item.id}>
                    <span>{item.phoneMasked}</span>
                    <span>
                      <mark>{statusText(item.status)}</mark>
                    </span>
                    <span>{formatDateTime(item.memberExpireAt)}</span>
                    <span>{item.remark || "-"}</span>
                    <span className="row-actions">
                      {item.status === "AVAILABLE" ? (
                        <>
                          <button
                            type="button"
                            className="text-action"
                            onClick={() => void updatePhoneStatus(item.id, "ABNORMAL")}
                          >
                            标异常
                          </button>
                          <button
                            type="button"
                            className="text-action danger"
                            onClick={() => void updatePhoneStatus(item.id, "DISABLED")}
                          >
                            停用
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="text-action"
                          onClick={() => void updatePhoneStatus(item.id, "AVAILABLE")}
                        >
                          恢复
                        </button>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </section>

        <section className="table-panel order-list">
          <div className="panel-title-row">
            <h3>订单记录与异常处理</h3>
            <div className="log-filter">
              <input
                inputMode="numeric"
                value={orderKeyword}
                onChange={(event) => setOrderKeyword(event.target.value.replace(/\D/g, ""))}
                placeholder="筛选订单号"
              />
              <button type="button" className="text-action" onClick={() => setOrderKeyword("")}>
                清除
              </button>
            </div>
          </div>
          {ordersLoading ? (
            <p>正在加载...</p>
          ) : filteredOrders.length === 0 ? (
            <p>暂无订单记录。</p>
          ) : (
            <div className="data-table order-table" role="table">
              <div className="data-row data-head" role="row">
                <span>订单号</span>
                <span>状态</span>
                <span>规格</span>
                <span>手机号</span>
                <span>次数</span>
                <span>使用到期</span>
                <span>更新时间</span>
                <span>操作</span>
              </div>
              {filteredOrders.map((item) => (
                <div className="data-row" role="row" key={item.id}>
                  <span>{item.orderNo}</span>
                  <span>
                    <mark data-alert={item.manualFlag || item.blacklistedFlag}>
                      {pickupStatusText(item.status)}
                    </mark>
                  </span>
                  <span>{item.spec.name}</span>
                  <span>{item.phoneMasked || "-"}</span>
                  <span>{item.phoneRetryCount}/3</span>
                  <span>{formatDateTime(item.useExpireAt)}</span>
                  <span>{formatDateTime(item.updatedAt)}</span>
                  <span className="row-actions">
                    {["MANUAL_REQUIRED", "CLOSED", "BLACKLISTED"].includes(item.status) ? (
                      <button
                        type="button"
                        className="text-action"
                        onClick={() => void updateOrderAction(item.id, "ALLOW_RETRY")}
                      >
                        重试
                      </button>
                    ) : null}
                    {item.status !== "CLOSED" ? (
                      <button
                        type="button"
                        className="text-action"
                        onClick={() => void updateOrderAction(item.id, "CLOSE")}
                      >
                        关闭
                      </button>
                    ) : null}
                    {item.status !== "BLACKLISTED" ? (
                      <button
                        type="button"
                        className="text-action danger"
                        onClick={() => void updateOrderAction(item.id, "BLACKLIST")}
                      >
                        拉黑
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="text-action"
                      onClick={() => void handleViewOrderLogs(item.orderNo)}
                    >
                      查日志
                    </button>
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="table-panel log-list">
          <div className="panel-title-row">
            <h3>操作日志</h3>
            <form className="log-filter" onSubmit={(event) => void handleFilterAccessLogs(event)}>
              <input
                inputMode="numeric"
                value={logOrderNo}
                onChange={(event) => setLogOrderNo(event.target.value.replace(/\D/g, ""))}
                placeholder="订单号筛选"
              />
              <select value={logAction} onChange={(event) => setLogAction(event.target.value)}>
                <option value="">全部动作</option>
                <option value="VALIDATE_ORDER">订单校验</option>
                <option value="GET_PHONE">获取手机号</option>
                <option value="GET_CODE">获取验证码</option>
                <option value="ADMIN_ACTION">后台操作</option>
              </select>
              <select value={logResult} onChange={(event) => setLogResult(event.target.value)}>
                <option value="">全部结果</option>
                <option value="SUCCESS">成功</option>
                <option value="FAILED">失败</option>
                <option value="LIMITED">受限</option>
                <option value="MANUAL_REQUIRED">转人工</option>
              </select>
              <label className="compact-check">
                <input
                  type="checkbox"
                  checked={abnormalOnly}
                  onChange={(event) => setAbnormalOnly(event.target.checked)}
                />
                <span>只看异常</span>
              </label>
              <button type="submit" className="text-action">
                查询
              </button>
              <button type="button" className="text-action" onClick={() => void handleResetAccessLogs()}>
                重置
              </button>
            </form>
          </div>
          {logsLoading ? (
            <p>正在加载...</p>
          ) : accessLogs.length === 0 ? (
            <p>暂无操作日志。</p>
          ) : (
            <div className="data-table log-table" role="table">
              <div className="data-row data-head" role="row">
                <span>时间</span>
                <span>订单号</span>
                <span>动作</span>
                <span>结果</span>
                <span>订单状态</span>
                <span>手机号</span>
                <span>说明</span>
                <span>操作</span>
              </div>
              {accessLogs.map((item) => (
                <div className="data-row" role="row" key={item.id}>
                  <span>{formatDateTime(item.createdAt)}</span>
                  <span>{item.orderNo || "-"}</span>
                  <span>{accessActionText(item.action)}</span>
                  <span>
                    <mark data-alert={item.result !== "SUCCESS"}>{accessResultText(item.result)}</mark>
                  </span>
                  <span>{item.orderStatus ? pickupStatusText(item.orderStatus) : "-"}</span>
                  <span>{item.phoneMasked || "-"}</span>
                  <span>{item.message || "-"}</span>
                  <span className="row-actions">
                    {item.orderNo ? (
                      <button
                        type="button"
                        className="text-action"
                        onClick={() => handleLocateOrder(item.orderNo)}
                      >
                        定位订单
                      </button>
                    ) : (
                      "-"
                    )}
                    {item.orderId && item.result !== "SUCCESS" ? (
                      <>
                        <button
                          type="button"
                          className="text-action"
                          onClick={() => void updateOrderAction(item.orderId!, "ALLOW_RETRY")}
                        >
                          重试
                        </button>
                        <button
                          type="button"
                          className="text-action"
                          onClick={() => void updateOrderAction(item.orderId!, "CLOSE")}
                        >
                          关闭
                        </button>
                        <button
                          type="button"
                          className="text-action danger"
                          onClick={() => void updateOrderAction(item.orderId!, "BLACKLIST")}
                        >
                          拉黑
                        </button>
                      </>
                    ) : null}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </section>
      {pendingOrderAction ? (
        <div className="modal-backdrop" role="presentation">
          <section className="confirm-dialog" role="dialog" aria-modal="true">
            <h3>{pendingOrderAction.title}</h3>
            <p>{pendingOrderAction.message}</p>
            <label className="field confirm-reason">
              <span>处理原因</span>
              <textarea
                value={pendingOrderReason}
                onChange={(event) => setPendingOrderReason(event.target.value)}
                placeholder="可选，建议填写便于后续复盘"
                maxLength={200}
              />
            </label>
            <div className="confirm-actions">
              <button
                type="button"
                className="text-action"
                onClick={() => {
                  setPendingOrderAction(null);
                  setPendingOrderReason("");
                }}
              >
                取消
              </button>
              <button
                type="button"
                className={
                  pendingOrderAction.action === "BLACKLIST" ? "text-action danger" : "primary-action"
                }
                onClick={() =>
                  void performOrderAction(
                    pendingOrderAction.id,
                    pendingOrderAction.action,
                    pendingOrderReason,
                  )
                }
              >
                {pendingOrderAction.confirmText}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </main>
  );
}

function App() {
  const route = getRoute();
  if (route === "admin-login") return <AdminLoginPage />;
  if (route === "admin") return <AdminDashboardPage />;
  return <PickupPage />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
