const INVALID_TOKENS = new Set([
  "",
  "?",
  "NA",
  "N/A",
  "NaN",
  "nan",
  "null",
  "NULL",
  "None",
  "-",
]);

function splitCSVRecords(text) {
  const input = String(text || "").replace(/^\uFEFF/, "");
  const records = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    const next = input[i + 1];

    if (ch === '"') {
      if (inQuotes && next === '"') {
        cell += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "\r" && !inQuotes) {
      if (next === "\n") {
        i += 1;
      }
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) {
        records.push(row);
      }
      row = [];
      cell = "";
    } else if (ch === "\n" && !inQuotes) {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) {
        records.push(row);
      }
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c.length > 0)) {
      records.push(row);
    }
  }

  return records;
}

function parseDelimitedRecord(fields, delimiter) {
  const joined = fields.join("\n");
  const cells = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < joined.length; i += 1) {
    const ch = joined[i];
    if (ch === '"') {
      if (inQuotes && joined[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function detectDelimiter(headerFields) {
  const commaCount = parseDelimitedRecord(headerFields, ",").length;
  const semiCount = parseDelimitedRecord(headerFields, ";").length;
  return semiCount > commaCount ? ";" : ",";
}

function normalizeHeaders(rawHeaders) {
  const seen = new Map();
  return rawHeaders.map((h, idx) => {
    const base = String(h || "").replace(/^\uFEFF/, "").trim() || `Kolom_${idx + 1}`;
    const count = seen.get(base) || 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });
}

export function parseCSVText(text) {
  const records = splitCSVRecords(text);
  if (records.length < 2) {
    throw new Error("CSV minimal harus memiliki baris header dan 1 baris data.");
  }

  const delimiter = detectDelimiter(records[0]);
  const headers = normalizeHeaders(parseDelimitedRecord(records[0], delimiter));
  const dataRows = records.slice(1).map((recFields) => {
    const row = parseDelimitedRecord(recFields, delimiter);
    return headers.map((_, colIdx) => (row[colIdx] !== undefined ? row[colIdx] : ""));
  });

  const columns = {};
  headers.forEach((header, colIdx) => {
    columns[header] = dataRows.map((r) => r[colIdx] ?? "");
  });

  return { headers, dataRows, columns };
}

export function parseManualValues(rawText) {
  const raw = String(rawText || "").trim();
  if (!raw) {
    throw new Error("Masukkan data terlebih dahulu.");
  }
  const values = raw.split(/[\s,;]+/).filter(Boolean);
  if (!values.length) {
    throw new Error("Tidak ada token data valid yang dapat dibaca.");
  }
  const headers = ["Data Input"];
  const dataRows = values.map((v) => [v]);
  const columns = { "Data Input": values };
  return { headers, dataRows, columns };
}

export async function loadSampleCSV(samplePath) {
  const res = await fetch(samplePath, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Gagal memuat sampel "${samplePath}" (HTTP ${res.status})`);
  }
  const text = await res.text();
  return parseCSVText(text);
}

function tryParseNumericLocale(rawStr) {
  const stripped = String(rawStr || "")
    .trim()
    .replace(/^(?:rp|idr|usd|\$)\s*/i, "")
    .replace(/\s+/g, "");
  if (!stripped || /^(?:true|false)$/i.test(stripped)) {
    return null;
  }

  let sign = "";
  let body = stripped;
  if (body.startsWith("+") || body.startsWith("-")) {
    sign = body[0] === "-" ? "-" : "";
    body = body.slice(1);
  }
  if (!body) {
    return null;
  }

  if (body.includes(".") && body.includes(",")) {
    if (body.lastIndexOf(",") > body.lastIndexOf(".")) {
      body = body.replace(/\./g, "").replace(",", ".");
    } else {
      body = body.replace(/,/g, "");
    }
  } else if (body.includes(",")) {
    if (/^\d{1,3}(?:,\d{3})+$/.test(body)) {
      body = body.replace(/,/g, "");
    } else {
      const parts = body.split(",");
      if (parts.length === 2 && parts[1].length >= 1 && parts[1].length <= 2 && /^\d+$/.test(parts[1])) {
        body = `${parts[0]}.${parts[1]}`;
      } else {
        return null;
      }
    }
  } else if (body.includes(".")) {
    if (/^\d{1,3}(?:\.\d{3})+$/.test(body)) {
      body = body.replace(/\./g, "");
    } else {
      const parts = body.split(".");
      if (!(parts.length === 2 && parts.every((p) => /^\d+$/.test(p)))) {
        return null;
      }
    }
  }

  const normalized = `${sign}${body}`;
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(normalized)) {
    return null;
  }

  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

export function buildLocalColumnSummary(headers, columns) {
  const safeHeaders = Array.isArray(headers) ? headers : [];
  return safeHeaders.map((col) => {
    const vals = Array.isArray(columns?.[col]) ? columns[col] : [];
    let missing = 0;
    let numeric = 0;
    let categorical = 0;

    vals.forEach((v) => {
      if (v === null || v === undefined) {
        missing += 1;
        return;
      }

      if (typeof v === "boolean") {
        categorical += 1;
        return;
      }

      if (typeof v === "number") {
        if (Number.isFinite(v)) {
          numeric += 1;
        } else {
          missing += 1;
        }
        return;
      }

      const s = String(v).trim();
      if (INVALID_TOKENS.has(s)) {
        missing += 1;
        return;
      }

      if (tryParseNumericLocale(s) !== null) {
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