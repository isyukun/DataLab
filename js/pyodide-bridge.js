const PYODIDE_CDN_URL = "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js";

export class PyodideBridge {
  constructor() {
    this.pyodide = null;
    this.ready = false;
  }

  async init(onStatus = () => {}) {
    if (this.ready && this.pyodide) return this.pyodide;

    onStatus("Memuat runtime Pyodide...");
    if (typeof window.loadPyodide !== "function") {
      await this._loadScript(PYODIDE_CDN_URL);
    }

    this.pyodide = await window.loadPyodide();

    onStatus("Memuat modul Python (descriptive.py, inferential.py & preprocessing.py)...");
    const [descCode, infCode, prepCode] = await Promise.all([
      this._fetchText("./python/descriptive.py"),
      this._fetchText("./python/inferential.py"),
      this._fetchText("./python/preprocessing.py").catch(() => ""),
    ]);

    this.pyodide.runPython(descCode);
    this.pyodide.runPython(infCode);
    if (prepCode) {
      this.pyodide.runPython(prepCode);
    }

    this.ready = true;
    onStatus("Python siap digunakan.");
    return this.pyodide;
  }

  _loadScript(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) {
        existing.addEventListener("load", resolve, { once: true });
        existing.addEventListener("error", reject, { once: true });
        return;
      }
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.onload = resolve;
      script.onerror = () => reject(new Error(`Gagal memuat skrip: ${src}`));
      document.head.appendChild(script);
    });
  }

  async _fetchText(path) {
    const res = await fetch(path);
    if (!res.ok) {
      throw new Error(`Gagal mengambil file ${path} (HTTP ${res.status})`);
    }
    return res.text();
  }

  _callPythonJson(funcName, ...args) {
    const fn = this.pyodide.globals.get(funcName);
    if (typeof fn !== "function") {
      throw new Error(`Fungsi Python "${funcName}" belum tersedia.`);
    }
    const rawResult = fn(...args);
    const jsonStr = typeof rawResult === "string" ? rawResult : String(rawResult);
    const parsed = JSON.parse(jsonStr);
    if (parsed.status === "error") {
      throw new Error(parsed.message);
    }
    return parsed;
  }

  async runColumnProfile(colName, rawArray) {
    await this.init();
    return this._callPythonJson("inspect_column_profile", String(colName), JSON.stringify(rawArray));
  }

  async runDatasetSummary(headers, columns) {
    await this.init();
    return this._callPythonJson(
      "summarize_dataset_columns",
      JSON.stringify(headers),
      JSON.stringify(columns)
    );
  }

  async runDescriptive(rawArray) {
    await this.init();
    return this._callPythonJson("calculate_descriptive", JSON.stringify(rawArray));
  }

  async runTransform(rawArray, method) {
    await this.init();
    return this._callPythonJson("transform_data", JSON.stringify(rawArray), method);
  }

  async runCorrelationRegression(rawXArray, rawYArray) {
    await this.init();
    return this._callPythonJson(
      "calculate_correlation_regression",
      JSON.stringify(rawXArray),
      JSON.stringify(rawYArray)
    );
  }

  async runBayesPosterior(prior, likelihood, evidence) {
    await this.init();
    return this._callPythonJson(
      "calculate_bayes_posterior",
      Number(prior),
      Number(likelihood),
      Number(evidence)
    );
  }

  async runBetaBinomial(alpha, beta, successes, trials) {
    await this.init();
    return this._callPythonJson(
      "update_beta_binomial",
      Number(alpha),
      Number(beta),
      Number(successes),
      Number(trials)
    );
  }
}