import { DETAIL_LABELS, fmtDelta, fmtTime, getJson, postJson, showToast, store } from "./api.js";
import { renderAssistantMessages, renderPendingDetails, setAssistantOpen, updateAssistantContext } from "./assistant.js";
import { renderPatientTrendChart } from "./trend.js";

const navDraftsBadgeEl = document.querySelector("#nav-drafts-badge");
const navPatientsBadgeEl = document.querySelector("#nav-patients-badge");
const importedBannerEl = document.querySelector("#imported-banner");
const importedBannerTitleEl = document.querySelector("#imported-banner-title");
const importedBannerSubEl = document.querySelector("#imported-banner-sub");
const importJsonFileEl = document.querySelector("#import-json-file");

const reportsListViewEl = document.querySelector("#reports-list-view");
const reportsDetailViewEl = document.querySelector("#reports-detail-view");
const clinicDraftsEl = document.querySelector("#clinic-drafts");
const draftEditTitleEl = document.querySelector("#draft-edit-title");
const draftGatePillEl = document.querySelector("#draft-gate-pill");
const draftDeleteBtn = document.querySelector("#draft-delete-btn");
const draftBackBtn = document.querySelector("#draft-back-btn");
const draftKpiTwEl = document.querySelector("#draft-kpi-tw");
const draftKpiTrEl = document.querySelector("#draft-kpi-tr");
const draftKpiDtEl = document.querySelector("#draft-kpi-dt");
const draftKpiAreaEl = document.querySelector("#draft-kpi-area");
const draftRuleCardEl = document.querySelector("#draft-rule-card");
const draftRuleTitleEl = document.querySelector("#draft-rule-title");
const draftRuleBadgeEl = document.querySelector("#draft-rule-badge");
const draftGateNoteEl = document.querySelector("#draft-gate-note");

const draftThermalImgEl = document.querySelector("#draft-thermal-img");
const draftThermalEmptyEl = document.querySelector("#draft-thermal-empty");
const draftVisibleImgEl = document.querySelector("#draft-visible-img");
const draftVisibleEmptyEl = document.querySelector("#draft-visible-empty");
const draftPhotoActionsEl = document.querySelector("#draft-photo-actions");
const draftPhotoCamSelectEl = document.querySelector("#draft-photo-cam-select");
const draftPhotoGrabBtn = document.querySelector("#draft-photo-grab-btn");
const draftPhotoUploadBtn = document.querySelector("#draft-photo-upload-btn");
const draftPhotoFileEl = document.querySelector("#draft-photo-file");

const draftSiteEl = document.querySelector("#draft-site");
const draftDurationEl = document.querySelector("#draft-duration");
const draftSymptomsEl = document.querySelector("#draft-symptoms");
const draftTreatmentEl = document.querySelector("#draft-treatment");
const draftNotesEl = document.querySelector("#draft-notes");
const draftSaveDetailsBtn = document.querySelector("#draft-save-details");
const draftOpenChatBtn = document.querySelector("#draft-open-chat");
const draftSupplementsListEl = document.querySelector("#draft-supplements-list");
const draftArchiveHintEl = document.querySelector("#draft-archive-hint");
const draftTargetWrapEl = document.querySelector("#draft-target-wrap");
const draftTargetPatientEl = document.querySelector("#draft-target-patient");
const draftArchiveBtn = document.querySelector("#draft-archive");

const clinicPatientCountEl = document.querySelector("#clinic-patient-count");
const clinicPatientsEl = document.querySelector("#clinic-patients");
const patientHistoryTitleEl = document.querySelector("#patient-history-title");
const patientHistoryWrapEl = document.querySelector("#patient-history-wrap");
const clinicReportsEl = document.querySelector("#clinic-reports");
const clinicEvidenceEl = document.querySelector("#clinic-evidence");

const draftModalEl = document.querySelector("#draft-modal");
const draftModalMetaEl = document.querySelector("#draft-modal-meta");
const draftModalTitleEl = document.querySelector("#draft-modal-title");
const draftModalCancelBtn = document.querySelector("#draft-modal-cancel");
const draftModalConfirmBtn = document.querySelector("#draft-modal-confirm");

