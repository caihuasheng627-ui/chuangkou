import { DEFAULT_REF, DEFAULT_WOUND, getJson, store } from "./api.js";

const frame = document.querySelector("#frame");
const canvas = document.querySelector("#overlay");
const viewport = document.querySelector("#viewport");
const scaleEl = document.querySelector("#scale");
const scaleTopEl = document.querySelector("#scale-top");
const scaleBottomEl = document.querySelector("#scale-bottom");
const scaleBarEl = document.querySelector("#scale-bar");
const scaleTicksEl = document.querySelector("#scale-ticks");
const scaleWoundPin = document.querySelector("#scale-wound");
const scaleRefPin = document.querySelector("#scale-ref");
const probeEl = document.querySelector("#probe");
const modeWoundBtn = document.querySelector("#mode-wound");
const modeRefBtn = document.querySelector("#mode-ref");

let lastProbeAt = 0;
let isHovering = false;
let probeSeq = 0;
let sendActionRef = null;

export function contentBox() {
  const view = viewport.getBoundingClientRect();
  const image = frame.getBoundingClientRect();
  const nw = frame.naturalWidth || 0;
  const nh = frame.naturalHeight || 0;
  if (nw <= 0 || nh <= 0 || image.width <= 0 || image.height <= 0) {
    return { x: 0, y: 0, w: 0, h: 0 };
  }
  const scale = Math.min(image.width / nw, image.height / nh);
  const rw = nw * scale;
  const rh = nh * scale;
  return {
    x: image.left - view.left + (image.width - rw) / 2,
    y: image.top - view.top + (image.height - rh) / 2,
    w: rw,
    h: rh,
  };
}

function panelBox(side = "right") {
  const box = contentBox();
  if (store.viewMode !== "compare" || box.w < 10) return box;
  const imgW = frame.naturalWidth || 1290;
  const gap = 10 / imgW;
  const span = (1 - gap) / 2;
  if (side === "left") return { x: box.x, y: box.y, w: box.w * span, h: box.h };
  return { x: box.x + box.w * (span + gap), y: box.y, w: box.w * span, h: box.h };
}

function pointerRatio(event) {
  const full = contentBox();
  const view = viewport.getBoundingClientRect();
  if (full.w <= 1 || full.h <= 1) return { x: 0, y: 0, inside: false, panel: full };
  const px = event.clientX - view.left;
  const py = event.clientY - view.top;
  const rawX = (px - full.x) / full.w;
  const rawY = (py - full.y) / full.h;
  let inside = rawX >= 0 && rawX <= 1 && rawY >= 0 && rawY <= 1;
  let x = rawX;
  let activePanel = full;
  if (store.viewMode === "compare") {
    const imgW = frame.naturalWidth || 1290;
    const gap = 10 / imgW;
    const span = (1 - gap) / 2;
    if (rawX <= span) {
      x = rawX / span;
      activePanel = panelBox("left");
    } else if (rawX >= span + gap) {
      x = (rawX - span - gap) / span;
      activePanel = panelBox("right");
    } else {
      x = 0;
      inside = false;
    }
  }
  return {
    x: Math.min(1, Math.max(0, x)),
    y: Math.min(1, Math.max(0, rawY)),
    px,
    py,
    inside,
    panel: activePanel,
  };
}

function roiRectPx(roi, panel) {
  return {
    x: panel.x + roi.x * panel.w,
    y: panel.y + roi.y * panel.h,
    w: roi.w * panel.w,
    h: roi.h * panel.h,
  };
}

function hitTestRois(px, py, panel) {
  if (!panel || panel.w < 10) return null;
  const handleR = 11;
  for (const key of ["wound", "ref"]) {
    const roi = store.rois[key];
    if (!roi) continue;
    const r = roiRectPx(roi, panel);
    const corners = [
      ["nw", r.x, r.y],
      ["ne", r.x + r.w, r.y],
      ["sw", r.x, r.y + r.h],
      ["se", r.x + r.w, r.y + r.h],
    ];
    for (const [corner, cx, cy] of corners) {
      if (Math.hypot(px - cx, py - cy) <= handleR) {
        return { kind: "resize", target: key, corner };
      }
    }
    if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) {
      return { kind: "move", target: key };
    }
  }
  return null;
}

