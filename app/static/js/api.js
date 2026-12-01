export const DEFAULT_WOUND = { x: 0.585, y: 0.433, w: 0.08, h: 0.1 };
export const DEFAULT_REF = { x: 0.28, y: 0.36, w: 0.14, h: 0.2 };

export const DETAIL_LABELS = {
  site: "创口部位",
  duration: "病程 / 持续时间",
  symptoms: "创面表现",
  treatment: "处理与用药史",
  notes: "其他备注",
};

export const REASON_LABEL = {
  offline_rule_mode: "离线规则模式",
  rule_violation: "安全校验已拦截",
  AUTH: "API 鉴权失败",
  ACCOUNT_QUOTA: "模型余额不足",
  RATE_LIMIT: "接口限流",
  llm_unavailable: "模型服务不可用",
};

export const store = {
  rois: {
    wound: { ...DEFAULT_WOUND },
    ref: { ...DEFAULT_REF },
  },
  drawMode: "wound",
  drag: null,
  autoFollow: true,
  viewMode: "original",
  hasTemperature: false,
  hasEstimatedTemp: false,
  measureState: "idle",
  stateVersion: 0,
  lastState: null,
  lastRecordsData: null,
  lastLiveSource: "synthetic",
  activeReplayPath: "",
  pinnedSpot: null,
  devices: [],

  activePage: "screen",
  importedMeasurement: null,
  importedAnalysis: null,
  clinicData: null,
  activeDraft: null,
  activePatientRef: "",
  focusEvidenceId: "",
  assistantRules: null,
  assistantConfig: null,
  assistantMessages: [],
  assistantBusy: false,
  pendingDetails: null,
};

let toastTimer = null;

export function showToast(text, isError = false) {
  const toastEl = document.querySelector("#toast");
  if (!toastEl) return;
  toastEl.textContent = text;
  toastEl.classList.toggle("is-err", Boolean(isError));
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, 3200);
}

function extractHttpError(data, status) {
  if (data && typeof data === "object") {
    if (typeof data.error === "string" && data.error) return data.error;
    if (data.error && typeof data.error.message === "string" && data.error.message) return data.error.message;
  }
  if (status === 403) return "请求被安全校验拒绝（非同源访问）";
  if (status === 413) return "上传数据超过大小限制";
  return `请求失败（HTTP ${status}）`;
}

async function parseJsonResponse(res) {
  let data = null;
  try {
    data = await res.json();
  } catch (_err) {
    data = null;
  }
  if (!res.ok) {
    const msg = extractHttpError(data, res.status);
    if (data && typeof data === "object") {
      if (data.ok === undefined) data.ok = false;
      if (!data.error) data.error = msg;
      return data;
    }
    return { ok: false, status: res.status, error: msg };
  }
  return data;
}

export async function getJson(url, options = {}) {
  const res = await fetch(url, { method: "GET", ...options });
  return parseJsonResponse(res);
}

export async function postJson(url, body, options = {}) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
    ...options,
  });
  return parseJsonResponse(res);
}

export function fmtDelta(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  return `${n >= 0 ? "+" : ""}${n.toFixed(2)}°C`;
}

export function fmtTime(s) {
  return String(s || "").replace("T", " ").slice(0, 16) || "—";
}

/** 将 ΔT 映射到 [-2.0°C, +4.0°C] 双极性标尺百分比位置。 */
export function deltaToGaugePct(dt) {
  const n = Number(dt);
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, ((n + 2.0) / 6.0) * 100));
}