let setActivePageRef = null;
let renderStateRef = null;

export function syncVisibleCameraOptions(devices) {
  if (!draftPhotoCamSelectEl) return;
  const cams = (devices || []).filter((d) => String(d.id || "").startsWith("cam:"));
  draftPhotoCamSelectEl.replaceChildren();
  if (cams.length === 0) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "无可用可见光相机";
    draftPhotoCamSelectEl.appendChild(opt);
    draftPhotoGrabBtn.disabled = true;
    return;
  }
  for (const cam of cams) {
    const idx = String(cam.id).split(":")[1];
    const opt = document.createElement("option");
    opt.value = idx;
    opt.textContent = cam.label || cam.id;
    draftPhotoCamSelectEl.appendChild(opt);
  }
  // 默认优先选非热像摄像头作为可见光抓拍源
  const nonThermal = cams.find((c) => !/UVC|HIK|THERMAL/i.test(c.label || ""));
  if (nonThermal) {
    draftPhotoCamSelectEl.value = String(nonThermal.id).split(":")[1];
  }
  draftPhotoGrabBtn.disabled = Boolean(store.activeDraft && store.activeDraft.status === "archived");
}

function syncTargetPatientSelect(patients) {
  if (!draftTargetPatientEl) return;
  const previous = draftTargetPatientEl.value;
  draftTargetPatientEl.replaceChildren();
  const defOpt = document.createElement("option");
  defOpt.value = "";
  defOpt.textContent = "自动新建下一位患者";
  draftTargetPatientEl.appendChild(defOpt);
  for (const p of patients || []) {
    const opt = document.createElement("option");
    opt.value = p.patient_ref;
    opt.textContent = `追加至 ${p.display_name || p.patient_ref} (${p.patient_ref} · ${p.measurement_count || 0}次)`;
    draftTargetPatientEl.appendChild(opt);
  }
  if ([...draftTargetPatientEl.options].some((o) => o.value === previous)) {
    draftTargetPatientEl.value = previous;
  }
}

export function renderImportedBanner() {
  if (!store.importedMeasurement) {
    importedBannerEl.hidden = true;
    return;
  }
  importedBannerEl.hidden = false;
  const m = store.importedMeasurement.metrics || {};
  const ruleLabel = store.importedAnalysis?.rule_result?.label || "质量门禁未通过";
  importedBannerTitleEl.textContent = `${store.importedMeasurement.measurement_id || "导入测量"} · ${ruleLabel}`;
  importedBannerSubEl.textContent = `Tw ${Number(m.t_wound_mean_c || 0).toFixed(2)}°C · Tref ${Number(m.t_ref_far_c || 0).toFixed(2)}°C · ΔT ${fmtDelta(m.delta_t_c)}`;
}

export async function loadExampleMeasurement() {
  try {
    const res = await getJson("/api/clinic/example");
    if (!res || !res.ok) {
      showToast(res?.error?.message || res?.error || "载入示例测量失败", true);
      return;
    }
    store.importedMeasurement = res.measurement;
    store.importedAnalysis = res.analysis;
    store.assistantMessages = [];
    renderAssistantMessages();
    if (store.lastState && renderStateRef) renderStateRef(store.lastState);
    else renderImportedBanner();
    showToast("已载入示例测量 JSON（MEAS-DEMO-0001），可体验保存草稿、循证对话与归档");
  } catch (_err) {
    showToast("载入示例 JSON 失败", true);
  }
}

export async function handleImportJsonFile(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const analysis = await postJson("/api/clinic/analyze", { measurement: parsed });
    store.importedMeasurement = parsed;
    store.importedAnalysis = analysis;
    store.assistantMessages = [];
    renderAssistantMessages();
    if (store.lastState && renderStateRef) renderStateRef(store.lastState);
    else renderImportedBanner();
    showToast(`已导入 ${file.name}（${analysis?.rule_result?.label || "质量门禁未通过"}）`);
  } catch (_err) {
    showToast("导入失败：请确认文件是有效的测量 JSON", true);
  } finally {
    importJsonFileEl.value = "";
  }
}

