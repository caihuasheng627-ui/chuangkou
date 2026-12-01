import { deltaToGaugePct, fmtDelta, getJson, postJson, showToast, store } from "./api.js";
import { initAssistant, loadAssistantMeta, renderAssistantMessages, setAssistantOpen, updateAssistantContext } from "./assistant.js";
import { initCanvas, paint, setMode, updateScaleBar } from "./canvas.js";
import {
  handleImportJsonFile,
  initClinic,
  jumpToEvidence,
  loadClinic,
  loadExampleMeasurement,
  openSaveDraftModal,
  renderDraftDetail,
  renderImportedBanner,
  syncVisibleCameraOptions,
} from "./clinic.js";
import { copyMarkdownTable, doSave, initTrend, loadRecords } from "./trend.js";

const connBadgeEl = document.querySelector("#conn-badge");
const sourceEl = document.querySelector("#source");
const distanceEl = document.querySelector("#distance");
const emissivityEl = document.querySelector("#emissivity");
const distBtns = [...document.querySelectorAll(".dist-btn")];
const navBtns = [...document.querySelectorAll(".nav-item")];
const viewBtns = [...document.querySelectorAll("#view-tabs .seg-btn")];
const pages = {
  screen: document.querySelector("#page-screen"),
  reports: document.querySelector("#page-reports"),
  archive: document.querySelector("#page-archive"),
  trend: document.querySelector("#page-trend"),
  evidence: document.querySelector("#page-evidence"),
};

const topbarSaveDraftBtn = document.querySelector("#topbar-save-draft");
const themeToggleBtn = document.querySelector("#theme-toggle");
const themeLabelEl = document.querySelector("#theme-label");
const importedSaveDraftBtn = document.querySelector("#imported-save-draft");
const importedClearBtn = document.querySelector("#imported-clear");
const loadExampleBtn = document.querySelector("#load-example-btn");
const importJsonBtn = document.querySelector("#import-json-btn");
const importJsonFileEl = document.querySelector("#import-json-file");
const reportsNewDraftBtn = document.querySelector("#reports-new-draft");

const poseChipEl = document.querySelector("#pose-chip");
const viewHintEl = document.querySelector("#view-hint");
const weightWrap = document.querySelector("#weight-wrap");
const weightEl = document.querySelector("#weight");
const modeBannerEl = document.querySelector("#mode-banner");
const modeBannerTextEl = document.querySelector("#mode-banner-text");
const resumeLiveBtn = document.querySelector("#resume-live");

const autoBtn = document.querySelector("#auto");
const modeWoundBtn = document.querySelector("#mode-wound");
const modeRefBtn = document.querySelector("#mode-ref");
const alignPoseBtn = document.querySelector("#align-pose");
const measureBtn = document.querySelector("#measure");
const measureLabelEl = document.querySelector("#measure-label");
const labToggleBtn = document.querySelector("#lab-toggle");
const labDrawerEl = document.querySelector("#lab-drawer");
const expGroupEl = document.querySelector("#exp-group");
const ntcDeltaEl = document.querySelector("#ntc-delta");
const expGroupLabEl = document.querySelector("#exp-group-lab");
const ntcDeltaLabEl = document.querySelector("#ntc-delta-lab");
const saveBtn = document.querySelector("#save");
const saveLabBtn = document.querySelector("#save-lab");

const heroCardEl = document.querySelector("#hero-card");
const gradeEl = document.querySelector("#grade");
const stabilityEl = document.querySelector("#stability");
const deltaEl = document.querySelector("#delta");
const deltaMaxBadgeEl = document.querySelector("#delta-max-badge");
const gaugePinEl = document.querySelector("#gauge-pin");
const cardWoundValEl = document.querySelector("#card-wound-val");
const cardWoundSubEl = document.querySelector("#card-wound-sub");
const cardRefValEl = document.querySelector("#card-ref-val");
const cardRefSubEl = document.querySelector("#card-ref-sub");
const kpiExtraValEl = document.querySelector("#kpi-extra-val");
const kpiExtraSubEl = document.querySelector("#kpi-extra-sub");
const clinicalRuleBadgeEl = document.querySelector("#clinical-rule-badge");
const regionsEl = document.querySelector("#regions");
const messageEl = document.querySelector("#message");

const physicsBoxEl = document.querySelector("#physics-box");
const physicsBadgeEl = document.querySelector("#physics-badge");
const physAreaEl = document.querySelector("#phys-area");
const physDiamEl = document.querySelector("#phys-diam");
const physSlopeEl = document.querySelector("#phys-slope");
const physHaloEl = document.querySelector("#phys-halo");
const physElongEl = document.querySelector("#phys-elong");
const radialBarsEl = document.querySelector("#radial-bars");

const matrixTagEl = document.querySelector("#matrix-tag");
const calibToggleBtn = document.querySelector("#calib-toggle-btn");
const rawCalibPanelEl = document.querySelector("#raw-calib-panel");
const rawScaleEl = document.querySelector("#raw-scale");
const rawOffsetEl = document.querySelector("#raw-offset");
const rawCalibApplyBtn = document.querySelector("#raw-calib-apply");
const probeBtn = document.querySelector("#probe-btn");
const probeOutputEl = document.querySelector("#probe-output");
const linesEl = document.querySelector("#lines");

