import json
import math
import re

INVALID_TOKENS = ("", "?", "NA", "N/A", "NaN", "nan", "null", "NULL", "None", "-")
_CURRENCY_RE = re.compile(r"^(?:rp|idr|usd|\$)\s*", re.IGNORECASE)
_SPACE_RE = re.compile(r"\s+")
_THOUSANDS_DOT_RE = re.compile(r"^\d{1,3}(?:\.\d{3})+$")
_THOUSANDS_COMMA_RE = re.compile(r"^\d{1,3}(?:,\d{3})+$")


def is_missing_token(val):
    if val is None:
        return True
    if isinstance(val, float) and (math.isnan(val) or math.isinf(val)):
        return True
    return str(val).strip() in INVALID_TOKENS


def _normalize_number_string(raw_str):
    s = _CURRENCY_RE.sub("", raw_str.strip())
    s = _SPACE_RE.sub("", s)
    if not s:
        return None

    sign = ""
    if s[0] in "+-":
        sign = "" if s[0] == "+" else "-"
        s = s[1:]
    if not s:
        return None

    if "." in s and "," in s:
        if s.rfind(",") > s.rfind("."):
            s = s.replace(".", "").replace(",", ".")
        else:
            s = s.replace(",", "")
    elif "," in s:
        if _THOUSANDS_COMMA_RE.match(s):
            s = s.replace(",", "")
        else:
            parts = s.split(",")
            if len(parts) == 2 and all(p.isdigit() for p in parts):
                s = f"{parts[0]}.{parts[1]}"
            else:
                return None
    elif "." in s:
        if _THOUSANDS_DOT_RE.match(s):
            s = s.replace(".", "")
        else:
            parts = s.split(".")
            if not (len(parts) == 2 and all(p.isdigit() for p in parts)):
                return None

    return f"{sign}{s}"


def try_parse_float(val):
    if isinstance(val, bool) or is_missing_token(val):
        return None
    if isinstance(val, (int, float)):
        num = float(val)
        return None if (math.isnan(num) or math.isinf(num)) else num

    normalized = _normalize_number_string(str(val))
    if not normalized:
        return None

    try:
        num = float(normalized)
        if not math.isfinite(num):
            return None
        return num
    except ValueError:
        return None


def _parse_json_arg(arg, fallback):
    if arg is None:
        return fallback
    if isinstance(arg, str):
        return json.loads(arg)
    if hasattr(arg, "to_py"):
        try:
            arg = arg.to_py()
        except Exception:
            pass
    return arg


def _safe_sample_value(val):
    if isinstance(val, float) and not math.isfinite(val):
        return str(val)
    return val


def summarize_dataset_columns(headers_json, columns_json, sample_limit=3):
    """
    Menerima daftar header dan dict {kolom: list_nilai} dalam JSON (atau objek native).
    Mengembalikan ringkasan kualitas tiap kolom agar ringan dan mudah ditampilkan di UI.
    """
    try:
        headers = _parse_json_arg(headers_json, [])
        columns = _parse_json_arg(columns_json, {})

        if not isinstance(headers, list):
            headers = list(headers)
        if not isinstance(columns, dict):
            columns = dict(columns)

        limit = max(0, int(sample_limit)) if sample_limit is not None else 3

        profiles = []
        numeric_cols = []
        categorical_cols = []
        mixed_cols = []

        for h in headers:
            col_name = str(h)
            raw_vals = columns.get(h, columns.get(col_name, []))
            if not isinstance(raw_vals, list):
                raw_vals = list(raw_vals) if raw_vals is not None else []

            total = len(raw_vals)
            missing = 0
            num_cnt = 0
            cat_cnt = 0
            samples = []

            for v in raw_vals:
                if is_missing_token(v):
                    missing += 1
                else:
                    if len(samples) < limit:
                        samples.append(_safe_sample_value(v))
                    if try_parse_float(v) is not None:
                        num_cnt += 1
                    else:
                        cat_cnt += 1

            non_missing = total - missing
            if non_missing == 0:
                ctype = "empty"
            elif num_cnt == non_missing:
                ctype = "numeric"
                numeric_cols.append(col_name)
            elif num_cnt == 0:
                ctype = "categorical"
                categorical_cols.append(col_name)
            else:
                ctype = "mixed"
                mixed_cols.append(col_name)

            missing_rate = round((missing / total) * 100, 2) if total > 0 else 0.0

            profiles.append({
                "column": col_name,
                "type": ctype,
                "total": total,
                "non_missing": non_missing,
                "numeric": num_cnt,
                "categorical": cat_cnt,
                "missing": missing,
                "missing_rate": missing_rate,
                "samples": samples,
            })

        return json.dumps({
            "status": "success",
            "column_count": len(headers),
            "numeric_columns": numeric_cols,
            "categorical_columns": categorical_cols,
            "mixed_columns": mixed_cols,
            "profiles": profiles,
        }, allow_nan=False)
    except Exception as e:
        return json.dumps({
            "status": "error",
            "message": f"Kesalahan ringkasan dataset: {str(e)}",
        }, allow_nan=False)