export function renderEvidenceList(items) {
  clinicEvidenceEl.replaceChildren();
  for (const ev of items || []) {
    const card = document.createElement("article");
    card.className = `evidence-card ${ev.evidence_id === store.focusEvidenceId ? "is-focus" : ""}`;
    const top = document.createElement("div");
    top.className = "list-card-tags";
    const idTag = document.createElement("span");
    idTag.className = "chip-tag is-teal";
    idTag.textContent = ev.evidence_id;
    const typeTag = document.createElement("span");
    typeTag.className = "chip-tag";
    typeTag.textContent = `${ev.type || ""} · ${ev.year || ""}`;
    top.append(idTag, typeTag);

    const h3 = document.createElement("h3");
    h3.textContent = ev.title || "";
    const p = document.createElement("p");
    p.textContent = ev.verified_excerpt || "";
    const pop = document.createElement("small");
    pop.textContent = `适用边界：${ev.population || "按原研究条件"}`;
    const link = document.createElement("a");
    link.href = ev.source_url || "#";
    link.target = "_blank";
    link.rel = "noreferrer";
    link.textContent = "查看原始文献来源 ↗";

    card.append(top, h3, p, pop, link);
    clinicEvidenceEl.appendChild(card);
  }
}

export function jumpToEvidence(evId) {
  store.focusEvidenceId = evId || "";
  if (setActivePageRef) setActivePageRef("evidence");
  renderEvidenceList((store.clinicData && store.clinicData.evidence) || []);
}

