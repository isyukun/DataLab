import { Router } from "./router.js";
import { PyodideBridge } from "./pyodide-bridge.js";
import {
  parseCSVText,
  parseManualValues,
  loadSampleCSV,
  buildLocalColumnSummary,
} from "./data-io.js";

const MAX_CSV_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_CSV_ROWS = 250_000;

const state = {
  headers: [],
  rows: [],
  columns: {},
  lastTransformedValues: null,
  lastTransformMeta: null,
};

const bridge = new PyodideBridge();

const els = {
  statusBadge: document.getElementById("runtime-status"),
  statusText: document.getElementById("runtime-status-text"),
  statusPct: document.getElementById("runtime-progress-pct"),
  statusFill: document.getElementById("runtime-progress-fill"),
  csvInput: document.getElementById("csv-file-input"),
  manualInput: document.getElementById("manual-data-input"),
  parseManualBtn: document.getElementById("parse-manual-btn"),
  loadOutlierPresetBtn: document.getElementById("load-outlier-preset-btn"),
  datasetSummary: document.getElementById("dataset-summary"),
  columnProfileBox: document.getElementById("column-profile-box"),
  sampleSelect: document.getElementById("sample-dataset-select"),
  loadSampleBtn: document.getElementById("load-sample-btn"),

  descColSelect: document.getElementById("desc-col-select"),
  runDescBtn: document.getElementById("run-desc-btn"),
  descResultBody: document.getElementById("desc-result-body"),
  descGuideBox: document.getElementById("desc-guide-box"),
  histogramCanvas: document.getElementById("histogram-canvas"),

  transformMethodSelect: document.getElementById("transform-method-select"),
  runTransformBtn: document.getElementById("run-transform-btn"),
  copyTransformBtn: document.getElementById("copy-transform-btn"),
  downloadTransformBtn: document.getElementById("download-transform-btn"),
  transformOutput: document.getElementById("transform-output"),

  xColSelect: document.getElementById("x-col-select"),
  yColSelect: document.getElementById("y-col-select"),
  runCorrBtn: document.getElementById("run-corr-btn"),
  corrSummaryBox: document.getElementById("corr-summary-box"),
  corrGuideBox: document.getElementById("corr-guide-box"),
  scatterCanvas: document.getElementById("scatter-canvas"),

  bayesPrior: document.getElementById("bayes-prior"),
  bayesLikelihood: document.getElementById("bayes-likelihood"),
  bayesEvidence: document.getElementById("bayes-evidence"),
  runBayesBtn: document.getElementById("run-bayes-btn"),
  bayesResultBox: document.getElementById("bayes-result-box"),

  betaAlpha: document.getElementById("beta-alpha"),
  betaBeta: document.getElementById("beta-beta"),
  binomSuccess: document.getElementById("binom-success"),
  binomTrials: document.getElementById("binom-trials"),
  runBetaBtn: document.getElementById("run-beta-btn"),
  betaResultBox: document.getElementById("beta-result-box"),

  bigdataRowsInput: document.getElementById("bigdata-rows-input"),
  bigdataThresholdInput: document.getElementById("bigdata-threshold-input"),
  runBigdataSimBtn: document.getElementById("run-bigdata-sim-btn"),
  bigdataSimResultBox: document.getElementById("bigdata-sim-result-box"),
};

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeFileNamePart(raw) {
  const cleaned = String(raw || "output")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || "output";
}

function setStatus(msg, isError = false, progress = null) {
  if (!els.statusBadge) return;
  const cleanMsg = String(msg ?? "");

  if (els.statusText) {
    els.statusText.textContent = cleanMsg;
  } else {
    els.statusBadge.textContent = cleanMsg;
  }

  let resolvedPct = null;
  if (typeof progress === "number" && Number.isFinite(progress)) {
    resolvedPct = Math.max(0, Math.min(100, Math.round(progress)));
  } else if (!isError && /siap digunakan/i.test(cleanMsg)) {
    resolvedPct = 100;
  } else if (isError) {
    resolvedPct = 100;
  }

  if (resolvedPct !== null) {
    if (els.statusPct) {
      els.statusPct.textContent = `${resolvedPct}%`;
    }
    if (els.statusFill) {
      els.statusFill.style.width = `${resolvedPct}%`;
    }
  }

  els.statusBadge.dataset.state = isError ? "error" : resolvedPct === 100 ? "ready" : "loading";
}

