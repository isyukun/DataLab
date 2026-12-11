export function parseCSVText(text) {
  const lines = String(text || "")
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

  return { headers, dataRows, columns };
}

export function parseManualValues(rawText) {
  const raw = String(rawText || "").trim();
  if (!raw) {
    throw new Error("Masukkan data terlebih dahulu.");
  }
  const values = raw.split(/[\s,;]+/).filter(Boolean);
  const headers = ["Data Input"];
  const dataRows = values.map((v) => [v]);
  const columns = { "Data Input": values };
  return { headers, dataRows, columns };
}

export async function loadSampleCSV(samplePath) {
  const res = await fetch(samplePath);
  if (!res.ok) {
    throw new Error(`Gagal memuat sampel "${samplePath}" (HTTP ${res.status})`);
  }
  const text = await res.text();
  return parseCSVText(text);
}

export function buildLocalColumnSummary(headers, columns) {
  const invalidTokens = new Set(["", "?", "NA", "N/A", "NaN", "null", "None", "-"]);
  return headers.map((col) => {
    const vals = columns[col] || [];
    let missing = 0;
    let numeric = 0;
    let categorical = 0;

    vals.forEach((v) => {
      const s = v === null || v === undefined ? "" : String(v).trim();
      if (invalidTokens.has(s)) {
        missing += 1;
        return;
      }
      const num = Number(s.replace(",", "."));
      if (Number.isFinite(num)) {
        numeric += 1;
      } else {
        categorical += 1;
      }
    });

    const nonMissing = vals.length - missing;
    let type = "mixed";
    if (nonMissing === 0) type = "empty";
    else if (numeric === nonMissing) type = "numeric";
    else if (numeric === 0) type = "categorical";

    return { column: col, type, total: vals.length, numeric, categorical, missing };
  });
}