export function renderDraftDetail(draft) {
  store.activeDraft = draft;
  if (!draft) {
    reportsDetailViewEl.hidden = true;
    reportsListViewEl.hidden = false;
    updateAssistantContext();
    return;
  }
  reportsListViewEl.hidden = true;
  reportsDetailViewEl.hidden = false;

  const archived = draft.status === "archived";
  const passed = draft.quality_gate === "passed";
  const m = draft.measurement?.metrics || {};
  const rule = draft.rule_result;

  draftEditTitleEl.value = draft.title || "";
  draftEditTitleEl.disabled = archived;
  draftDeleteBtn.hidden = archived;
  draftDeleteBtn.disabled = archived;

  draftGatePillEl.className = "gate-pill";
  if (archived) {
    draftGatePillEl.classList.add("is-arch");
    draftGatePillEl.textContent = `已归档 · ${draft.patient_name || draft.patient_ref || ""}`;
  } else if (passed) {
    draftGatePillEl.classList.add("is-pass");
    draftGatePillEl.textContent = "草稿 · 质控通过";
  } else {
    draftGatePillEl.classList.add("is-block");
    draftGatePillEl.textContent = "草稿 · 门禁阻断";
  }

  draftKpiTwEl.textContent = Number.isFinite(Number(m.t_wound_mean_c)) ? `${Number(m.t_wound_mean_c).toFixed(2)} °C` : "—";
  draftKpiTrEl.textContent = Number.isFinite(Number(m.t_ref_far_c)) ? `${Number(m.t_ref_far_c).toFixed(2)} °C` : "—";
  draftKpiDtEl.textContent = Number.isFinite(Number(m.delta_t_c))
    ? fmtDelta(m.delta_t_c)
    : Number.isFinite(Number(m.estimated_delta_t_c))
    ? `≈${fmtDelta(m.estimated_delta_t_c)}`
    : "—";
  draftKpiAreaEl.textContent = Number.isFinite(Number(m.area_ratio)) ? `${(Number(m.area_ratio) * 100).toFixed(1)} %` : "—";

  draftRuleCardEl.classList.toggle("is-normal", rule?.level === "normal");
  if (rule) {
    draftRuleTitleEl.textContent = `${rule.label}  ·  ΔT ${fmtDelta(rule.delta_t_c)}`;
    draftRuleBadgeEl.textContent = "非确诊 · 规则独占";
    draftGateNoteEl.textContent = `规则版本 ${rule.threshold_version || "wound-delta-v1"}；单次热像不构成感染确诊，须结合创面外观并同条件复测。`;
  } else {
    draftRuleTitleEl.textContent = "质量门禁未通过";
    draftRuleBadgeEl.textContent = "禁止归档";
    draftGateNoteEl.textContent = `阻断原因：${draft.blocked_message || "未获得有效温度矩阵或标定失效"}。请采集真实温度矩阵后另存草稿。`;
  }

  // 热像快照与可见光照片预览
  const fImg = draft.measurement?.frame_image;
  if (fImg && fImg.base64) {
    draftThermalImgEl.src = `data:${fImg.mime || "image/jpeg"};base64,${fImg.base64}`;
    draftThermalImgEl.hidden = false;
    draftThermalEmptyEl.hidden = true;
  } else {
    draftThermalImgEl.hidden = true;
    draftThermalImgEl.removeAttribute("src");
    draftThermalEmptyEl.hidden = false;
  }

  const vImg = draft.measurement?.visible_image;
  if (vImg && vImg.base64) {
    draftVisibleImgEl.src = `data:${vImg.mime || "image/jpeg"};base64,${vImg.base64}`;
    draftVisibleImgEl.hidden = false;
    draftVisibleEmptyEl.hidden = true;
  } else {
    draftVisibleImgEl.hidden = true;
    draftVisibleImgEl.removeAttribute("src");
    draftVisibleEmptyEl.hidden = false;
  }
  draftPhotoActionsEl.hidden = archived;
  draftPhotoUploadBtn.disabled = archived;
  draftPhotoGrabBtn.disabled = archived || !draftPhotoCamSelectEl.value;

  const d = draft.details || {};
  draftSiteEl.value = d.site || "";
  draftDurationEl.value = d.duration || "";
  draftSymptomsEl.value = d.symptoms || "";
  draftTreatmentEl.value = d.treatment || "";
  draftNotesEl.value = d.notes || "";
  for (const el of [draftSiteEl, draftDurationEl, draftSymptomsEl, draftTreatmentEl, draftNotesEl]) {
    el.disabled = archived;
  }
  draftSaveDetailsBtn.disabled = archived;

  syncTargetPatientSelect((store.clinicData && store.clinicData.patients) || []);
  draftTargetWrapEl.hidden = archived;
  draftTargetPatientEl.disabled = archived || !passed;
  draftArchiveBtn.disabled = archived ? false : !passed;
  draftArchiveBtn.textContent = archived ? "查看患者档案" : "保存为患者档案";
  draftArchiveHintEl.textContent = archived
    ? `已归档为 ${draft.patient_name || ""}（${draft.patient_ref || ""}），当前草稿只读锁定。`
    : "存入患者档案时支持新建（患者01、患者02…）或追加至已有患者用于纵向随访，生成带 SHA-256 哈希的可打印 HTML 报告；仅质量门禁通过的草稿可归档。";

  draftSupplementsListEl.replaceChildren();
  const sups = draft.supplements || [];
  if (sups.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-note";
    empty.textContent = "暂无补充记录。点击“打开循证对话”口述创口情况即可自动提取并确认写入。";
    draftSupplementsListEl.appendChild(empty);
  } else {
    for (const item of [...sups].reverse()) {
      const row = document.createElement("div");
      row.className = "list-card-btn";
      const main = document.createElement("div");
      main.className = "list-card-main";
      const title = document.createElement("strong");
      title.textContent = item.text;
      const sub = document.createElement("small");
      const fNames = (item.fields || []).map((k) => DETAIL_LABELS[k] || k).join("、");
      sub.textContent = `${fmtTime(item.at)}${fNames ? ` · 写入：${fNames}` : ""}`;
      main.append(title, sub);
      const tag = document.createElement("span");
      tag.className = "chip-tag";
      tag.textContent = item.source === "chat" ? "对话提取" : "手动";
      row.append(main, tag);
      draftSupplementsListEl.appendChild(row);
    }
  }

  store.assistantMessages = (draft.chat || []).map((mItem, idx) => ({
    id: `draft-${draft.draft_id}-${idx}`,
    role: mItem.role,
    text: mItem.text,
    meta: null,
  }));
  store.pendingDetails = null;
  renderAssistantMessages();
  renderPendingDetails();
  updateAssistantContext();
}

