import json
import math
import re
import statistics

INVALID_TOKENS = ("", "?", "NA", "N/A", "NaN", "nan", "null", "NULL", "None", "-")
_CURRENCY_RE = re.compile(r"^(?:rp|idr|usd|\$)\s*", re.IGNORECASE)
_SPACE_RE = re.compile(r"\s+")
_THOUSANDS_DOT_RE = re.compile(r"^\d{1,3}(?:\.\d{3})+$")
_THOUSANDS_COMMA_RE = re.compile(r"^\d{1,3}(?:,\d{3})+$")


def _is_missing_token(val):
    if val is None:
        return True
    if isinstance(val, float) and (math.isnan(val) or math.isinf(val)):
        return True
    return str(val).strip() in INVALID_TOKENS


def _parse_number(val):
    if isinstance(val, bool) or _is_missing_token(val):
        return None
    if isinstance(val, (int, float)):
        num = float(val)
        return None if (math.isnan(num) or math.isinf(num)) else num

    s = _CURRENCY_RE.sub("", str(val).strip())
    s = _SPACE_RE.sub("", s)
    if not s:
        return None

    # Tangani tanda minus di depan setelah pembersihan spasi/mata uang
    sign = -1.0 if s.startswith("-") else 1.0
    if s[0] in "+-":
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

    try:
        num = sign * float(s)
        return None if (math.isnan(num) or math.isinf(num)) else num
    except ValueError:
        return None


def _parse_json_arg(arg, fallback):
    if arg is None:
        return fallback
    if isinstance(arg, str):
        return json.loads(arg)
    if isinstance(arg, list):
        return arg
    try:
        return list(arg)
    except TypeError:
        return arg


def _round_num(val, digits=4):
    num = float(val)
    if not math.isfinite(num):
        raise ValueError("Nilai numerik tidak berhingga/valid.")
    rounded = round(num, digits)
    return 0.0 if rounded == 0.0 else rounded


def _to_json(payload):
    return json.dumps(payload, allow_nan=False)


def clean_numeric_list(raw_data):
    """Membersihkan list mentah menjadi list float valid."""
    cleaned = []
    for item in raw_data:
        num = _parse_number(item)
        if num is not None:
            cleaned.append(num)
    return cleaned


def inspect_column_profile(col_name, raw_data_json):
    """Menganalisis profil kualitas satu kolom untuk kebutuhan DataLab."""
    try:
        raw_list = _parse_json_arg(raw_data_json, [])
        if not isinstance(raw_list, list):
            raise ValueError("Input raw_data_json harus berupa list atau JSON array.")

        total_count = len(raw_list)
        missing_count = 0
        numeric_count = 0
        non_numeric_tokens = []

        for item in raw_list:
            if _is_missing_token(item):
                missing_count += 1
                continue
            num = _parse_number(item)
            if num is not None:
                numeric_count += 1
            else:
                non_numeric_tokens.append(str(item).strip())

        non_missing = total_count - missing_count
        if non_missing == 0:
            col_type = "empty"
        elif numeric_count == non_missing:
            col_type = "numeric"
        elif numeric_count == 0:
            col_type = "categorical"
        else:
            col_type = "mixed"

        sample_categories = sorted(set(non_numeric_tokens))[:5]

        return _to_json({
            "status": "success",
            "column": str(col_name),
            "col_type": col_type,
            "total_count": total_count,
            "numeric_count": numeric_count,
            "missing_count": missing_count,
            "categorical_count": len(non_numeric_tokens),
            "sample_categories": sample_categories,
        })
    except Exception as e:
        return _to_json({
            "status": "error",
            "message": f"Kesalahan profil kolom: {str(e)}",
        })