function isLikelyIdColumn(colName) {
  return /^(id|index|ean|internal[_\s-]?id|code|kode)$/i.test(String(colName || "").trim());
}

function renderColumnProfiles(profiles) {
  if (!els.columnProfileBox) return;
  if (!Array.isArray(profiles) || profiles.length === 0) {
    els.columnProfileBox.innerHTML = `<span class="muted">Profil kualitas kolom akan muncul setelah data dimuat.</span>`;
    return;
  }

  const items = profiles
    .slice(0, 12)
    .map(
      (p) =>
        `<li><code>${escapeHtml(p.column)}</code> · <strong>${escapeHtml(p.type)}</strong> (num: ${Number(p.numeric) || 0}, kat: ${Number(p.categorical) || 0}, miss: ${Number(p.missing) || 0})</li>`
    )
    .join("");

  const extra =
    profiles.length > 12
      ? `<p class="muted">+ ${profiles.length - 12} kolom lainnya</p>`
      : "";
  els.columnProfileBox.innerHTML = `<strong>Ringkasan Kolom:</strong><ul class="profile-list">${items}</ul>${extra}`;
}

async function applyLoadedDataset({ headers, dataRows, columns }, sourceLabel) {
  if (!Array.isArray(headers) || !Array.isArray(dataRows)) {
    throw new Error("Struktur dataset tidak valid.");
  }
  if (dataRows.length > MAX_CSV_ROWS) {
    throw new Error(`Jumlah baris melebihi batas aman browser (${MAX_CSV_ROWS.toLocaleString("id-ID")} baris).`);
  }

  state.headers = headers;
  state.rows = dataRows;
  state.columns = columns;
  state.lastTransformedValues = null;
  state.lastTransformMeta = null;

  const localSummary = buildLocalColumnSummary(headers, columns);
  populateColumnSelects(headers, localSummary);

  if (els.datasetSummary) {
    els.datasetSummary.textContent = `${headers.length} kolom · ${dataRows.length} baris dimuat dari ${sourceLabel} (${headers.join(", ")})`;
  }

  renderColumnProfiles(localSummary);

  if (bridge.ready) {
    try {
      const pySummary = await bridge.runDatasetSummary(headers, columns);
      if (Array.isArray(pySummary.profiles)) {
        renderColumnProfiles(pySummary.profiles);
        populateColumnSelects(headers, pySummary.profiles);
      }
    } catch {
      // Tetap gunakan ringkasan lokal bila gagal
    }
  }
}

function fillColumnSelect(selectEl, candidates, preferredNames, emptyLabel) {
  if (!selectEl) return;
  selectEl.innerHTML = "";

  if (!candidates.length) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = emptyLabel;
    selectEl.appendChild(opt);
    return;
  }

  candidates.forEach((prof) => {
    const opt = document.createElement("option");
    opt.value = prof.column;
    opt.textContent = `${prof.column} (${prof.type} · ${prof.numeric} angka)`;
    selectEl.appendChild(opt);
  });

  const availableCols = candidates.map((p) => p.column);
  const chosen = preferredNames.find((name) => availableCols.includes(name));
  if (chosen) {
    selectEl.value = chosen;
  }
}

function populateColumnSelects(headers, profiles = []) {
  const summaryList =
    Array.isArray(profiles) && profiles.length
      ? profiles
      : buildLocalColumnSummary(headers, state.columns);

  const usableNumeric = summaryList.filter(
    (p) => (p.type === "numeric" || p.type === "mixed") && p.numeric >= 1
  );
  const usableForCorr = summaryList.filter(
    (p) => (p.type === "numeric" || p.type === "mixed") && p.numeric >= 2
  );

  fillColumnSelect(
    els.descColSelect,
    usableNumeric,
    ["OMSET", "MODAL", "LamaUsaha", "price", "Price", "Rating", "skor_ujian", "jam_belajar", "Stock"],
    "-- Tidak ada kolom numerik/campuran --"
  );

  fillColumnSelect(
    els.xColSelect,
    usableForCorr,
    ["MODAL", "LamaUsaha", "engine-size", "Stock", "jam_belajar", "Index"],
    "-- Butuh ≥ 2 kolom numerik/campuran --"
  );

  fillColumnSelect(
    els.yColSelect,
    usableForCorr,
    ["OMSET", "price", "Price", "Rating", "skor_ujian"],
    "-- Butuh ≥ 2 kolom numerik/campuran --"
  );

  if (
    usableForCorr.length >= 2 &&
    els.xColSelect &&
    els.yColSelect &&
    els.xColSelect.value === els.yColSelect.value
  ) {
    const alt = usableForCorr.find((p) => p.column !== els.xColSelect.value);
    if (alt) els.yColSelect.value = alt.column;
  }
}