export async function openDraftById(draftId) {
  try {
    const res = await getJson(`/api/clinic/draft?draft_id=${encodeURIComponent(draftId)}`);
    if (!res || !res.ok || !res.draft) {
      showToast(res?.error?.message || res?.error || "打开草稿失败", true);
      return;
    }
    renderDraftDetail(res.draft);
  } catch (_err) {
    showToast("读取草稿详情失败", true);
  }
}

async function deleteDraftWithConfirm(draftId, title) {
  if (!draftId) return;
  const ok = window.confirm(`确认删除未归档草稿「${title || draftId}」？此操作不可撤销。`);
  if (!ok) return;
  const res = await postJson("/api/clinic/draft/delete", { draft_id: draftId });
  if (res && res.ok) {
    showToast("已删除草稿");
    if (store.activeDraft && store.activeDraft.draft_id === draftId) {
      renderDraftDetail(null);
    }
    await loadClinic(false);
  } else {
    showToast(res?.error?.message || res?.error || "删除草稿失败", true);
  }
}

async function uploadVisiblePhotoFile(file) {
  if (!file || !store.activeDraft || store.activeDraft.status === "archived") return;
  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("读取图片失败"));
      reader.readAsDataURL(file);
    });
    const res = await postJson("/api/clinic/draft/photo", {
      draft_id: store.activeDraft.draft_id,
      image_base64: dataUrl,
    });
    if (res && res.ok && res.draft) {
      showToast("已附加可见光创面照片（将随报告存档）");
      renderDraftDetail(res.draft);
      await loadClinic(false);
    } else {
      showToast(res?.error?.message || res?.error || "上传可见光照片失败", true);
    }
  } catch (_err) {
    showToast("上传图片失败", true);
  } finally {
    draftPhotoFileEl.value = "";
  }
}

async function grabVisiblePhotoFromCamera() {
  if (!store.activeDraft || store.activeDraft.status === "archived") return;
  const idx = draftPhotoCamSelectEl.value;
  if (idx === "") {
    showToast("未检测到可用可见光摄像头", true);
    return;
  }
  draftPhotoGrabBtn.disabled = true;
  try {
    const res = await postJson("/api/clinic/draft/photo", {
      draft_id: store.activeDraft.draft_id,
      camera_index: Number(idx),
    });
    if (res && res.ok && res.draft) {
      showToast("已抓拍可见光创面照片并写入草稿");
      renderDraftDetail(res.draft);
      await loadClinic(false);
    } else {
      showToast(res?.error?.message || res?.error || "可见光抓拍失败", true);
    }
  } finally {
    draftPhotoGrabBtn.disabled = Boolean(store.activeDraft && store.activeDraft.status === "archived");
  }
}

