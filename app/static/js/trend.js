import { fmtDelta, fmtTime, getJson, postJson, showToast, store } from "./api.js";

const tabCountEl = document.querySelector("#tab-count");
const trendSummaryEl = document.querySelector("#trend-summary");
const trendChartEl = document.querySelector("#trend-chart");
const historyCountEl = document.querySelector("#history-count");
const historyListEl = document.querySelector("#history-list");
const groupStatsEl = document.querySelector("#group-stats");
const expGroupEl = document.querySelector("#exp-group");
const ntcDeltaEl = document.querySelector("#ntc-delta");

const patientTrendTitleEl = document.querySelector("#patient-trend-title");
const patientTrendSummaryEl = document.querySelector("#patient-trend-summary");
const patientTrendChartEl = document.querySelector("#patient-trend-chart");

let sendActionRef = null;
let setActivePageRef = null;

function createSvg(ns, tag, attrs = {}) {
  const el = document.createElementNS(ns, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

export function renderTrendChart(recordsDesc) {
  const ns = "http://www.w3.org/2000/svg";
  trendChartEl.replaceChildren();
  const points = [...(recordsDesc || [])].slice(0, 18).reverse();
  const W = 660;
  const H = 200;
  const padL = 38;
  const padR = 20;
  const padT = 18;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  if (points.length === 0) {
    const txt = createSvg(ns, "text", {
      x: W / 2,
      y: H / 2 + 4,
      "text-anchor": "middle",
      fill: "#7d909b",
      "font-size": "13",
    });
    txt.textContent = "采集稳定帧并归档至少 1 条记录后自动生成 ΔT 纵向趋势折线";
    trendChartEl.appendChild(txt);
    return;
  }

  const maxVal = Math.max(3.2, ...points.map((p) => p.delta + 0.4));
  const minVal = Math.min(0.0, ...points.map((p) => p.delta - 0.2));
  const yOf = (v) => padT + ((maxVal - v) / Math.max(0.5, maxVal - minVal)) * plotH;
  const xOf = (i) => (points.length === 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW);

  for (const [thr, color, label] of [
    [1.0, "#f59e0b", "1.0°C 关注"],
    [2.2, "#ef4444", "2.2°C 告警"],
  ]) {
    if (thr >= minVal && thr <= maxVal) {
      const y = yOf(thr);
      trendChartEl.appendChild(
        createSvg(ns, "line", {
          x1: padL,
          y1: y,
          x2: W - padR,
          y2: y,
          stroke: color,
          "stroke-opacity": "0.55",
          "stroke-dasharray": "5 4",
          "stroke-width": "1.2",
        })
      );
      const t = createSvg(ns, "text", { x: W - padR - 66, y: y - 5, fill: color, "font-size": "10.5" });
      t.textContent = label;
      trendChartEl.appendChild(t);
    }
  }

  const coords = points.map((p, i) => [xOf(i), yOf(p.delta)]);
  if (coords.length >= 2) {
    const dStr = coords.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
    trendChartEl.appendChild(
      createSvg(ns, "path", {
        d: dStr,
        fill: "none",
        stroke: "#0f766e",
        "stroke-width": "2.6",
        "stroke-linejoin": "round",
        "stroke-linecap": "round",
      })
    );
  }

  points.forEach((rec, i) => {
    const [cx, cy] = coords[i];
    const color = rec.delta >= 2.2 ? "#ef4444" : rec.delta >= 1.0 ? "#f59e0b" : "#16a34a";
    const isActive = rec.npy_path && rec.npy_path === store.activeReplayPath;
    const circle = createSvg(ns, "circle", {
      cx: cx.toFixed(1),
      cy: cy.toFixed(1),
      r: isActive ? "6" : "4.5",
      fill: color,
      stroke: "#ffffff",
      "stroke-width": "2",
      style: "cursor:pointer",
    });
    const tip = document.createElementNS(ns, "title");
    tip.textContent = `${fmtTime(rec.time)} [${rec.group}] ΔT ${fmtDelta(rec.delta)}（点击复盘）`;
    circle.appendChild(tip);
    circle.addEventListener("click", () => replayRecord(rec));
    trendChartEl.appendChild(circle);
  });
}

/** 患者档案页专属 SQLite 纵向 ΔT 随访折线图（dsh 四级参考线：-0.6 / +0.6 / +2.2 / +2.55°C）。 */
export function renderPatientTrendChart(patientLabel, measurementsDesc) {
  if (!patientTrendChartEl) return;
  const ns = "http://www.w3.org/2000/svg";
  patientTrendChartEl.replaceChildren();

  const points = [...(measurementsDesc || [])]
    .filter((item) => Number.isFinite(Number(item?.metrics?.delta_t_c)))
    .sort((a, b) => String(a.captured_at || "").localeCompare(String(b.captured_at || "")));

  if (patientTrendTitleEl) {
    patientTrendTitleEl.textContent = patientLabel ? `患者随访 ΔT 趋势 · ${patientLabel}` : "患者随访 ΔT 趋势";
  }

  const W = 660;
  const H = 175;
  const padL = 42;
  const padR = 22;
  const padT = 18;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  if (points.length === 0) {
    if (patientTrendSummaryEl) patientTrendSummaryEl.textContent = "暂无可绘制的测量记录";
    const txt = createSvg(ns, "text", {
      x: W / 2,
      y: H / 2 + 4,
      "text-anchor": "middle",
      fill: "#7d909b",
      "font-size": "12.5",
    });
    txt.textContent = "该患者归档测量后将在此展示纵向 ΔT 随访趋势（支持多次复测追加）";
    patientTrendChartEl.appendChild(txt);
    return;
  }

  const deltas = points.map((p) => Number(p.metrics.delta_t_c));
  if (patientTrendSummaryEl) {
    if (points.length === 1) {
      patientTrendSummaryEl.textContent = `已记录 1 次 · 最新 ΔT ${fmtDelta(deltas[0])}（继续追加复测可观察趋势）`;
    } else {
      const diff = deltas[deltas.length - 1] - deltas[deltas.length - 2];
      const arrow = diff >= 0.35 ? "↑ 较上次升高" : diff <= -0.35 ? "↓ 较上次回落" : "→ 较上次平稳";
      patientTrendSummaryEl.textContent = `共 ${points.length} 次随访 · ${arrow}（${diff >= 0 ? "+" : ""}${diff.toFixed(2)}°C）`;
    }
  }

  const maxVal = Math.max(3.0, ...deltas.map((d) => d + 0.4));
  const minVal = Math.min(-1.0, ...deltas.map((d) => d - 0.3));
  const yOf = (v) => padT + ((maxVal - v) / Math.max(1.0, maxVal - minVal)) * plotH;
  const xOf = (i) => (points.length === 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW);

  for (const [thr, color, label] of [
    [-0.6, "#0284c7", "-0.6°C 低温"],
    [0.6, "#16a34a", "+0.6°C 可疑"],
    [2.2, "#f59e0b", "+2.2°C 预警"],
    [2.55, "#ef4444", "+2.55°C E002"],
  ]) {
    if (thr >= minVal && thr <= maxVal) {
      const y = yOf(thr);
      patientTrendChartEl.appendChild(
        createSvg(ns, "line", {
          x1: padL,
          y1: y,
          x2: W - padR,
          y2: y,
          stroke: color,
          "stroke-opacity": "0.5",
          "stroke-dasharray": "4 4",
          "stroke-width": "1.1",
        })
      );
      const t = createSvg(ns, "text", { x: W - padR - 74, y: y - 3, fill: color, "font-size": "10" });
      t.textContent = label;
      patientTrendChartEl.appendChild(t);
    }
  }

  const coords = points.map((p, i) => [xOf(i), yOf(Number(p.metrics.delta_t_c))]);
  if (coords.length >= 2) {
    const dStr = coords.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
    patientTrendChartEl.appendChild(
      createSvg(ns, "path", {
        d: dStr,
        fill: "none",
        stroke: "#0f766e",
        "stroke-width": "2.6",
        "stroke-linejoin": "round",
        "stroke-linecap": "round",
      })
    );
  }

  points.forEach((item, i) => {
    const [cx, cy] = coords[i];
    const lv = item.rule_result?.level || "normal";
    const color = lv === "high" ? "#ef4444" : lv === "suspicious" ? "#f59e0b" : lv === "cold" ? "#0284c7" : "#16a34a";
    const circle = createSvg(ns, "circle", {
      cx: cx.toFixed(1),
      cy: cy.toFixed(1),
      r: "5",
      fill: color,
      stroke: "#ffffff",
      "stroke-width": "2",
    });
    const tip = document.createElementNS(ns, "title");
    tip.textContent = `${fmtTime(item.captured_at)} · ${item.measurement_id} · ΔT ${fmtDelta(item.metrics.delta_t_c)} (${item.rule_result?.label || ""})`;
    circle.appendChild(tip);
    patientTrendChartEl.appendChild(circle);

    const lbl = createSvg(ns, "text", {
      x: cx.toFixed(1),
      y: String(H - 8),
      "text-anchor": "middle",
      fill: "#64748b",
      "font-size": "10",
    });
    lbl.textContent = `#${i + 1}`;
    patientTrendChartEl.appendChild(lbl);
  });
}

export async function replayRecord(rec) {
  if (!sendActionRef) return;
  const res = await sendActionRef("/api/replay", {
    npy_path: rec.npy_path,
    wound_px: rec.wound_px,
    ref_px: rec.ref_px,
  });
  if (res && res.ok) {
    store.activeReplayPath = rec.npy_path || "";
    store.importedMeasurement = null;
    store.importedAnalysis = null;
    if (setActivePageRef) setActivePageRef("screen");
    showToast(`已回载历史温度帧：${(rec.npy_path || "").split(/[\\/]/).pop()}`);
  } else {
    showToast(res?.error || "回载历史帧失败", true);
  }
}

export async function loadRecords(notify = false) {
  try {
    const data = await getJson("/api/records");
    if (!data || !data.ok) return;
    store.lastRecordsData = data;
    tabCountEl.textContent = String(data.total || 0);
    historyCountEl.textContent = `${data.total || 0} 条`;

    if (data.trend) {
      trendSummaryEl.textContent = data.trend.summary;
      trendSummaryEl.classList.toggle("is-alert", Boolean(data.trend.alert));
    }
    renderTrendChart(data.records || []);

    groupStatsEl.replaceChildren();
    const entries = Object.entries(data.groups || {});
    if (entries.length === 0) {
      const empty = document.createElement("p");
      empty.className = "empty-note";
      empty.textContent = "暂无实验归档数据。采集稳定温度帧后点击“归档记录”即可自动统计分组极差。";
      groupStatsEl.appendChild(empty);
    } else {
      for (const [gName, st] of entries) {
        const row = document.createElement("div");
        row.className = "group-row";
        const left = document.createElement("span");
        const ntcPart = st.ntc_mae !== null && st.ntc_mae !== undefined ? ` · NTC 误差 ${st.ntc_mae.toFixed(2)}°C` : "";
        left.textContent = `${gName} (n=${st.count}) 均 ${st.mean >= 0 ? "+" : ""}${st.mean.toFixed(2)}°C${ntcPart}`;
        const right = document.createElement("span");
        if (st.repeatability_ok === null || st.repeatability_ok === undefined) {
          right.className = "group-badge";
          right.textContent = "单次";
        } else if (st.repeatability_ok) {
          right.className = "group-badge is-ok";
          right.textContent = `极差 ${st.spread.toFixed(2)}°C 达标`;
        } else {
          right.className = "group-badge is-warn";
          right.textContent = `极差 ${st.spread.toFixed(2)}°C >0.3`;
        }
        row.append(left, right);
        groupStatsEl.appendChild(row);
      }
    }

    historyListEl.replaceChildren();
    const recs = (data.records || []).slice(0, 18);
    if (recs.length === 0) {
      const empty = document.createElement("p");
      empty.className = "empty-note";
      empty.textContent = "暂无 .npy 历史归档文件";
      historyListEl.appendChild(empty);
    } else {
      for (const rec of recs) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `list-card-btn ${rec.npy_path && rec.npy_path === store.activeReplayPath ? "is-active" : ""}`;
        const main = document.createElement("div");
        main.className = "list-card-main";
        const title = document.createElement("strong");
        title.textContent = `[${rec.group}]  ${fmtTime(rec.time)}`;
        const sub = document.createElement("small");
        const areaStr = rec.hot_area_mm2 ? ` · 面积 ${rec.hot_area_mm2}mm²` : "";
        const ntcStr = rec.ntc_delta !== null && rec.ntc_delta !== undefined ? ` · NTC ${rec.ntc_delta}°C` : "";
        sub.textContent = `L=${rec.distance_mm}mm · ${rec.frames_averaged}帧${areaStr}${ntcStr}`;
        main.append(title, sub);

        const pill = document.createElement("span");
        pill.className = `gate-pill ${rec.delta >= 2.2 ? "is-block" : rec.delta >= 1.0 ? "is-warn" : "is-pass"}`;
        pill.textContent = `${fmtDelta(rec.delta)} · 复盘`;
        btn.append(main, pill);
        btn.addEventListener("click", () => replayRecord(rec));
        historyListEl.appendChild(btn);
      }
    }
    if (notify) showToast("已刷新历史记录与验收统计");
  } catch (_err) {
    if (notify) showToast("刷新历史记录失败", true);
  }
}

function buildMarkdownReport() {
  const data = store.lastRecordsData;
  if (!data || !data.total) return "";
  const lines = [
    "### 创口温差初筛 — 课程验收重复性统计表",
    "",
    "| 实验分组 | 样本数 N | ΔT 均值 (°C) | 标准差 SD (°C) | 极差 Spread (°C) | 重复性判定 (≤0.30°C) | NTC 平均偏差 (°C) |",
    "|---|---:|---:|---:|---:|---|---:|",
  ];
  for (const [gName, st] of Object.entries(data.groups || {})) {
    const verdict =
      st.repeatability_ok === null || st.repeatability_ok === undefined ? "单次测量" : st.repeatability_ok ? "达标" : "超差";
    const ntc = st.ntc_mae !== null && st.ntc_mae !== undefined ? st.ntc_mae.toFixed(2) : "—";
    lines.push(
      `| ${gName} | ${st.count} | ${st.mean >= 0 ? "+" : ""}${st.mean.toFixed(2)} | ${st.sd.toFixed(3)} | ${st.spread.toFixed(2)} | ${verdict} | ${ntc} |`
    );
  }
  return lines.join("\n");
}

export async function copyMarkdownTable() {
  await loadRecords(false);
  const md = buildMarkdownReport();
  if (!md) {
    showToast("暂无可导出的验收记录，请先归档数据", true);
    return;
  }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(md);
    } else {
      const ta = document.createElement("textarea");
      ta.value = md;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    showToast("已复制 Markdown 验收统计表到剪贴板");
  } catch (_err) {
    showToast("剪贴板写入受限，请使用“下载 CSV”", true);
  }
}

export async function doSave() {
  const ntcRaw = ntcDeltaEl.value.trim();
  const payload = {
    group: expGroupEl.value,
    ntc_delta: ntcRaw === "" ? null : Number(ntcRaw),
  };
  const result = await postJson("/api/save", payload);
  if (result && result.ok) {
    showToast(`已归档 [${result.group}]（含 .npy 与 .png）`);
    loadRecords(false);
  } else {
    showToast(result?.error || "当前帧无法归档", true);
  }
}

export function initTrend({ sendAction, setActivePage }) {
  sendActionRef = sendAction;
  setActivePageRef = setActivePage;
}