def calculate_descriptive(raw_data_json):
    """Menghitung statistika deskriptif, Z-scores, outlier IQR, dan data bersih."""
    try:
        raw_list = _parse_json_arg(raw_data_json, [])
        if not isinstance(raw_list, list):
            raise ValueError("Input raw_data_json harus berupa list atau JSON array.")

        data = clean_numeric_list(raw_list)
        n = len(data)

        if n == 0:
            return _to_json({
                "status": "error",
                "message": "Tidak ada data numerik yang valid untuk dihitung.",
            })

        sorted_data = sorted(data)
        mean_val = statistics.mean(data)
        median_val = statistics.median(data)

        modes = statistics.multimode(data)
        if len(modes) == 1:
            mode_val = _round_num(modes[0])
        else:
            mode_val = [_round_num(m) for m in modes[:3]]

        min_val = sorted_data[0]
        max_val = sorted_data[-1]
        range_val = max_val - min_val

        if n >= 4:
            quantiles = statistics.quantiles(data, n=4)
            q1, q3 = quantiles[0], quantiles[2]
        else:
            q1, q3 = min_val, max_val
        iqr_val = q3 - q1

        lower_fence = q1 - (1.5 * iqr_val)
        upper_fence = q3 + (1.5 * iqr_val)
        outliers = [_round_num(x) for x in data if x < lower_fence or x > upper_fence]

        if n > 1:
            variance_val = statistics.variance(data)
            stdev_val = statistics.stdev(data)
        else:
            variance_val = 0.0
            stdev_val = 0.0

        pop_variance_val = statistics.pvariance(data)
        pop_stdev_val = statistics.pstdev(data)

        z_scores = [
            _round_num((x - mean_val) / stdev_val) if stdev_val > 0 else 0.0
            for x in data
        ]

        return _to_json({
            "status": "success",
            "count": n,
            "mean": _round_num(mean_val),
            "median": _round_num(median_val),
            "mode": mode_val,
            "min": _round_num(min_val),
            "max": _round_num(max_val),
            "range": _round_num(range_val),
            "q1": _round_num(q1),
            "q3": _round_num(q3),
            "iqr": _round_num(iqr_val),
            "outlier_count": len(outliers),
            "outliers_preview": outliers[:10],
            "variance": _round_num(variance_val),
            "stdev": _round_num(stdev_val),
            "pop_variance": _round_num(pop_variance_val),
            "pop_stdev": _round_num(pop_stdev_val),
            "z_scores": z_scores,
            "cleaned_data": [_round_num(x) for x in data],
        })

    except Exception as e:
        return _to_json({
            "status": "error",
            "message": f"Kesalahan pemrosesan deskriptif: {str(e)}",
        })


def transform_data(raw_data_json, method="centering"):
    """Melakukan transformasi data numerik (centering, standardization, minmax)."""
    try:
        raw_list = _parse_json_arg(raw_data_json, [])
        if not isinstance(raw_list, list):
            raise ValueError("Input raw_data_json harus berupa list atau JSON array.")

        data = clean_numeric_list(raw_list)
        n = len(data)

        if n == 0:
            return _to_json({
                "status": "error",
                "message": "Tidak ada data numerik valid untuk ditransformasikan.",
            })

        mode = (method or "centering").strip().lower()
        mean_val = statistics.mean(data)

        if mode == "centering":
            transformed = [_round_num(x - mean_val) for x in data]
            label = "Centering (x - rata-rata)"

        elif mode == "standardization":
            stdev_val = statistics.stdev(data) if n > 1 else 0.0
            if stdev_val == 0:
                return _to_json({
                    "status": "error",
                    "message": "Standar deviasi 0; standarisasi Z-score tidak dapat dihitung.",
                })
            transformed = [_round_num((x - mean_val) / stdev_val) for x in data]
            label = "Standarisasi Z-Score ((x - rata-rata) / s)"

        elif mode == "minmax":
            min_val = min(data)
            max_val = max(data)
            span = max_val - min_val
            if span == 0:
                return _to_json({
                    "status": "error",
                    "message": "Nilai maksimum sama dengan minimum; min-max scaling tidak dapat dihitung.",
                })
            transformed = [_round_num((x - min_val) / span) for x in data]
            label = "Min-Max Scaling [0, 1]"

        else:
            return _to_json({
                "status": "error",
                "message": f"Metode transformasi tidak dikenal: {method}",
            })

        return _to_json({
            "status": "success",
            "method": mode,
            "method_label": label,
            "count": n,
            "transformed_data": transformed,
        })

    except Exception as e:
        return _to_json({
            "status": "error",
            "message": f"Kesalahan transformasi data: {str(e)}",
        })