export async function selectPatient(patientRef) {
  store.activePatientRef = patientRef;
  const patients = (store.clinicData && store.clinicData.patients) || [];
  renderPatientList(patients);
  const matched = patients.find((p) => p.patient_ref === patientRef);
  const label = matched ? `${matched.display_name || matched.patient_ref} (${matched.patient_ref})` : patientRef;
  patientHistoryTitleEl.textContent = `检测记录 · ${label}`;
  try {
    const res = await getJson(`/api/clinic/patient/history?patient_ref=${encodeURIComponent(patientRef)}`);
    if (!res || !res.ok) return;
    const rows = res.measurements || [];
    renderPatientTrendChart(label, rows);

    patientHistoryWrapEl.replaceChildren();
    if (rows.length === 0) {
      const empty = document.createElement("p");
      empty.className = "empty-note";
      empty.textContent = "该档案暂无测量记录";
      patientHistoryWrapEl.appendChild(empty);
    } else {
      const tbl = document.createElement("table");
      tbl.className = "data-table";
      const thead = document.createElement("thead");
      const hr = document.createElement("tr");
      for (const colLabel of ["测量编号", "采集时间", "ΔT", "本地等级", "状态"]) {
        const th = document.createElement("th");
        th.textContent = colLabel;
        hr.appendChild(th);
      }
      thead.appendChild(hr);
      const tbody = document.createElement("tbody");
      for (const item of rows) {
        const tr = document.createElement("tr");
        const cells = [
          item.measurement_id,
          fmtTime(item.captured_at),
          fmtDelta(item.metrics?.delta_t_c),
          item.rule_result?.label || "—",
          "已归档",
        ];
        cells.forEach((txt, idx) => {
          const td = document.createElement("td");
          if (idx === 4) {
            const pill = document.createElement("span");
            pill.className = `gate-pill ${item.rule_result?.level === "normal" ? "is-pass" : "is-warn"}`;
            pill.textContent = txt;
            td.appendChild(pill);
          } else {
            td.textContent = txt;
          }
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      }
      tbl.append(thead, tbody);
      patientHistoryWrapEl.appendChild(tbl);
    }

    renderReportList(res.reports || []);
  } catch (_err) {
    // 忽略
  }
}

function renderPatientList(patients) {
  clinicPatientsEl.replaceChildren();
  if (!patients.length) {
    const empty = document.createElement("p");
    empty.className = "empty-note";
    empty.textContent = "暂无患者档案。在报告中心归档任意通过质控的草稿即可自动建档（患者01）。";
    clinicPatientsEl.appendChild(empty);
    patientHistoryWrapEl.replaceChildren();
    renderPatientTrendChart("", []);
    return;
  }
  for (const p of patients) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `list-card-btn ${p.patient_ref === store.activePatientRef ? "is-active" : ""}`;
    const main = document.createElement("div");
    main.className = "list-card-main";
    const t = document.createElement("strong");
    t.textContent = `${p.display_name || p.patient_ref}`;
    const s = document.createElement("small");
    s.textContent = `${p.patient_ref} · 建档 ${fmtTime(p.created_at)}`;
    main.append(t, s);
    const pill = document.createElement("span");
    pill.className = "gate-pill is-arch";
    pill.textContent = `${p.measurement_count || 0} 次`;
    btn.append(main, pill);
    btn.addEventListener("click", () => selectPatient(p.patient_ref));
    clinicPatientsEl.appendChild(btn);
  }
}

function renderReportList(reports) {
  clinicReportsEl.replaceChildren();
  if (!reports.length) {
    const empty = document.createElement("p");
    empty.className = "empty-note";
    empty.textContent = "暂无可追溯 HTML 报告";
    clinicReportsEl.appendChild(empty);
    return;
  }
  for (const r of reports) {
    const link = document.createElement("a");
    link.className = "list-card-btn";
    link.href = `/api/clinic/report/${encodeURIComponent(r.report_id)}`;
    link.target = "_blank";
    link.rel = "noreferrer";
    const main = document.createElement("div");
    main.className = "list-card-main";
    const t = document.createElement("strong");
    t.textContent = r.report_id;
    const s = document.createElement("small");
    s.textContent = `${r.patient_ref} · ${r.measurement_id} · ${fmtTime(r.created_at)}`;
    main.append(t, s);
    const pill = document.createElement("span");
    pill.className = "gate-pill is-pass";
    pill.textContent = "打开 / 打印报告 ↗";
    link.append(main, pill);
    clinicReportsEl.appendChild(link);
  }
}

export async function loadClinic(notify = false) {
  try {
    const data = await getJson("/api/clinic/summary");
    if (!data || !data.ok) return;
    store.clinicData = data;
    const drafts = data.drafts || [];
    const patients = data.patients || [];
    const reports = data.reports || [];

    navDraftsBadgeEl.textContent = String(drafts.length);
    navPatientsBadgeEl.textContent = String(patients.length);
    clinicPatientCountEl.textContent = `${patients.length} 位患者`;
    syncTargetPatientSelect(patients);

    clinicDraftsEl.replaceChildren();
    if (drafts.length === 0) {
      const empty = document.createElement("p");
      empty.className = "empty-note";
      empty.textContent = "报告中心暂无草稿。请在“实时筛查”采集温度帧或点击“示例 JSON”后保存草稿。";
      clinicDraftsEl.appendChild(empty);
    } else {
      for (const item of drafts) {
        const rowWrap = document.createElement("div");
        rowWrap.className = "draft-row-wrap";

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "list-card-btn";
        const main = document.createElement("div");
        main.className = "list-card-main";
        const title = document.createElement("strong");
        title.textContent = item.title;
        const sub = document.createElement("small");
        sub.textContent = `${item.draft_id} · ${item.measurement_id || "—"} · 更新于 ${fmtTime(item.updated_at)}`;
        const tags = document.createElement("div");
        tags.className = "list-card-tags";
        if (item.rule_result) {
          const t1 = document.createElement("span");
          t1.className = `gate-pill ${item.rule_result.level === "normal" ? "is-pass" : "is-warn"}`;
          t1.textContent = `${item.rule_result.label} · ΔT ${fmtDelta(item.delta_t_c)}`;
          tags.appendChild(t1);
        } else {
          const t1 = document.createElement("span");
          t1.className = "gate-pill is-block";
          t1.textContent = "质量门禁未通过";
          tags.appendChild(t1);
        }
        if (item.detail_count > 0) {
          const t2 = document.createElement("span");
          t2.className = "chip-tag";
          t2.textContent = `详情 ${item.detail_count} 项`;
          tags.appendChild(t2);
        }
        if (item.has_visible_image) {
          const t3 = document.createElement("span");
          t3.className = "chip-tag is-teal";
          t3.textContent = "含可见光";
          tags.appendChild(t3);
        }
        main.append(title, sub, tags);

        const right = document.createElement("span");
        right.className = `gate-pill ${item.status === "archived" ? "is-arch" : "is-warn"}`;
        right.textContent = item.status === "archived" ? `已归档 · ${item.patient_name || item.patient_ref}` : "草稿 ›";
        btn.append(main, right);
        btn.addEventListener("click", () => openDraftById(item.draft_id));
        rowWrap.appendChild(btn);

        if (item.status !== "archived") {
          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "btn-danger-soft draft-del-mini";
          delBtn.title = "删除该未归档草稿";
          delBtn.textContent = "删除";
          delBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            deleteDraftWithConfirm(item.draft_id, item.title);
          });
          rowWrap.appendChild(delBtn);
        }

        clinicDraftsEl.appendChild(rowWrap);
      }
    }

    renderPatientList(patients);
    if (patients.length > 0) {
      const targetRef = patients.some((p) => p.patient_ref === store.activePatientRef)
        ? store.activePatientRef
        : patients[0].patient_ref;
      if (store.activePage === "archive") {
        await selectPatient(targetRef);
      } else {
        store.activePatientRef = targetRef;
        renderReportList(reports);
      }
    } else {
      renderReportList(reports);
    }

    renderEvidenceList(data.evidence || []);
    if (notify) showToast("已刷新临床草稿与档案");
  } catch (_err) {
    if (notify) showToast("刷新临床数据失败", true);
  }
}