const draftModalEl = document.querySelector("#draft-modal");
const assistantDrawerEl = document.querySelector("#assistant-drawer");

let pollTimer = null;
let paintTimer = null;
let cachedLineKeys = "";
let cachedLineDds = [];
let lastSyncedSource = "";
let sourceUserPending = false;
let calibDirty = false;

async function sendAction(url, body) {
  const ver = ++store.stateVersion;
  const res = await postJson(url, body);
  if (res && res.state && ver === store.stateVersion) {
    renderState(res.state);
  }
  return res;
}

function applyTheme(theme) {
  const next = theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = next;
  if (themeLabelEl) {
    themeLabelEl.textContent = next === "dark" ? "亮色" : "暗色";
  }
  try {
    localStorage.setItem("chuangkou_theme", next);
  } catch (_err) {
    // 忽略
  }
}

function initTheme() {
  let saved = "light";
  try {
    saved = localStorage.getItem("chuangkou_theme") || "light";
  } catch (_err) {
    saved = "light";
  }
  applyTheme(saved);
}

function syncDistPresets(mm) {
  const val = Math.round(Number(mm) || 300);
  for (const btn of distBtns) {
    btn.classList.toggle("is-on", Number(btn.dataset.mm) === val);
  }
}

function syncViewTabs(mode) {
  for (const btn of viewBtns) {
    btn.classList.toggle("is-on", btn.dataset.view === mode);
  }
}

function syncPaintLoop() {
  const shouldRun = store.activePage === "screen" && !document.hidden;
  if (shouldRun && !paintTimer) {
    paintTimer = setInterval(paint, 400);
  } else if (!shouldRun && paintTimer) {
    clearInterval(paintTimer);
    paintTimer = null;
  }
}

function setActivePage(name) {
  if (!pages[name]) return;
  store.activePage = name;
  for (const btn of navBtns) {
    btn.classList.toggle("is-on", btn.dataset.page === name);
  }
  for (const [key, panel] of Object.entries(pages)) {
    panel.classList.toggle("is-on", key === name);
  }
  if (name === "reports" || name === "archive" || name === "evidence") {
    loadClinic(false);
  }
  if (name === "trend") {
    loadRecords(false);
  }
  if (name === "screen") {
    setTimeout(paint, 30);
    scheduleTick(0);
  }
  syncPaintLoop();
  updateAssistantContext();
}

async function loadDevices(notify = false) {
  const previous = sourceEl.value;
  try {
    const data = await getJson("/api/devices");
    const devices = data.devices || [];
    store.devices = devices;
    syncVisibleCameraOptions(devices);

    const presets = [
      ...devices.map((item) => ({ value: item.id, label: item.label })),
      { value: "window:camera", label: "抓拍 Windows 相机窗口（兜底）" },
      { value: "file", label: "回放测试视频（伪彩 + OSD 双锚点反演）" },
      { value: "synthetic", label: "自检合成温度（+3.3 °C · 档 2）" },
      { value: "synthetic:mild", label: "自检模拟偏热（+1.4 °C · 档 1）" },
      { value: "synthetic:baseline", label: "自检空手基线（档 0）" },
    ];
    sourceEl.replaceChildren();
    for (const item of presets) {
      const opt = document.createElement("option");
      opt.value = item.value;
      opt.textContent = item.label;
      sourceEl.appendChild(opt);
    }
    const names = [...sourceEl.options];
    let state = {};
    try {
      state = await getJson("/api/state");
    } catch (_err) {
      state = {};
    }
    const active = names.find((item) => item.value === state.source);
    const keep = names.find((item) => item.value === previous);
    const thermal = names.find((item) => /UVC|HIK|THERMAL/i.test(item.textContent));
    if (sourceUserPending && keep) sourceEl.value = previous;
    else if (active) {
      sourceEl.value = active.value;
      lastSyncedSource = active.value;
    } else if (keep) sourceEl.value = previous;
    else if (thermal) sourceEl.value = thermal.value;
    if (notify) {
      showToast(`已刷新来源列表（检测到 ${devices.length} 路摄像头）`);
    }
  } catch (_err) {
    if (notify) showToast("刷新设备列表失败，请检查本机服务", true);
  }
}

function renderRegions(regions, selectedIndex) {
  if (!regions || regions.length <= 1 || !store.autoFollow) {
    regionsEl.hidden = true;
    regionsEl.replaceChildren();
    return;
  }
  regionsEl.hidden = false;
  regionsEl.replaceChildren();
  regions.forEach((r, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `region-btn ${idx === selectedIndex ? "is-active" : ""}`;
    btn.dataset.idx = String(idx);
    btn.textContent = `热区 #${idx + 1} (+${r.delta.toFixed(1)}°C)`;
    regionsEl.appendChild(btn);
  });
}