function renderDescriptiveGuide(colName, res) {
  if (!els.descGuideBox) return;
  const meanNum = Number(res.mean);
  const medianNum = Number(res.median);
  const skewHint =
    Number.isFinite(meanNum) && Number.isFinite(medianNum)
      ? meanNum > medianNum
        ? "Rata-rata lebih besar dari median (cenderung condong ke kanan / positif)."
        : meanNum < medianNum
        ? "Rata-rata lebih kecil dari median (cenderung condong ke kiri / negatif)."
        : "Rata-rata dan median berdekatan/seimbang."
      : "Periksa perbandingan rata-rata dan median untuk melihat kemiringan distribusi.";

  const outlierCnt = Number(res.outlier_count) || 0;
  const outlierHint =
    outlierCnt > 0
      ? `Terdeteksi ${outlierCnt} outlier berdasarkan 1.5×IQR—bandingkan median & IQR dengan mean & simpangan baku.`
      : "Tidak ada outlier ekstrem menurut aturan 1.5×IQR.";

  const idNote = isLikelyIdColumn(colName)
    ? ` Catatan belajar: kolom "${escapeHtml(colName)}" tampak seperti ID/kode, jadi angka statistiknya lebih tepat dibaca sebagai latihan distribusi daripada ukuran substansial.`
    : "";

  els.descGuideBox.innerHTML = `
    <strong>Catatan Baca Hasil (${escapeHtml(colName)}):</strong> ${escapeHtml(skewHint)} ${escapeHtml(outlierHint)} Gunakan pembagi <code>n - 1</code> untuk sampel dan <code>N</code> untuk populasi.${idNote}
  `;
}

function renderDescriptiveTable(colName, res) {
  if (!els.descResultBody) return;
  const modeText = Array.isArray(res.mode) ? res.mode.join(", ") : res.mode;
  const popVar = res.pop_variance ?? res.variance;
  const popStd = res.pop_stdev ?? res.stdev;
  const outlierText =
    res.outlier_count !== undefined
      ? `${res.outlier_count}${Array.isArray(res.outliers_preview) && res.outliers_preview.length ? ` (${res.outliers_preview.join(", ")})` : ""}`
      : "-";

  const rows = [
    ["Variabel", colName],
    ["Jumlah Data Valid (n)", res.count],
    ["Mean (Rata-rata)", res.mean],
    ["Median", res.median],
    ["Modus", modeText],
    ["Minimum / Maksimum", `${res.min} / ${res.max}`],
    ["Wilayah (Range)", res.range],
    ["Kuartil 1 (Q1) / Kuartil 3 (Q3)", `${res.q1} / ${res.q3}`],
    ["IQR", res.iqr],
    ["Outlier (1.5×IQR)", outlierText],
    ["Ragam / Varians Contoh (s², n-1)", res.variance],
    ["Simpangan Baku Contoh (s, n-1)", res.stdev],
    ["Ragam / Varians Populasi (σ², N)", popVar],
    ["Simpangan Baku Populasi (σ, N)", popStd],
  ];

  els.descResultBody.innerHTML = rows
    .map(
      ([label, val]) =>
        `<tr><td>${escapeHtml(label)}</td><td><strong>${escapeHtml(val)}</strong></td></tr>`
    )
    .join("");

  renderDescriptiveGuide(colName, res);
}