export function openSaveDraftModal() {
  draftModalMetaEl.replaceChildren();
  const pill = document.createElement("span");
  pill.className = "gate-pill";
  let defaultTitle = `创口筛查 ${new Date().toTimeString().slice(0, 5)}`;
  if (store.importedMeasurement) {
    const passed = store.importedAnalysis?.ok && store.importedAnalysis?.quality_gate === "passed";
    pill.classList.add(passed ? "is-pass" : "is-block");
    pill.textContent = passed ? store.importedAnalysis.rule_result.label : "门禁未通过";
    const span = document.createElement("span");
    span.textContent = `来源：导入 JSON (${store.importedMeasurement.measurement_id}) · ΔT ${fmtDelta(store.importedMeasurement.metrics?.delta_t_c)}`;
    draftModalMetaEl.append(pill, span);
    defaultTitle = `示例创口筛查 ${new Date().toTimeString().slice(0, 5)}`;
  } else {
    const hasT = Boolean(store.lastState?.has_temperature);
    pill.classList.add(hasT && !store.lastState?.unstable && (store.lastState?.frame_count || 0) >= 5 ? "is-pass" : "is-block");
    pill.textContent = hasT ? "实时温度矩阵" : "伪彩预览（门禁阻断）";
    const span = document.createElement("span");
    span.textContent = `来源：${store.lastState?.source_label || "实时画面"} · ΔT ${fmtDelta(store.lastState?.delta)}`;
    draftModalMetaEl.append(pill, span);
  }
  draftModalTitleEl.value = defaultTitle;
  draftModalEl.hidden = false;
  draftModalTitleEl.focus();
  draftModalTitleEl.select();
}