function renderPhysics(physics) {
  if (!physics || !physics.radial_profile || physics.radial_profile.length === 0) {
    physicsBoxEl.hidden = true;
    return;
  }
  physicsBoxEl.hidden = false;
  physicsBadgeEl.textContent = physics.pattern || "—";
  physAreaEl.textContent = `${physics.fwhm_area_mm2.toFixed(1)} mm²`;
  physDiamEl.textContent = `等效直径 Ø ${physics.equiv_diam_mm.toFixed(1)} mm`;
  physSlopeEl.textContent = `${physics.decay_slope.toFixed(2)} °C/mm`;
  physHaloEl.textContent = `${physics.halo_ratio.toFixed(2)} ×`;
  physElongEl.textContent = `${physics.elongation.toFixed(2)}`;

  radialBarsEl.replaceChildren();
  const maxDt = Math.max(1.5, ...physics.radial_profile.map((p) => Math.max(0, p.delta)));
  for (const item of physics.radial_profile) {
    const row = document.createElement("div");
    row.className = "radial-row";
    const rLabel = document.createElement("span");
    rLabel.textContent = `r=${item.r_mm.toFixed(1)}mm`;
    const track = document.createElement("div");
    track.className = "radial-track";
    const fill = document.createElement("div");
    fill.className = "radial-fill";
    const pct = Math.min(100, Math.max(2, (Math.max(0, item.delta) / maxDt) * 100));
    fill.style.width = `${pct.toFixed(1)}%`;
    track.appendChild(fill);
    const dLabel = document.createElement("span");
    dLabel.textContent = `${item.delta >= 0 ? "+" : ""}${item.delta.toFixed(2)}°C`;
    row.append(rLabel, track, dLabel);
    radialBarsEl.appendChild(row);
  }
}

function renderClinicalPreview(state) {
  clinicalRuleBadgeEl.classList.remove("is-pass", "is-warn", "is-block");
  if (store.importedAnalysis) {
    if (store.importedAnalysis.ok && store.importedAnalysis.rule_result) {
      const lv = store.importedAnalysis.rule_result.level;
      clinicalRuleBadgeEl.classList.add(lv === "normal" ? "is-pass" : "is-warn");
      clinicalRuleBadgeEl.textContent = store.importedAnalysis.rule_result.label;
    } else {
      clinicalRuleBadgeEl.classList.add("is-block");
      clinicalRuleBadgeEl.textContent = "门禁阻断";
    }
    return;
  }
  if (!state.has_temperature || state.delta === null || state.delta === undefined) {
    clinicalRuleBadgeEl.classList.add("is-block");
    clinicalRuleBadgeEl.textContent = "无温度矩阵（门禁阻断）";
    return;
  }
  if (state.unstable || (state.frame_count || 0) < 5) {
    clinicalRuleBadgeEl.classList.add("is-block");
    clinicalRuleBadgeEl.textContent = state.unstable ? "画面波动（阻断）" : `稳态累积 ${state.frame_count || 0}/5 帧`;
    return;
  }
  const d = Number(state.delta);
  if (d < -0.6) {
    clinicalRuleBadgeEl.classList.add("is-warn");
    clinicalRuleBadgeEl.textContent = "局部低温（警惕灌注不足）";
  } else if (d < 0.6) {
    clinicalRuleBadgeEl.classList.add("is-pass");
    clinicalRuleBadgeEl.textContent = "未见明显热异常";
  } else if (d < 2.2) {
    clinicalRuleBadgeEl.classList.add("is-warn");
    clinicalRuleBadgeEl.textContent = "可疑炎症（建议复测）";
  } else {
    clinicalRuleBadgeEl.classList.add("is-warn");
    clinicalRuleBadgeEl.textContent = "显著热异常（感染风险增高）";
  }
}

/** 仅当键值结构或文本变化时局部更新 <dl id="lines">，保留用户鼠标选中复制能力。 */
function updateParamLines(rows) {
  const keySig = rows.map(([k]) => k).join("|");
  if (keySig !== cachedLineKeys) {
    cachedLineKeys = keySig;
    cachedLineDds = [];
    linesEl.replaceChildren();
    for (const [name, value] of rows) {
      const dt = document.createElement("dt");
      dt.textContent = name;
      const dd = document.createElement("dd");
      dd.textContent = value;
      linesEl.append(dt, dd);
      cachedLineDds.push(dd);
    }
    return;
  }
  rows.forEach(([, value], idx) => {
    const dd = cachedLineDds[idx];
    if (dd && dd.textContent !== value) {
      dd.textContent = value;
    }
  });
}