function renderCorrelationGuide(xCol, yCol, res) {
  if (!els.corrGuideBox) return;
  const r2Pct = (Number(res.r_squared || 0) * 100).toFixed(2);
  const idWarning =
    isLikelyIdColumn(xCol) || isLikelyIdColumn(yCol)
      ? " Perhatikan: salah satu variabel terlihat seperti ID/kode—korelasi angka belum tentu bermakna secara domain."
      : "";

  els.corrGuideBox.innerHTML = `
    <strong>Panduan Interpretasi:</strong> Nilai <code>r = ${escapeHtml(res.pearson_r)}</code> menunjukkan korelasi <strong>${escapeHtml(String(res.strength || "").toLowerCase())}</strong> dan <strong>${escapeHtml(String(res.direction || "").toLowerCase())}</strong>. Sekitar <strong>${escapeHtml(r2Pct)}%</strong> variasi pada <code>${escapeHtml(yCol)}</code> berkaitan secara linear dengan <code>${escapeHtml(xCol)}</code> (korelasi bukan berarti sebab-akibat).${escapeHtml(idWarning)}
  `;
}

function drawHistogram(canvas, values, colLabel) {
  if (!canvas || !Array.isArray(values)) return;
  const numericVals = values.map(Number).filter((v) => Number.isFinite(v));
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const pad = { top: 28, right: 20, bottom: 44, left: 48 };

  ctx.clearRect(0, 0, w, h);
  if (!numericVals.length) return;

  const minVal = Math.min(...numericVals);
  const maxVal = Math.max(...numericVals);
  const binsCount = Math.min(10, Math.max(4, Math.round(Math.sqrt(numericVals.length))));
  const span = maxVal - minVal || 1;
  const binWidth = span / binsCount;
  const counts = new Array(binsCount).fill(0);

  numericVals.forEach((v) => {
    let idx = Math.floor((v - minVal) / binWidth);
    if (idx >= binsCount) idx = binsCount - 1;
    if (idx < 0) idx = 0;
    counts[idx] += 1;
  });

  const maxCount = Math.max(...counts, 1);
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;
  const barSlotW = plotW / binsCount;

  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad.left, pad.top);
  ctx.lineTo(pad.left, h - pad.bottom);
  ctx.lineTo(w - pad.right, h - pad.bottom);
  ctx.stroke();

  counts.forEach((c, i) => {
    const barH = (c / maxCount) * plotH;
    const x = pad.left + i * barSlotW + 3;
    const y = h - pad.bottom - barH;
    const barW = Math.max(4, barSlotW - 6);

    ctx.fillStyle = "rgba(37, 99, 235, 0.75)";
    ctx.fillRect(x, y, barW, barH);

    if (c > 0) {
      ctx.fillStyle = "#1e293b";
      ctx.font = "11px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(String(c), x + barW / 2, y - 4);
    }
  });

  ctx.fillStyle = "#334155";
  ctx.font = "12px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(`Histogram Frekuensi: ${colLabel}`, pad.left + plotW / 2, h - 10);
}

function drawScatterPlot(canvas, points, trendline, xLabel, yLabel) {
  if (!canvas || !Array.isArray(points)) return;
  const validPoints = points
    .map((p) => ({ x: Number(p?.x), y: Number(p?.y) }))
    .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));

  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const pad = { top: 24, right: 24, bottom: 44, left: 64 };

  ctx.clearRect(0, 0, w, h);
  if (!validPoints.length) return;

  const xs = validPoints.map((p) => p.x);
  const ys = validPoints.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  const toCanvasX = (val) => pad.left + ((val - minX) / spanX) * plotW;
  const toCanvasY = (val) => pad.top + plotH - ((val - minY) / spanY) * plotH;

  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad.left, pad.top);
  ctx.lineTo(pad.left, h - pad.bottom);
  ctx.lineTo(w - pad.right, h - pad.bottom);
  ctx.stroke();

  ctx.fillStyle = "rgba(37, 99, 235, 0.65)";
  validPoints.forEach((pt) => {
    ctx.beginPath();
    ctx.arc(toCanvasX(pt.x), toCanvasY(pt.y), 3.5, 0, Math.PI * 2);
    ctx.fill();
  });

  if (Array.isArray(trendline) && trendline.length === 2) {
    const p0 = { x: Number(trendline[0]?.x), y: Number(trendline[0]?.y) };
    const p1 = { x: Number(trendline[1]?.x), y: Number(trendline[1]?.y) };
    if (
      Number.isFinite(p0.x) &&
      Number.isFinite(p0.y) &&
      Number.isFinite(p1.x) &&
      Number.isFinite(p1.y)
    ) {
      ctx.strokeStyle = "#dc2626";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(toCanvasX(p0.x), toCanvasY(p0.y));
      ctx.lineTo(toCanvasX(p1.x), toCanvasY(p1.y));
      ctx.stroke();
    }
  }

  ctx.fillStyle = "#334155";
  ctx.font = "12px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(xLabel, pad.left + plotW / 2, h - 10);

  ctx.save();
  ctx.translate(16, pad.top + plotH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(yLabel, 0, 0);
  ctx.restore();
}

