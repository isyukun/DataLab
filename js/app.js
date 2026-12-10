import { Router } from "./router.js";
import { PyodideBridge } from "./pyodide-bridge.js";

const state = {
  headers: [],
  rows: [],
  columns: {},
  lastTransformedValues: null,
};

const bridge = new PyodideBridge();

const els = {
  statusBadge: document.getElementById("runtime-status"),
  csvInput: document.getElementById("csv-file-input"),
  manualInput: document.getElementById("manual-data-input"),
  parseManualBtn: document.getElementById("parse-manual-btn"),
  datasetSummary: document.getElementById("dataset-summary"),

  descColSelect: document.getElementById("desc-col-select"),
  runDescBtn: document.getElementById("run-desc-btn"),
  descResultBody: document.getElementById("desc-result-body"),
  histogramCanvas: document.getElementById("histogram-canvas"),

  transformMethodSelect: document.getElementById("transform-method-select"),
  runTransformBtn: document.getElementById("run-transform-btn"),
  copyTransformBtn: document.getElementById("copy-transform-btn"),
  transformOutput: document.getElementById("transform-output"),

  xColSelect: document.getElementById("x-col-select"),
  yColSelect: document.getElementById("y-col-select"),
  runCorrBtn: document.getElementById("run-corr-btn"),
  corrSummaryBox: document.getElementById("corr-summary-box"),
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
};

function setStatus(msg, isError = false) {
  if (!els.statusBadge) return;
  els.statusBadge.textContent = msg;
  els.statusBadge.dataset.state = isError ? "error" : "ready";
}

function parseCSVText(text) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length < 2) {
    throw new Error("CSV minimal harus memiliki baris header dan 1 baris data.");
  }

  const delimiter = lines[0].includes(";") && !lines[0].includes(",") ? ";" : ",";
  const splitRow = (rowLine) =>
    rowLine.split(delimiter).map((cell) => cell.trim().replace(/^"|"$/g, ""));

  const headers = splitRow(lines[0]);
  const dataRows = lines.slice(1).map(splitRow);

  const columns = {};
  headers.forEach((header, colIdx) => {
    columns[header] = dataRows.map((r) => (r[colIdx] !== undefined ? r[colIdx] : ""));
  });

  state.headers = headers;
  state.rows = dataRows;
  state.columns = columns;

  populateColumnSelects(headers);
  if (els.datasetSummary) {
    els.datasetSummary.textContent = `${headers.length} kolom · ${dataRows.length} baris dimuat (${headers.join(", ")})`;
  }
}

function populateColumnSelects(headers) {
  const selects = [els.descColSelect, els.xColSelect, els.yColSelect].filter(Boolean);
  selects.forEach((select) => {
    select.innerHTML = "";
    headers.forEach((h) => {
      const opt = document.createElement("option");
      opt.value = h;
      opt.textContent = h;
      select.appendChild(opt);
    });
  });

  if (headers.includes("engine-size") && els.xColSelect) {
    els.xColSelect.value = "engine-size";
  }
  if (headers.includes("price") && els.yColSelect) {
    els.yColSelect.value = "price";
  }
  if (headers.includes("price") && els.descColSelect) {
    els.descColSelect.value = "price";
  }
}

function renderDescriptiveTable(colName, res) {
  if (!els.descResultBody) return;
  const modeText = Array.isArray(res.mode) ? res.mode.join(", ") : res.mode;
  const popVar = res.pop_variance ?? res.variance;
  const popStd = res.pop_stdev ?? res.stdev;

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
    ["Ragam / Varians Contoh (s², n-1)", res.variance],
    ["Simpangan Baku Contoh (s, n-1)", res.stdev],
    ["Ragam / Varians Populasi (σ², N)", popVar],
    ["Simpangan Baku Populasi (σ, N)", popStd],
  ];

  els.descResultBody.innerHTML = rows
    .map(([label, val]) => `<tr><td>${label}</td><td><strong>${val}</strong></td></tr>`)
    .join("");
}