function renderState(state) {
  store.lastState = state;
  store.hasTemperature = Boolean(state.has_temperature);
  store.hasEstimatedTemp = Boolean(!store.hasTemperature && state.osd);
  store.autoFollow = Boolean(state.auto);
  store.measureState = state.measure_state || "idle";

  if (state.source && state.source !== "replay") {
    store.lastLiveSource = state.source;
    store.activeReplayPath = "";
  }

  connBadgeEl.classList.remove("is-live", "is-warn", "is-err");
  if (state.error) {
    connBadgeEl.classList.add("is-err");
    connBadgeEl.textContent = `异常 · ${state.error}`;
  } else if (state.source === "replay") {
    connBadgeEl.classList.add("is-warn");
    connBadgeEl.textContent = "离线复盘模式";
  } else if (state.running) {
    connBadgeEl.classList.add("is-live");
    connBadgeEl.textContent = `运行中 · ${state.fps ? state.fps.toFixed(1) : "—"} fps`;
  } else {
    connBadgeEl.textContent = "待机";
  }

  if (state.source === "replay") {
    modeBannerEl.hidden = false;
    modeBannerEl.classList.add("is-replay");
    modeBannerTextEl.textContent = state.source_label || "历史温度帧复盘中";
    resumeLiveBtn.textContent = "返回实时流";
  } else if (store.measureState === "locked") {
    modeBannerEl.hidden = false;
    modeBannerEl.classList.remove("is-replay");
    modeBannerTextEl.textContent = `已锁定 ${state.frame_count || 10} 帧稳态均值`;
    resumeLiveBtn.textContent = "解除锁定";
  } else {
    modeBannerEl.hidden = true;
  }

  if (state.auto && !store.drag) {
    store.rois.wound = state.wound_roi || null;
    store.rois.ref = state.ref_roi || null;
    paint();
  } else if (!state.auto && !store.drag) {
    store.rois.wound = state.wound_roi || store.rois.wound;
    store.rois.ref = state.ref_roi || store.rois.ref;
    paint();
  } else if (store.drag) {
    paint();
  }

  if (state.view) {
    store.viewMode = state.view;
    syncViewTabs(state.view);
    if (state.view === "compare") {
      viewHintEl.hidden = false;
      viewHintEl.textContent = "左：原图  |  右：去背景";
    } else if (state.view === "isotherm") {
      viewHintEl.hidden = false;
      viewHintEl.textContent = "黄线 ≥ +1.0°C 关注  ·  红线 ≥ +2.2°C 告警";
    } else {
      viewHintEl.hidden = true;
    }
  }

  autoBtn.classList.toggle("is-on", store.autoFollow);
  weightWrap.hidden = store.hasTemperature;
  if (state.weight && weightEl && document.activeElement !== weightEl && weightEl.value !== state.weight) {
    weightEl.value = state.weight;
  }
  if (state.source && [...sourceEl.options].some((item) => item.value === state.source)) {
    if (sourceUserPending && sourceEl.value === state.source) {
      sourceUserPending = false;
    }
    if (!sourceUserPending && document.activeElement !== sourceEl && state.source !== lastSyncedSource) {
      sourceEl.value = state.source;
      lastSyncedSource = state.source;
    }
  }
  if (document.activeElement !== distanceEl && state.distance_mm) {
    distanceEl.value = state.distance_mm;
    syncDistPresets(state.distance_mm);
  }
  if (document.activeElement !== emissivityEl && state.emissivity) {
    emissivityEl.value = Number(state.emissivity).toFixed(2);
  }
  if (!calibDirty && document.activeElement !== rawScaleEl && state.raw_scale !== undefined) {
    rawScaleEl.value = String(state.raw_scale);
  }
  if (!calibDirty && document.activeElement !== rawOffsetEl && state.raw_offset !== undefined) {
    rawOffsetEl.value = String(state.raw_offset);
  }

  if (state.pose && state.pose.hint) {
    poseChipEl.hidden = false;
    poseChipEl.textContent = state.pose.hint;
    poseChipEl.classList.toggle("is-warn", state.pose.status !== "姿态居中");
  } else {
    poseChipEl.hidden = true;
  }
  alignPoseBtn.disabled = !state.pose;

  measureBtn.disabled = !store.hasTemperature || (!state.running && store.measureState !== "locked");
  measureBtn.classList.toggle("is-locked", store.measureState === "locked");
  measureBtn.classList.toggle("is-collecting", store.measureState === "collecting");
  if (store.measureState === "locked") {
    measureLabelEl.textContent = state.source === "replay" ? "返回实时" : "恢复实时";
  } else if (store.measureState === "collecting") {
    measureLabelEl.textContent = `采帧 ${state.measure_progress || 0}/${state.measure_target || 10}`;
  } else {
    measureLabelEl.textContent = "稳定采 10 帧";
  }

  const canSave =
    store.hasTemperature &&
    state.delta !== null &&
    state.delta !== undefined &&
    !state.unstable &&
    Boolean(state.wound_roi) &&
    Boolean(state.ref_roi);
  saveBtn.disabled = !canSave;
  saveLabBtn.disabled = !canSave;

  const mImp = store.importedMeasurement?.metrics || null;
  if (mImp) {
    const dt = Number(mImp.delta_t_c);
    const lv = !store.importedAnalysis?.ok
      ? "none"
      : dt >= 2.2
      ? "2"
      : dt >= 1.0 || dt < -0.6
      ? "1"
      : "0";
    heroCardEl.dataset.level = lv;
    deltaEl.dataset.level = lv;
    deltaEl.classList.toggle("is-empty", !Number.isFinite(dt));
    deltaEl.textContent = Number.isFinite(dt) ? fmtDelta(dt) : "暂无温差";
    deltaMaxBadgeEl.hidden = !Number.isFinite(Number(mImp.t_wound_max_c));
    if (Number.isFinite(Number(mImp.t_wound_max_c))) {
      deltaMaxBadgeEl.textContent = `最高 ${Number(mImp.t_wound_max_c).toFixed(2)}°C`;
    }
    gradeEl.textContent = store.importedAnalysis?.rule_result?.label || "质量门禁未通过";
    stabilityEl.hidden = false;
    stabilityEl.className = `pill ${store.importedAnalysis?.ok ? "is-ok" : "is-warn"}`;
    stabilityEl.textContent = store.importedAnalysis?.ok ? "已导入 · 质控通过" : "已导入 · 门禁阻断";
    cardWoundValEl.textContent = Number.isFinite(Number(mImp.t_wound_mean_c)) ? `${Number(mImp.t_wound_mean_c).toFixed(2)} °C` : "—";
    cardWoundSubEl.textContent = "导入测量 · 创口区";
    cardRefValEl.textContent = Number.isFinite(Number(mImp.t_ref_far_c)) ? `${Number(mImp.t_ref_far_c).toFixed(2)} °C` : "—";
    cardRefSubEl.textContent = "导入测量 · 远端参考";
    kpiExtraValEl.textContent = Number.isFinite(Number(mImp.area_ratio)) ? `${(Number(mImp.area_ratio) * 100).toFixed(1)} %` : "—";
    kpiExtraSubEl.textContent = `${store.importedMeasurement.device?.model || "HM-TB421-3XF"} · 导入 JSON`;
    gaugePinEl.hidden = !Number.isFinite(dt);
    if (Number.isFinite(dt)) {
      gaugePinEl.style.left = `${deltaToGaugePct(dt).toFixed(1)}%`;
    }
  } else {
    stabilityEl.classList.remove("is-ok", "is-warn", "is-locked");
    if (!store.hasTemperature) {
      if (state.osd && state.osd.anchor_mode) {
        stabilityEl.hidden = false;
        stabilityEl.classList.add("is-ok");
        stabilityEl.textContent = state.osd.anchor_mode;
      } else {
        stabilityEl.hidden = true;
      }
    } else {
      stabilityEl.hidden = false;
      if (store.measureState === "locked") {
        stabilityEl.classList.add("is-locked");
        stabilityEl.textContent = `已锁定 · ${(state.skin_spread ?? 0).toFixed(2)}°C`;
      } else if (state.unstable) {
        stabilityEl.classList.add("is-warn");
        stabilityEl.textContent = "波动 > 0.3°C";
      } else {
        stabilityEl.classList.add("is-ok");
        stabilityEl.textContent =
          state.skin_spread !== null && state.skin_spread !== undefined
            ? `稳定 · ${state.skin_spread.toFixed(2)}°C`
            : "稳定";
      }
    }

    gradeEl.textContent = state.grade_text || "等待画面";
    const level = state.grade === null || state.grade === undefined ? "none" : String(state.grade);
    heroCardEl.dataset.level = level;
    deltaEl.dataset.level = level;
    deltaEl.classList.toggle("is-empty", state.delta === null || state.delta === undefined);
    deltaEl.replaceChildren();
    if (state.delta === null || state.delta === undefined) {
      deltaEl.textContent = "暂无温差";
      deltaMaxBadgeEl.hidden = true;
      gaugePinEl.hidden = true;
    } else {
      const approx = store.hasTemperature ? "" : "≈";
      const sign = state.delta >= 0 ? "+" : "";
      deltaEl.append(document.createTextNode(`${approx}${sign}${state.delta.toFixed(2)}`));
      const unit = document.createElement("span");
      unit.textContent = "°C";
      deltaEl.appendChild(unit);
      if (state.delta_max !== null && state.delta_max !== undefined) {
        deltaMaxBadgeEl.hidden = false;
        deltaMaxBadgeEl.textContent = `峰值 ${approx}${state.delta_max >= 0 ? "+" : ""}${state.delta_max.toFixed(2)}°C`;
      } else {
        deltaMaxBadgeEl.hidden = true;
      }
      gaugePinEl.hidden = false;
      gaugePinEl.style.left = `${deltaToGaugePct(state.delta).toFixed(1)}%`;
    }

    const prefix = store.hasTemperature ? "" : "≈";
    if (state.wound) {
      cardWoundValEl.textContent = `${prefix}${state.wound.mean.toFixed(2)} °C`;
      cardWoundSubEl.textContent = `峰值 ${state.wound.max.toFixed(2)} °C${state.wound.n ? ` · ${state.wound.n} px` : ""}`;
    } else {
      cardWoundValEl.textContent = "—";
      cardWoundSubEl.textContent = "未框选";
    }
    if (state.ref) {
      cardRefValEl.textContent = `${prefix}${state.ref.mean.toFixed(2)} °C`;
      cardRefSubEl.textContent = state.ref.n ? `有效皮肤 ${state.ref.n} px` : "正常皮肤对照";
    } else {
      cardRefValEl.textContent = "—";
      cardRefSubEl.textContent = "未框选";
    }

    kpiExtraValEl.textContent = state.mask_fraction ? `${Math.round(state.mask_fraction * 100)} %` : state.fps ? `${state.fps.toFixed(1)} fps` : "—";
    kpiExtraSubEl.textContent = `${state.capture_backend || state.source_label || "待机"} · ${state.distance_mm || 300}mm`;
  }

  renderImportedBanner();
  renderClinicalPreview(state);
  updateScaleBar(state);
  renderRegions(state.regions, state.selected_region || 0);
  renderPhysics(state.physics);

  matrixTagEl.textContent = state.matrix ? `${state.matrix.width}×${state.matrix.height}` : "伪彩流";
  const distText = `${state.distance_mm || 300} mm（${state.pixel_mm ? state.pixel_mm.toFixed(2) : "—"} mm/px）`;
  const rows = store.hasTemperature
    ? [
        ["采集后端 / 编码", state.capture_backend || state.source_label || "—"],
        ["16-bit 解码公式", state.raw_decode_mode || `scale=${state.raw_scale ?? 0.01}, off=${state.raw_offset ?? 0}`],
        ["工作距离 / 像元", distText],
        ["发射率 / 平均帧", `${Number(state.emissivity || 0.98).toFixed(2)} · ${state.frame_count || 0} 帧`],
        ["异常热区数", `${state.region_count || 0} 处`],
        ["全图最高温", state.frame_max !== null && state.frame_max !== undefined ? `${state.frame_max.toFixed(2)} °C` : "—"],
        ["画面帧率", state.fps ? `${state.fps.toFixed(1)} fps` : "—"],
      ]
    : [
        ["采集后端 / 编码", state.capture_backend || state.source_label || "—"],
        ["OSD 锚点 (Max / Cal)", state.osd ? `${state.osd.osd_max ?? "—"} °C / ${state.osd.osd_cal ?? "—"} °C` : "—"],
        ["分割方式", state.weight_label || "—"],
        ["分割置信度 / 占比", `${state.mask_confidence ? state.mask_confidence.toFixed(2) : "—"} · ${state.mask_fraction ? `${Math.round(state.mask_fraction * 100)}%` : "—"}`],
        ["画面 / 分割帧率", `${state.fps ? `${state.fps.toFixed(1)} fps` : "—"} / ${state.model_fps ? `${state.model_fps.toFixed(1)} fps` : "—"}`],
      ];
  updateParamLines(rows);

  const extra = [state.message, state.error].filter(Boolean).join(" ");
  if (extra && extra !== state.grade_text) {
    messageEl.hidden = false;
    messageEl.textContent = extra;
  } else {
    messageEl.hidden = true;
  }
  updateAssistantContext();
}