function cursorForHit(hit) {
  if (!hit) return "crosshair";
  if (hit.kind === "move") return "grab";
  if (hit.corner === "nw" || hit.corner === "se") return "nwse-resize";
  return "nesw-resize";
}

function clampRoi(r) {
  const w = Math.min(1, Math.max(0.03, r.w));
  const h = Math.min(1, Math.max(0.03, r.h));
  const x = Math.min(1 - w, Math.max(0, r.x));
  const y = Math.min(1 - h, Math.max(0, r.y));
  return { x, y, w, h };
}

function drawBoxOn(ctx, box, roi, color, tag, showHandles) {
  if (!roi || box.w < 10) return;
  const x = box.x + roi.x * box.w;
  const y = box.y + roi.y * box.h;
  const w = roi.w * box.w;
  const h = roi.h * box.h;

  ctx.save();
  ctx.strokeStyle = "rgba(0,0,0,0.75)";
  ctx.lineWidth = 4;
  ctx.strokeRect(x, y, w, h);

  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);

  ctx.font = "600 11.5px 'Segoe UI', 'Microsoft YaHei', sans-serif";
  const textW = ctx.measureText(tag).width + 10;
  const pillY = y >= 22 ? y - 20 : y + 4;
  ctx.fillStyle = "rgba(10, 18, 24, 0.86)";
  ctx.fillRect(x, pillY, textW, 18);
  ctx.fillStyle = color;
  ctx.fillText(tag, x + 5, pillY + 13);

  if (showHandles) {
    const hs = 6;
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    for (const [cx, cy] of [
      [x, y],
      [x + w, y],
      [x, y + h],
      [x + w, y + h],
    ]) {
      ctx.fillRect(cx - hs / 2, cy - hs / 2, hs, hs);
      ctx.strokeRect(cx - hs / 2, cy - hs / 2, hs, hs);
    }
  }
  ctx.restore();
}

export function paint() {
  if (store.activePage !== "screen" || document.hidden) return;
  const rect = viewport.getBoundingClientRect();
  if (rect.width < 10 || rect.height < 10) return;
  const dpr = window.devicePixelRatio || 1;
  const cw = Math.round(rect.width * dpr);
  const ch = Math.round(rect.height * dpr);
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, rect.width, rect.height);

  const box = panelBox("right");
  if (box.w < 10) return;

  const showHandles = !store.autoFollow;
  const woundLabel =
    store.lastState?.wound?.mean !== undefined
      ? `创口 ${store.hasTemperature ? "" : "≈"}${store.lastState.wound.mean.toFixed(1)}°C`
      : "创口";
  const refLabel =
    store.lastState?.ref?.mean !== undefined
      ? `对照 ${store.hasTemperature ? "" : "≈"}${store.lastState.ref.mean.toFixed(1)}°C`
      : "对照";

  drawBoxOn(ctx, box, store.rois.ref, "#6bc2ff", refLabel, showHandles);
  drawBoxOn(ctx, box, store.rois.wound, "#ffb020", woundLabel, showHandles);
  if (store.drag && store.drag.kind === "draw" && store.drag.roi) {
    drawBoxOn(
      ctx,
      box,
      store.drag.roi,
      store.drag.target === "wound" ? "#ffb020" : "#6bc2ff",
      store.drag.target === "wound" ? "新建创口" : "新建对照",
      false
    );
  }

  if (store.pinnedSpot && (store.hasTemperature || store.hasEstimatedTemp)) {
    const px = box.x + store.pinnedSpot.x * box.w;
    const py = box.y + store.pinnedSpot.y * box.h;
    ctx.save();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(px, py, 6, 0, Math.PI * 2);
    ctx.moveTo(px - 10, py);
    ctx.lineTo(px + 10, py);
    ctx.moveTo(px, py - 10);
    ctx.lineTo(px, py + 10);
    ctx.stroke();
    const label = `${store.pinnedSpot.estimated ? "≈" : ""}${store.pinnedSpot.temp.toFixed(2)}°C`;
    ctx.font = "600 11.5px 'Segoe UI', sans-serif";
    const lw = ctx.measureText(label).width + 10;
    ctx.fillStyle = "rgba(8, 17, 24, 0.88)";
    ctx.fillRect(px + 10, py - 11, lw, 19);
    ctx.fillStyle = "#5eead4";
    ctx.fillText(label, px + 15, py + 2);
    ctx.restore();
  }
}