async function confirmCreateDraft() {
  const title = (draftModalTitleEl.value || "").trim() || "未命名草稿";
  draftModalConfirmBtn.disabled = true;
  try {
    const payload = store.importedMeasurement ? { title, measurement: store.importedMeasurement } : { title };
    const res = await postJson("/api/clinic/draft/create", payload);
    if (!res || !res.ok || !res.draft) {
      showToast(res?.error?.message || res?.error || "保存草稿失败", true);
      return;
    }
    draftModalEl.hidden = true;
    showToast(res.draft.quality_gate === "passed" ? "草稿已保存（质量门禁通过）" : "草稿已保存（门禁阻断，需真实温度矩阵方可归档）");
    await loadClinic(false);
    if (setActivePageRef) setActivePageRef("reports");
    renderDraftDetail(res.draft);
  } finally {
    draftModalConfirmBtn.disabled = false;
  }
}

async function saveDraftDetails() {
  if (!store.activeDraft || store.activeDraft.status === "archived") return;
  const res = await postJson("/api/clinic/draft/update", {
    draft_id: store.activeDraft.draft_id,
    title: draftEditTitleEl.value,
    details: {
      site: draftSiteEl.value,
      duration: draftDurationEl.value,
      symptoms: draftSymptomsEl.value,
      treatment: draftTreatmentEl.value,
      notes: draftNotesEl.value,
    },
  });
  if (res && res.ok && res.draft) {
    showToast("已更新草稿临床详情");
    renderDraftDetail(res.draft);
    await loadClinic(false);
  } else {
    showToast(res?.error?.message || res?.error || "更新失败", true);
  }
}

async function archiveCurrentDraft() {
  if (!store.activeDraft) return;
  if (store.activeDraft.status === "archived") {
    store.activePatientRef = store.activeDraft.patient_ref || "";
    if (setActivePageRef) setActivePageRef("archive");
    return;
  }
  const targetRef = (draftTargetPatientEl && draftTargetPatientEl.value) || "";
  const payload = { draft_id: store.activeDraft.draft_id };
  if (targetRef) payload.patient_ref = targetRef;
  const res = await postJson("/api/clinic/draft/archive", payload);
  if (res && res.ok && res.draft) {
    const verb = res.created_patient === false ? "已追加归档至" : "已新建并归档为";
    showToast(`${verb} ${res.display_name} (${res.patient_ref}) 并生成 HTML 报告`);
    store.activePatientRef = res.patient_ref;
    renderDraftDetail(res.draft);
    await loadClinic(false);
  } else {
    showToast(res?.error?.message || res?.error || "归档失败", true);
  }
}

export function initClinic({ setActivePage, renderState }) {
  setActivePageRef = setActivePage;
  renderStateRef = renderState;

  draftModalCancelBtn.addEventListener("click", () => {
    draftModalEl.hidden = true;
  });
  draftModalConfirmBtn.addEventListener("click", confirmCreateDraft);
  draftModalTitleEl.addEventListener("keydown", (event) => {
    if (event.key === "Enter") confirmCreateDraft();
  });
  draftModalEl.addEventListener("mousedown", (event) => {
    if (event.target === draftModalEl) draftModalEl.hidden = true;
  });

  draftBackBtn.addEventListener("click", () => renderDraftDetail(null));
  draftDeleteBtn.addEventListener("click", () => {
    if (store.activeDraft && store.activeDraft.status !== "archived") {
      deleteDraftWithConfirm(store.activeDraft.draft_id, store.activeDraft.title);
    }
  });
  draftSaveDetailsBtn.addEventListener("click", saveDraftDetails);
  draftArchiveBtn.addEventListener("click", archiveCurrentDraft);
  draftOpenChatBtn.addEventListener("click", () => setAssistantOpen(true));

  draftPhotoUploadBtn.addEventListener("click", () => draftPhotoFileEl.click());
  draftPhotoFileEl.addEventListener("change", (event) => uploadVisiblePhotoFile(event.target.files?.[0]));
  draftPhotoGrabBtn.addEventListener("click", grabVisiblePhotoFromCamera);
}