async function runProbe() {
  probeBtn.disabled = true;
  probeOutputEl.hidden = false;
  probeOutputEl.textContent = "正在探测接入摄像头格式、视频编码与 16bit 温度流...";
  try {
    const res = await getJson("/api/probe");
    if (!res || !res.ok) {
      probeOutputEl.textContent = res?.error?.message || res?.error || "探测失败";
      return;
    }
    const lines = [res.summary || "探测完成"];
    for (const item of res.dshow_options || []) {
      lines.push(`\n[DirectShow] ${item.label}`);
      if (item.options && item.options.length) {
        for (const opt of item.options.slice(0, 8)) lines.push(`  ${opt}`);
      } else {
        lines.push("  （未列出扩展格式）");
      }
    }
    for (const p of res.opencv_probes || []) {
      if (!p.opened && p.mode_requested !== "default") continue;
      if (p.read_frames > 0) {
        lines.push(
          `[OpenCV cam:${p.camera} ${p.backend}/${p.mode_requested}] ${p.width_actual}×${p.height_actual} fourcc=${p.fourcc_actual} dtype=${p.dtype} range=[${p.raw_min}, ${p.raw_max}]`
        );
      } else if (p.opened) {
        lines.push(`[OpenCV cam:${p.camera} ${p.backend}/${p.mode_requested}] 打开但无帧`);
      }
    }
    probeOutputEl.textContent = lines.join("\n");
  } catch (_err) {
    probeOutputEl.textContent = "探测请求失败，请检查本机服务。";
  } finally {
    probeBtn.disabled = false;
  }
}