export function setMode(target) {
  store.drawMode = target;
  modeWoundBtn.classList.toggle("is-on", target === "wound");
  modeRefBtn.classList.toggle("is-on", target === "ref");
}

export function updateScaleBar(state) {
  const showScale = store.hasTemperature || store.viewMode === "isotherm";
  scaleEl.hidden = !showScale;
  if (!showScale) return;

  if (store.viewMode === "isotherm") {
    scaleBarEl.classList.add("is-isotherm");
    scaleTopEl.textContent = "+2.2°C";
    scaleBottomEl.textContent = "0°C";
    scaleTicksEl.replaceChildren();
    const t1 = document.createElement("span");
    t1.textContent = "+1.0";
    scaleTicksEl.appendChild(t1);
    scaleWoundPin.hidden = true;
    scaleRefPin.hidden = true;
    return;
  }

  scaleBarEl.classList.remove("is-isotherm");
  scaleTopEl.textContent = "40°C";
  scaleBottomEl.textContent = "28°C";
  scaleTicksEl.replaceChildren();
  for (const val of ["36", "32"]) {
    const sp = document.createElement("span");
    sp.textContent = val;
    scaleTicksEl.appendChild(sp);
  }
  const setPin = (el, temp) => {
    if (temp === null || temp === undefined) {
      el.hidden = true;
      return;
    }
    const pct = Math.min(100, Math.max(0, ((40 - temp) / 12) * 100));
    el.hidden = false;
    el.style.top = `${pct.toFixed(1)}%`;
  };
  setPin(scaleWoundPin, state.wound?.mean);
  setPin(scaleRefPin, state.ref?.mean);
}

async function commitManualRois() {
  const woundPayload = store.rois.wound || { ...DEFAULT_WOUND };
  const refPayload = store.rois.ref || { ...DEFAULT_REF };
  store.rois.wound = woundPayload;
  store.rois.ref = refPayload;
  if (sendActionRef) {
    await sendActionRef("/api/roi", { wound: woundPayload, ref: refPayload, manual: true });
  }
}

async function finishDrag(allowPin = true) {
  if (!store.drag) return;
  const current = store.drag;
  store.drag = null;
  canvas.style.cursor = "crosshair";

  if (current.kind === "draw" && current.moved && current.roi) {
    store.rois[current.target] = current.roi;
    await commitManualRois();
  } else if ((current.kind === "move" || current.kind === "resize") && current.moved) {
    await commitManualRois();
  } else if (allowPin && current.kind === "draw" && (store.hasTemperature || store.hasEstimatedTemp)) {
    if (store.pinnedSpot && Math.hypot(store.pinnedSpot.x - current.x0, store.pinnedSpot.y - current.y0) < 0.04) {
      store.pinnedSpot = null;
    } else {
      try {
        const res = await getJson(`/api/point?x=${current.x0.toFixed(4)}&y=${current.y0.toFixed(4)}`);
        if (res && res.ok) {
          store.pinnedSpot = { x: current.x0, y: current.y0, temp: res.temp, estimated: Boolean(res.estimated) };
        }
      } catch (_err) {
        // 忽略瞬时网络波动
      }
    }
  }
  paint();
}

