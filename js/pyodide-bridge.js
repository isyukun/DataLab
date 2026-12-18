const PYODIDE_CDN_URL = "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js";

function isCallablePyProxy(fn) {
  return typeof fn === "function" || (fn !== null && typeof fn === "object" && typeof fn.call === "function");
}

function destroyIfDisposable(obj) {
  if (obj && typeof obj === "object" && typeof obj.destroy === "function") {
    try {
      obj.destroy();
    } catch {
      // Abaikan jika sudah ter-dispose
    }
  }
}

export class PyodideBridge {
  constructor() {
    this.pyodide = null;
    this.ready = false;
    this._initPromise = null;
  }

  async init(onStatus = () => {}) {
    if (this.ready && this.pyodide) return this.pyodide;
    if (this._initPromise) return this._initPromise;

    this._initPromise = (async () => {
      try {
        onStatus("Memuat runtime Pyodide...");
        if (typeof window.loadPyodide !== "function") {
          await this._loadScript(PYODIDE_CDN_URL);
        }

        if (typeof window.loadPyodide !== "function") {
          throw new Error("loadPyodide tidak tersedia setelah memuat skrip runtime.");
        }

        this.pyodide = await window.loadPyodide();

        onStatus("Memuat modul Python...");
        const [descCode, infCode, prepCode, bigDataCode] = await Promise.all([
          this._fetchText("./python/descriptive.py"),
          this._fetchText("./python/inferential.py"),
          this._fetchText("./python/preprocessing.py").catch(() => ""),
          this._fetchText("./python/bigdata_spark_sim.py").catch(() => ""),
        ]);

        if (bigDataCode && typeof this.pyodide.loadPackage === "function") {
          onStatus("Memuat paket pandas untuk simulasi Big Data...");
          await this.pyodide.loadPackage("pandas");
        }

        this.pyodide.runPython(descCode);
        this.pyodide.runPython(infCode);
        if (prepCode) {
          this.pyodide.runPython(prepCode);
        }
        if (bigDataCode) {
          this.pyodide.runPython(bigDataCode);
        }

        this.ready = true;
        onStatus("Python siap digunakan.");
        return this.pyodide;
      } catch (err) {
        this.ready = false;
        this.pyodide = null;
        throw err;
      } finally {
        this._initPromise = null;
      }
    })();

    return this._initPromise;
  }

  _loadScript(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) {
        if (existing.dataset.loaded === "true" || typeof window.loadPyodide === "function") {
          resolve();
          return;
        }
        if (existing.dataset.loadError === "true") {
          reject(new Error(`Gagal memuat skrip: ${src}`));
          return;
        }
        existing.addEventListener("load", resolve, { once: true });
        existing.addEventListener(
          "error",
          () => reject(new Error(`Gagal memuat skrip: ${src}`)),
          { once: true }
        );
        return;
      }

      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.onload = () => {
        script.dataset.loaded = "true";
        resolve();
      };
      script.onerror = () => {
        script.dataset.loadError = "true";
        reject(new Error(`Gagal memuat skrip: ${src}`));
      };
      document.head.appendChild(script);
    });
  }

  async _fetchText(path) {
    const res = await fetch(path, { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`Gagal mengambil file ${path} (HTTP ${res.status})`);
    }
    return res.text();
  }

  _callPythonJson(funcName, ...args) {
    if (!this.pyodide) {
      throw new Error("Runtime Pyodide belum diinisialisasi.");
    }

    const fn = this.pyodide.globals.get(funcName);
    if (!isCallablePyProxy(fn)) {
      destroyIfDisposable(fn);
      throw new Error(`Fungsi Python "${funcName}" belum tersedia.`);
    }

    let rawResult = null;
    try {
      rawResult = fn(...args);
      const jsonStr = typeof rawResult === "string" ? rawResult : String(rawResult);
      const parsed = JSON.parse(jsonStr);
      if (!parsed || typeof parsed !== "object") {
        throw new Error(`Respons JSON dari "${funcName}" tidak valid.`);
      }
      if (parsed.status === "error") {
        throw new Error(parsed.message || `Terjadi kesalahan pada "${funcName}".`);
      }
      return parsed;
    } finally {
      destroyIfDisposable(rawResult);
      destroyIfDisposable(fn);
    }
  }

  async runColumnProfile(colName, rawArray, onStatus) {
    await this.init(onStatus);
    return this._callPythonJson(
      "inspect_column_profile",
      String(colName),
      JSON.stringify(rawArray ?? [])
    );
  }

  async runDatasetSummary(headers, columns, onStatus) {
    await this.init(onStatus);
    return this._callPythonJson(
      "summarize_dataset_columns",
      JSON.stringify(headers ?? []),
      JSON.stringify(columns ?? {})
    );
  }

  async runDescriptive(rawArray, onStatus) {
    await this.init(onStatus);
    return this._callPythonJson("calculate_descriptive", JSON.stringify(rawArray ?? []));
  }

  async runTransform(rawArray, method = "centering", onStatus) {
    await this.init(onStatus);
    return this._callPythonJson(
      "transform_data",
      JSON.stringify(rawArray ?? []),
      String(method)
    );
  }

  async runCorrelationRegression(rawXArray, rawYArray, onStatus) {
    await this.init(onStatus);
    return this._callPythonJson(
      "calculate_correlation_regression",
      JSON.stringify(rawXArray ?? []),
      JSON.stringify(rawYArray ?? [])
    );
  }

  async runBayesPosterior(prior, likelihood, evidence, onStatus) {
    await this.init(onStatus);
    return this._callPythonJson(
      "calculate_bayes_posterior",
      Number(prior),
      Number(likelihood),
      Number(evidence)
    );
  }

  async runBetaBinomial(alpha, beta, successes, trials, onStatus) {
    await this.init(onStatus);
    return this._callPythonJson(
      "update_beta_binomial",
      Number(alpha),
      Number(beta),
      Number(successes),
      Number(trials)
    );
  }

  async runBigDataSim(nRows = 50_000, threshold = 2_000_000, onStatus) {
    await this.init(onStatus);
    const parsed = this._callPythonJson(
      "jalankan_praktikum_bigdata",
      Number(nRows),
      Number(threshold)
    );
    return parsed;
  }
}