function nextPollInterval() {
  if (document.hidden) return null;
  return store.activePage === "screen" ? 220 : 1500;
}

function scheduleTick(delayOverride = null) {
  if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
  const interval = delayOverride !== null ? delayOverride : nextPollInterval();
  if (interval === null) return;
  pollTimer = setTimeout(tick, interval);
}

async function tick() {
  pollTimer = null;
  if (document.hidden) return;
  const ver = store.stateVersion;
  try {
    const state = await getJson("/api/state");
    if (state && ver === store.stateVersion) {
      renderState(state);
    }
  } catch (_err) {
    connBadgeEl.classList.remove("is-live", "is-warn");
    connBadgeEl.classList.add("is-err");
    connBadgeEl.textContent = "与本机服务断开";
  } finally {
    scheduleTick();
  }
}

document.addEventListener("visibilitychange", () => {
  syncPaintLoop();
  if (!document.hidden) {
    scheduleTick(0);
    if (store.activePage === "screen") paint();
  } else if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
});

/* ===== 事件绑定 ===== */
for (const btn of navBtns) {
  btn.addEventListener("click", () => setActivePage(btn.dataset.page));
}

for (const btn of distBtns) {
  btn.addEventListener("click", async () => {
    const mm = Number(btn.dataset.mm);
    distanceEl.value = mm;
    syncDistPresets(mm);
    await sendAction("/api/distance", { mm });
    showToast(`已设置立柱高度 ${mm} mm`);
  });
}