function drawHistogram(canvas, values, colLabel) {
  if (!canvas || !Array.isArray(values) || values.length === 0) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const pad = { top: 28, right: 20, bottom: 44, left: 48 };

  ctx.clearRect(0, 0, w, h);

  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const binsCount = Math.min(10, Math.max(4, Math.round(Math.sqrt(values.length))));
  const span = maxVal - minVal || 1;
  const binWidth = span / binsCount;
  const counts = new Array(binsCount).fill(0);

  values.forEach((v) => {
    let idx = Math.floor((v - minVal) / binWidth);
    if (idx >= binsCount) idx = binsCount - 1;
    if (idx < 0) idx = 0;
    counts[idx] += 1;
  });

  const maxCount = Math.max(...counts, 1);
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;
  const barSlotW = plotW / binsCount;

  // Sumbu
  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad.left, pad.top);
  ctx.lineTo(pad.left, h - pad.bottom);
  ctx.lineTo(w - pad.right, h - pad.bottom);
  ctx.stroke();

  // Batang histogram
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
  if (!canvas || !points.length) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const pad = { top: 24, right: 24, bottom: 44, left: 64 };

  ctx.clearRect(0, 0, w, h);

  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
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
  points.forEach((pt) => {
    ctx.beginPath();
    ctx.arc(toCanvasX(pt.x), toCanvasY(pt.y), 3.5, 0, Math.PI * 2);
    ctx.fill();
  });

  if (trendline && trendline.length === 2) {
    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(toCanvasX(trendline[0].x), toCanvasY(trendline[0].y));
    ctx.lineTo(toCanvasX(trendline[1].x), toCanvasY(trendline[1].y));
    ctx.stroke();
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

function bindEvents() {
  els.csvInput?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      parseCSVText(text);
      setStatus(`File "${file.name}" siap dianalisis.`);
    } catch (err) {
      setStatus(err.message, true);
    }
  });

  els.parseManualBtn?.addEventListener("click", () => {
    try {
      const raw = (els.manualInput?.value || "").trim();
      if (!raw) throw new Error("Masukkan data terlebih dahulu.");
      const values = raw.split(/[\s,;]+/).filter(Boolean);
      state.headers = ["Data Input"];
      state.rows = values.map((v) => [v]);
      state.columns = { "Data Input": values };
      populateColumnSelects(state.headers);
      if (els.datasetSummary) {
        els.datasetSummary.textContent = `1 kolom · ${values.length} nilai manual dimuat`;
      }
      setStatus("Data manual siap dihitung.");
    } catch (err) {
      setStatus(err.message, true);
    }
  });

  els.runDescBtn?.addEventListener("click", async () => {
    const col = els.descColSelect?.value;
    if (!col || !state.columns[col]) {
      setStatus("Pilih kolom data terlebih dahulu.", true);
      return;
    }
    try {
      setStatus("Menghitung statistika deskriptif di Python...");
      const res = await bridge.runDescriptive(state.columns[col]);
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
    if (!col || !state.columns[col]) {
      setStatus("Pilih kolom data terlebih dahulu.", true);
      return;
    }
    try {
      setStatus("Menerapkan transformasi data di Python...");
      const res = await bridge.runTransform(state.columns[col], method);
      state.lastTransformedValues = res.transformed_data || [];
      const preview = state.lastTransformedValues.slice(0, 15).join(", ");
      const extra =
        state.lastTransformedValues.length > 15
          ? ` ... (${state.lastTransformedValues.length} nilai total)`
          : "";

      if (els.transformOutput) {
        els.transformOutput.innerHTML = `
          <p><strong>Metode:</strong> ${res.method_label} · <strong>Kolom:</strong> ${col}</p>
          <p><strong>Pratinjau:</strong> ${preview}${extra}</p>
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

  els.runCorrBtn?.addEventListener("click", async () => {
    const xCol = els.xColSelect?.value;
    const yCol = els.yColSelect?.value;
    if (!xCol || !yCol || !state.columns[xCol] || !state.columns[yCol]) {
      setStatus("Pilih variabel X dan Y terlebih dahulu.", true);
      return;
    }
    try {
      setStatus("Menghitung korelasi Pearson & regresi di Python...");
      const res = await bridge.runCorrelationRegression(state.columns[xCol], state.columns[yCol]);

      if (els.corrSummaryBox) {
        els.corrSummaryBox.innerHTML = `
          <p><strong>Pasangan Valid (n):</strong> ${res.n_pairs}</p>
          <p><strong>Korelasi Pearson (r):</strong> ${res.pearson_r} (${res.strength} · ${res.direction})</p>
          <p><strong>R-Squared (R²):</strong> ${res.r_squared}</p>
          <p><strong>Persamaan Regresi:</strong> ${res.equation}</p>
        `;
      }

      drawScatterPlot(els.scatterCanvas, res.scatter_points, res.trendline, xCol, yCol);
      setStatus(`Korelasi ${xCol} vs ${yCol} selesai.`);
    } catch (err) {
      setStatus(err.message, true);
    }
  });

  els.runBayesBtn?.addEventListener("click", async () => {
    try {
      const prior = els.bayesPrior?.value;
      const likelihood = els.bayesLikelihood?.value;
      const evidence = els.bayesEvidence?.value;
      const res = await bridge.runBayesPosterior(prior, likelihood, evidence);

      if (els.bayesResultBox) {
        els.bayesResultBox.innerHTML = `
          <strong>Posterior P(A|B):</strong> ${res.posterior} (${res.posterior_pct}%)
        `;
      }
      setStatus("Perhitungan Teorema Bayes selesai.");
    } catch (err) {
      setStatus(err.message, true);
    }
  });

  els.runBetaBtn?.addEventListener("click", async () => {
    try {
      const alpha = els.betaAlpha?.value;
      const beta = els.betaBeta?.value;
      const successes = els.binomSuccess?.value;
      const trials = els.binomTrials?.value;
      const res = await bridge.runBetaBinomial(alpha, beta, successes, trials);

      if (els.betaResultBox) {
        els.betaResultBox.innerHTML = `
          <strong>Posterior Beta(${res.posterior_alpha}, ${res.posterior_beta})</strong> · Estimasi rata-rata p: <strong>${res.posterior_mean}</strong>
        `;
      }
      setStatus("Pembaruan Beta-Binomial selesai.");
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
  });
  router.init();
  bindEvents();

  function initScreenProtection() {
    const shield = document.getElementById("focus-shield");

    // Blokir klik kanan pada halaman & canvas grafik
    document.addEventListener("contextmenu", (e) => e.preventDefault());

    // Blokir tombol PrintScreen, Ctrl+P, Ctrl+S, dan shortcut screenshot umum
    document.addEventListener("keydown", async (e) => {
      const key = e.key.toLowerCase();
      const isBlockedCombo =
        e.key === "PrintScreen" ||
        ((e.ctrlKey || e.metaKey) && (key === "p" || key === "s" || key === "u")) ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && (key === "s" || key === "i"));

      if (isBlockedCombo) {
        e.preventDefault();
        if (e.key === "PrintScreen" && navigator.clipboard?.writeText) {
          try {
            await navigator.clipboard.writeText("Screenshot dinonaktifkan — Mode Belajar.");
          } catch {}
        }
        setStatus("Tangkapan layar & cetak halaman dinonaktifkan (Mode Belajar).", true);
      }
    });

    // Sensor halaman saat jendela kehilangan fokus (misal saat membuka Snipping Tool)
    window.addEventListener("blur", () => {
      if (shield) shield.hidden = false;
    });

    window.addEventListener("focus", () => {
      if (shield) shield.hidden = true;
    });

    shield?.addEventListener("click", () => {
      shield.hidden = true;
    });
  }

  try {
    await bridge.init(setStatus);
  } catch (err) {
    setStatus(err.message, true);
  }
});