function downloadTransformedCSV() {
  if (!state.lastTransformedValues || !state.lastTransformedValues.length) {
    setStatus("Belum ada hasil transformasi untuk diunduh.", true);
    return;
  }
  const col = sanitizeFileNamePart(state.lastTransformMeta?.column || "nilai");
  const method = sanitizeFileNamePart(state.lastTransformMeta?.method || "transformed");
  const header = `${col}_${method}`;
  const csvContent = `${header}\n${state.lastTransformedValues.join("\n")}\n`;
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = `${header}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  setStatus(`File "${header}.csv" berhasil diunduh.`);
}

function bindEvents(router) {
  document.querySelectorAll("[data-route-link]").forEach((link) => {
    link.addEventListener("click", () => {
      setTimeout(() => router?.resolve(), 0);
    });
  });

  els.csvInput?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_CSV_FILE_BYTES) {
      setStatus("Ukuran file CSV melebihi batas aman 10 MB.", true);
      e.target.value = "";
      return;
    }
    try {
      const text = await file.text();
      const parsed = parseCSVText(text);
      await applyLoadedDataset(parsed, `file "${file.name}"`);
      setStatus(`File "${file.name}" siap dianalisis.`);
    } catch (err) {
      setStatus(err.message, true);
    }
  });

  els.loadSampleBtn?.addEventListener("click", async () => {
    const samplePath = els.sampleSelect?.value || "./data/products-100.csv";
    try {
      setStatus(`Memuat sampel ${samplePath}...`);
      const parsed = await loadSampleCSV(samplePath);
      await applyLoadedDataset(parsed, `sampel ${samplePath}`);
      setStatus(`Sampel "${samplePath}" siap dianalisis.`);
    } catch (err) {
      setStatus(err.message, true);
    }
  });

  els.loadOutlierPresetBtn?.addEventListener("click", async () => {
    const presetText = "12, 14, 15, 13, 16, 14, 15, 13, 17, 14, 85, 92";
    if (els.manualInput) els.manualInput.value = presetText;
    const values = presetText.split(/[\s,;]+/).filter(Boolean);
    const parsed = {
      headers: ["Latihan_Outlier"],
      dataRows: values.map((v) => [v]),
      columns: { Latihan_Outlier: values },
    };
    await applyLoadedDataset(parsed, "skenario latihan outlier");
    setStatus("Skenario latihan outlier dimuat. Coba buka Tab 2.");
  });

  els.parseManualBtn?.addEventListener("click", async () => {
    try {
      const parsed = parseManualValues(els.manualInput?.value || "");
      await applyLoadedDataset(parsed, "input manual");
      setStatus("Data manual siap dihitung.");
    } catch (err) {
      setStatus(err.message, true);
    }
  });

  els.runDescBtn?.addEventListener("click", async () => {
    const col = els.descColSelect?.value;
    if (!col || !Object.hasOwn(state.columns, col)) {
      setStatus("Pilih kolom data terlebih dahulu.", true);
      return;
    }
    try {
      setStatus("Menghitung statistika deskriptif di Python...");
      const res = await bridge.runDescriptive(state.columns[col], setStatus);
      renderDescriptiveTable(col, res);
      drawHistogram(els.histogramCanvas, res.cleaned_data || [], col);
      setStatus(`Statistika deskriptif "${col}" selesai.`);
    } catch (err) {
      setStatus(err.message, true);
    }
  });

  els.runTransformBtn?.addEventListener("click", async () => {
    const col = els.descColSelect?.value;
    const method = els.transformMethodSelect?.value || "centering";
    if (!col || !Object.hasOwn(state.columns, col)) {
      setStatus("Pilih kolom data terlebih dahulu.", true);
      return;
    }
    try {
      setStatus("Menerapkan transformasi data di Python...");
      const res = await bridge.runTransform(state.columns[col], method, setStatus);
      state.lastTransformedValues = Array.isArray(res.transformed_data)
        ? res.transformed_data
        : [];
      state.lastTransformMeta = { column: col, method };
      const preview = state.lastTransformedValues.slice(0, 15).join(", ");
      const extra =
        state.lastTransformedValues.length > 15
          ? ` ... (${state.lastTransformedValues.length} nilai total)`
          : "";

      if (els.transformOutput) {
        els.transformOutput.innerHTML = `
          <p><strong>Metode:</strong> ${escapeHtml(res.method_label)} · <strong>Kolom:</strong> ${escapeHtml(col)}</p>
          <p><strong>Pratinjau:</strong> ${escapeHtml(preview)}${escapeHtml(extra)}</p>
        `;
      }
      setStatus("Transformasi data selesai.");
    } catch (err) {
      setStatus(err.message, true);
    }
  });

  els.copyTransformBtn?.addEventListener("click", async () => {
    if (!state.lastTransformedValues || !state.lastTransformedValues.length) {
      setStatus("Belum ada hasil transformasi untuk disalin.", true);
      return;
    }
    try {
      await navigator.clipboard.writeText(state.lastTransformedValues.join("\n"));
      setStatus("Hasil transformasi disalin ke clipboard.");
    } catch {
      setStatus("Gagal menyalin ke clipboard secara otomatis.", true);
    }
  });

  els.downloadTransformBtn?.addEventListener("click", () => {
    downloadTransformedCSV();
  });

  els.runCorrBtn?.addEventListener("click", async () => {
    const xCol = els.xColSelect?.value;
    const yCol = els.yColSelect?.value;
    if (
      !xCol ||
      !yCol ||
      !Object.hasOwn(state.columns, xCol) ||
      !Object.hasOwn(state.columns, yCol)
    ) {
      setStatus("Pilih variabel X dan Y terlebih dahulu.", true);
      return;
    }
    try {
      setStatus("Menghitung korelasi Pearson & regresi di Python...");
      const res = await bridge.runCorrelationRegression(
        state.columns[xCol],
        state.columns[yCol],
        setStatus
      );

      if (els.corrSummaryBox) {
        els.corrSummaryBox.innerHTML = `
          <p><strong>Pasangan Valid (n):</strong> ${escapeHtml(res.n_pairs)}</p>
          <p><strong>Korelasi Pearson (r):</strong> ${escapeHtml(res.pearson_r)} (${escapeHtml(res.strength)} · ${escapeHtml(res.direction)})</p>
          <p><strong>R-Squared (R²):</strong> ${escapeHtml(res.r_squared)}</p>
          <p><strong>Persamaan Regresi:</strong> ${escapeHtml(res.equation)}</p>
        `;
      }

      renderCorrelationGuide(xCol, yCol, res);
      drawScatterPlot(els.scatterCanvas, res.scatter_points || [], res.trendline, xCol, yCol);
      setStatus(`Korelasi ${xCol} vs ${yCol} selesai.`);
    } catch (err) {
      setStatus(err.message, true);
    }
  });

  els.runBayesBtn?.addEventListener("click", async () => {
    const prior = Number(els.bayesPrior?.value);
    const likelihood = Number(els.bayesLikelihood?.value);
    const evidence = Number(els.bayesEvidence?.value);
    if (!Number.isFinite(prior) || !Number.isFinite(likelihood) || !Number.isFinite(evidence)) {
      setStatus("Masukkan angka valid untuk Prior, Likelihood, dan Evidence.", true);
      return;
    }
    try {
      const res = await bridge.runBayesPosterior(prior, likelihood, evidence, setStatus);

      if (els.bayesResultBox) {
        els.bayesResultBox.innerHTML = `
          <strong>Posterior P(A|B):</strong> ${escapeHtml(res.posterior)} (${escapeHtml(res.posterior_pct)}%)
        `;
      }
      setStatus("Perhitungan Teorema Bayes selesai.");
    } catch (err) {
      setStatus(err.message, true);
    }
  });

  els.runBetaBtn?.addEventListener("click", async () => {
    const alpha = Number(els.betaAlpha?.value);
    const beta = Number(els.betaBeta?.value);
    const successes = Number(els.binomSuccess?.value);
    const trials = Number(els.binomTrials?.value);
    if (
      !Number.isFinite(alpha) ||
      !Number.isFinite(beta) ||
      !Number.isFinite(successes) ||
      !Number.isFinite(trials)
    ) {
      setStatus("Masukkan angka valid untuk parameter Beta-Binomial.", true);
      return;
    }
    try {
      const res = await bridge.runBetaBinomial(alpha, beta, successes, trials, setStatus);

      if (els.betaResultBox) {
        els.betaResultBox.innerHTML = `
          <strong>Posterior Beta(${escapeHtml(res.posterior_alpha)}, ${escapeHtml(res.posterior_beta)})</strong> · Estimasi rata-rata p: <strong>${escapeHtml(res.posterior_mean)}</strong>
        `;
      }
      setStatus("Pembaruan Beta-Binomial selesai.");
    } catch (err) {
      setStatus(err.message, true);
    }
  });

  els.runBigdataSimBtn?.addEventListener("click", async () => {
    const nRows = Number(els.bigdataRowsInput?.value || 10000);
    const threshold = Number(els.bigdataThresholdInput?.value ?? 2000000);

    if (!Number.isInteger(nRows) || nRows < 1 || nRows > 1_000_000) {
      setStatus("Jumlah baris simulasi harus berupa bilangan bulat antara 1 sampai 1.000.000.", true);
      return;
    }
    if (!Number.isFinite(threshold) || threshold < 0) {
      setStatus("Ambang transaksi besar harus berupa angka >= 0.", true);
      return;
    }

    try {
      const startTime = performance.now();
      setStatus("Menjalankan simulasi transaksi Big Data di Python...");
      const res = await bridge.runBigDataSim(nRows, threshold, setStatus);
      const elapsedMs = Math.round(performance.now() - startTime);

      const kotaHtml = Array.isArray(res?.per_kota)
        ? res.per_kota
            .map(
              (item) =>
                `<li><strong>${escapeHtml(item.kota)}</strong>: ${escapeHtml(item.jumlah)} transaksi · omzet ${escapeHtml(item.omzet)} · rata-rata ${escapeHtml(item.rata2)}</li>`
            )
            .join("")
        : "";

      const kategoriHtml = Array.isArray(res?.per_kategori)
        ? res.per_kategori
            .map(
              (item) =>
                `<li><strong>${escapeHtml(item.kategori)}</strong>: omzet ${escapeHtml(item.omzet)} · unit ${escapeHtml(item.unit)}</li>`
            )
            .join("")
        : "";

      if (els.bigdataSimResultBox) {
        els.bigdataSimResultBox.innerHTML = `
          <p><strong>Total Baris:</strong> ${escapeHtml(res?.total_baris ?? nRows)} · <strong>Transaksi Besar:</strong> ${escapeHtml(res?.jumlah_transaksi_besar ?? 0)} · <strong>Waktu:</strong> ${escapeHtml(elapsedMs)} ms</p>
          <p><strong>Ringkasan per Kota:</strong></p>
          <ul class="profile-list">${kotaHtml || `<li class="muted">Tidak ada data kota.</li>`}</ul>
          <p><strong>Ringkasan per Kategori:</strong></p>
          <ul class="profile-list">${kategoriHtml || `<li class="muted">Tidak ada data kategori.</li>`}</ul>
        `;
      }
      setStatus("Simulasi transaksi Big Data selesai.");
    } catch (err) {
      setStatus(err.message, true);
    }
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  const router = new Router({
    data: document.getElementById("view-data"),
    descriptive: document.getElementById("view-descriptive"),
    correlation: document.getElementById("view-correlation"),
    bigdata: document.getElementById("view-bigdata"),
  });
  router.init();
  bindEvents(router);

  try {
    setStatus("Memulai pemuatan runtime...", false, 5);
    await bridge.init((stepMsg) => {
      if (/memuat runtime pyodide/i.test(stepMsg)) {
        setStatus(stepMsg, false, 25);
      } else if (/memuat modul python/i.test(stepMsg)) {
        setStatus(stepMsg, false, 70);
      } else if (/siap digunakan/i.test(stepMsg)) {
        setStatus(stepMsg, false, 100);
      } else {
        setStatus(stepMsg, false, 45);
      }
    });
  } catch (err) {
    setStatus(err.message, true, 100);
  }
});