distanceEl.addEventListener("change", async (event) => {
  const res = await sendAction("/api/distance", { mm: Number(event.target.value) });
  if (res && res.state && res.state.distance_mm) {
    distanceEl.value = res.state.distance_mm;
    syncDistPresets(res.state.distance_mm);
  }
});

emissivityEl.addEventListener("change", async (event) => {
  const res = await sendAction("/api/emissivity", { value: Number(event.target.value) });
  if (res && res.state && res.state.emissivity) {
    emissivityEl.value = Number(res.state.emissivity).toFixed(2);
    if (Math.abs(Number(res.state.emissivity) - 0.98) > 1e-6) {
      showToast("已记录发射率参数（人体皮肤建议 0.98，机芯端请同步一致）");
    }
  }
});

document.querySelector("#refresh").addEventListener("click", () => loadDevices(true));

async function startSelectedSource() {
  const chosen = sourceEl.value;
  if (!chosen) return;
  sourceUserPending = false;
  lastSyncedSource = chosen;
  store.activeReplayPath = "";
  store.pinnedSpot = null;
  store.importedMeasurement = null;
  store.importedAnalysis = null;
  await sendAction("/api/distance", { mm: Number(distanceEl.value) });
  await sendAction("/api/emissivity", { value: Number(emissivityEl.value) });
  const res = await sendAction("/api/start", { source: chosen });
  if (res && res.ok) showToast(`已切换并启动：${sourceEl.options[sourceEl.selectedIndex]?.textContent || chosen}`);
  else showToast(res?.error?.message || res?.error || "启动采集失败", true);
}

sourceEl.addEventListener("change", async () => {
  sourceUserPending = true;
  if (store.lastState?.running) {
    await startSelectedSource();
  }
});

document.querySelector("#start").addEventListener("click", startSelectedSource);

document.querySelector("#stop").addEventListener("click", async () => {
  await sendAction("/api/stop", {});
  showToast("已停止采集");
});

themeToggleBtn.addEventListener("click", () => {
  const cur = document.documentElement.dataset.theme;
  applyTheme(cur === "dark" ? "light" : "dark");
});

topbarSaveDraftBtn.addEventListener("click", openSaveDraftModal);
reportsNewDraftBtn.addEventListener("click", openSaveDraftModal);
importedSaveDraftBtn.addEventListener("click", openSaveDraftModal);
importedClearBtn.addEventListener("click", () => {
  store.importedMeasurement = null;
  store.importedAnalysis = null;
  if (store.lastState) renderState(store.lastState);
  showToast("已切回实时热像测量");
});
loadExampleBtn.addEventListener("click", loadExampleMeasurement);
importJsonBtn.addEventListener("click", () => importJsonFileEl.click());
importJsonFileEl.addEventListener("change", (event) => handleImportJsonFile(event.target.files?.[0]));

for (const btn of viewBtns) {
  btn.addEventListener("click", async () => {
    store.viewMode = btn.dataset.view;
    syncViewTabs(store.viewMode);
    await sendAction("/api/view", { mode: store.viewMode });
    paint();
  });
}

weightEl.addEventListener("change", (event) => sendAction("/api/weight", { model: event.target.value }));

resumeLiveBtn.addEventListener("click", async () => {
  if (store.lastState?.source === "replay") {
    store.activeReplayPath = "";
    store.pinnedSpot = null;
    const target = store.lastLiveSource || sourceEl.value || "synthetic";
    await sendAction("/api/start", { source: target });
    showToast("已返回实时信号流");
  } else {
    await sendAction("/api/unlock", {});
    showToast("已解除 10 帧锁定");
  }
});

autoBtn.addEventListener("click", () => sendAction("/api/auto", { enabled: !store.autoFollow }));
modeWoundBtn.addEventListener("click", () => setMode("wound"));
modeRefBtn.addEventListener("click", () => setMode("ref"));

alignPoseBtn.addEventListener("click", async () => {
  const res = await sendAction("/api/align_pose", {});
  if (res && res.ok) showToast("已按当前手掌质心与主轴对齐框选");
  else showToast(res?.error || "无法按手姿对齐", true);
});