export function initCanvas({ sendAction }) {
  sendActionRef = sendAction;

  canvas.addEventListener("mousedown", (event) => {
    if (event.button !== 0) return;
    const pt = pointerRatio(event);
    if (!pt.inside) return;
    const hit = hitTestRois(pt.px, pt.py, pt.panel);
    if (hit) {
      const orig = { ...store.rois[hit.target] };
      store.drag = {
        kind: hit.kind,
        target: hit.target,
        corner: hit.corner || "",
        x0: pt.x,
        y0: pt.y,
        orig,
        moved: false,
      };
      canvas.style.cursor = hit.kind === "move" ? "grabbing" : cursorForHit(hit);
    } else {
      store.drag = { kind: "draw", target: store.drawMode, x0: pt.x, y0: pt.y, roi: null, moved: false };
    }
  });

  canvas.addEventListener("mousemove", async (event) => {
    isHovering = true;
    const pt = pointerRatio(event);
    if (!store.drag) {
      canvas.style.cursor = pt.inside ? cursorForHit(hitTestRois(pt.px, pt.py, pt.panel)) : "default";
      if (!pt.inside || (!store.hasTemperature && !store.hasEstimatedTemp)) {
        probeEl.hidden = true;
        return;
      }
      const now = performance.now();
      if (now - lastProbeAt < 90) return;
      lastProbeAt = now;
      const seq = ++probeSeq;
      try {
        const res = await getJson(`/api/point?x=${pt.x.toFixed(4)}&y=${pt.y.toFixed(4)}`);
        if (seq !== probeSeq || !isHovering) return;
        if (res && res.ok) {
          probeEl.hidden = false;
          probeEl.textContent = `${res.estimated ? "反演点温 ≈" : "点温 "}${res.temp.toFixed(2)} °C  (${res.px}, ${res.py})`;
        } else {
          probeEl.hidden = true;
        }
      } catch (_err) {
        // 忽略
      }
      return;
    }

    const dx = pt.x - store.drag.x0;
    const dy = pt.y - store.drag.y0;
    if (Math.hypot(dx, dy) > 0.008) store.drag.moved = true;

    if (store.drag.kind === "draw") {
      const x = Math.min(store.drag.x0, pt.x);
      const y = Math.min(store.drag.y0, pt.y);
      const w = Math.abs(pt.x - store.drag.x0);
      const h = Math.abs(pt.y - store.drag.y0);
      if (w >= 0.025 && h >= 0.025) store.drag.roi = clampRoi({ x, y, w, h });
    } else if (store.drag.kind === "move") {
      store.rois[store.drag.target] = clampRoi({
        x: store.drag.orig.x + dx,
        y: store.drag.orig.y + dy,
        w: store.drag.orig.w,
        h: store.drag.orig.h,
      });
    } else if (store.drag.kind === "resize") {
      const o = store.drag.orig;
      let x0 = o.x;
      let y0 = o.y;
      let x1 = o.x + o.w;
      let y1 = o.y + o.h;
      if (store.drag.corner.includes("w")) x0 = Math.min(x1 - 0.03, Math.max(0, pt.x));
      if (store.drag.corner.includes("e")) x1 = Math.max(x0 + 0.03, Math.min(1, pt.x));
      if (store.drag.corner.includes("n")) y0 = Math.min(y1 - 0.03, Math.max(0, pt.y));
      if (store.drag.corner.includes("s")) y1 = Math.max(y0 + 0.03, Math.min(1, pt.y));
      store.rois[store.drag.target] = clampRoi({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    }
    paint();
  });

  canvas.addEventListener("mouseleave", () => {
    isHovering = false;
    probeSeq += 1;
    probeEl.hidden = true;
    finishDrag(false);
  });

  canvas.addEventListener("mouseup", () => finishDrag(true));
  window.addEventListener("resize", paint);
  frame.addEventListener("load", paint);
  frame.addEventListener("error", () => {
    setTimeout(() => {
      frame.src = `/stream.mjpg?t=${Date.now()}`;
    }, 1000);
  });
  // 在 window load 之后挂载 MJPEG 长连接流，避免浏览器标签页一直转圈或阻塞 onload
  const attachStream = () => {
    setTimeout(() => {
      if (!frame.getAttribute("src")) {
        frame.src = frame.dataset.stream || "/stream.mjpg";
      }
    }, 0);
  };
  if (document.readyState === "complete") {
    attachStream();
  } else {
    window.addEventListener("load", attachStream, { once: true });
  }
}