measureBtn.addEventListener("click", async () => {
  if (store.lastState?.source === "replay") {
    resumeLiveBtn.click();
    return;
  }
  const ver = ++store.stateVersion;
  if (store.measureState === "locked") {
    const res = await postJson("/api/unlock", {});
    if (res && res.state && ver === store.stateVersion) renderState(res.state);
    showToast("已恢复实时温度流");
  } else {
    const res = await postJson("/api/measure", {});
    if (res && !res.ok) showToast(res.error || "无法开始采集", true);
    else if (res && res.state && ver === store.stateVersion) {
      renderState(res.state);
      showToast("正在采集 10 帧稳态温度矩阵...");
    }
  }
});

labToggleBtn.addEventListener("click", () => {
  const opening = labDrawerEl.hidden;
  labDrawerEl.hidden = !opening;
  labToggleBtn.classList.toggle("is-on", opening);
});

expGroupEl.addEventListener("change", () => {
  expGroupLabEl.value = expGroupEl.value;
});
expGroupLabEl.addEventListener("change", () => {
  expGroupEl.value = expGroupLabEl.value;
});
ntcDeltaEl.addEventListener("input", () => {
  ntcDeltaLabEl.value = ntcDeltaEl.value;
});
ntcDeltaLabEl.addEventListener("input", () => {
  ntcDeltaEl.value = ntcDeltaLabEl.value;
});

saveBtn.addEventListener("click", doSave);
saveLabBtn.addEventListener("click", doSave);

regionsEl.addEventListener("click", async (event) => {
  const btn = event.target.closest(".region-btn");
  if (!btn) return;
  await sendAction("/api/region", { index: Number(btn.dataset.idx) });
});

for (const btn of document.querySelectorAll(".ev-jump-btn")) {
  btn.addEventListener("click", () => jumpToEvidence(btn.dataset.ev));
}

calibToggleBtn.addEventListener("click", () => {
  rawCalibPanelEl.hidden = !rawCalibPanelEl.hidden;
  calibToggleBtn.classList.toggle("is-on", !rawCalibPanelEl.hidden);
});

for (const btn of document.querySelectorAll(".calib-preset-btn")) {
  btn.addEventListener("click", () => {
    calibDirty = true;
    rawScaleEl.value = btn.dataset.scale || "0.01";
    rawOffsetEl.value = btn.dataset.offset || "0";
  });
}

rawScaleEl.addEventListener("input", () => {
  calibDirty = true;
});
rawOffsetEl.addEventListener("input", () => {
  calibDirty = true;
});

rawCalibApplyBtn.addEventListener("click", async () => {
  const scale = Number(rawScaleEl.value);
  const offset = Number(rawOffsetEl.value);
  if (!Number.isFinite(scale) || !Number.isFinite(offset)) {
    showToast("请输入有效的标定数值", true);
    return;
  }
  const res = await sendAction("/api/raw_calib", { scale, offset });
  if (res && res.ok) {
    calibDirty = false;
    showToast(`已保存 16-bit 标定系数（scale=${scale}, offset=${offset}）`);
  } else {
    showToast(res?.error?.message || res?.error || "标定保存失败", true);
  }
});

probeBtn.addEventListener("click", runProbe);
document.querySelector("#refresh-records").addEventListener("click", () => loadRecords(true));
document.querySelector("#refresh-clinic").addEventListener("click", () => loadClinic(true));
document.querySelector("#copy-md").addEventListener("click", copyMarkdownTable);
document.querySelector("#export-csv").addEventListener("click", () => {
  const link = document.createElement("a");
  link.href = `/api/records.csv?t=${Date.now()}`;
  link.download = "chuangkou_records.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  showToast("已开始下载 CSV 归档记录");
});

document.addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === "Escape") {
    if (!draftModalEl.hidden) {
      draftModalEl.hidden = true;
      return;
    }
    if (!assistantDrawerEl.hidden) {
      setAssistantOpen(false);
      return;
    }
    if (store.pinnedSpot) {
      store.pinnedSpot = null;
      paint();
      return;
    }
  }
  const tag = document.activeElement?.tagName;
  if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
  if (store.activePage !== "screen") return;
  const key = event.key.toLowerCase();
  if (key === "1") setMode("wound");
  else if (key === "2") setMode("ref");
  else if (key === "a") autoBtn.click();
  else if (key === "p" && !alignPoseBtn.disabled) alignPoseBtn.click();
  else if (key === "m" && !measureBtn.disabled) measureBtn.click();
  else if (key === "s" && !saveBtn.disabled) saveBtn.click();
});

/* ===== 模块初始化与启动 ===== */
initCanvas({ sendAction });
initTrend({ sendAction, setActivePage });
initClinic({ setActivePage, renderState });
initAssistant({
  onPaint: paint,
  onDraftUpdated: renderDraftDetail,
  onReloadClinic: loadClinic,
});

initTheme();
setMode("wound");
syncDistPresets(300);
loadDevices(false);
loadRecords(false);
loadClinic(false);
loadAssistantMeta();
renderAssistantMessages();
syncPaintLoop();
tick();
