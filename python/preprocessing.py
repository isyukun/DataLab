import json
import math


INVALID_TOKENS = ("", "?", "NA", "N/A", "NaN", "null", "None", "-")


def is_missing_token(val):
    if val is None:
        return True
    return str(val).strip() in INVALID_TOKENS


def try_parse_float(val):
    if is_missing_token(val):
        return None
    s = str(val).strip().replace(",", ".")
    try:
        num = float(s)
        if math.isnan(num) or math.isinf(num):
            return None
        return num
    except ValueError:
        return None


def summarize_dataset_columns(headers_json, columns_json):
    """
    Menerima daftar header dan dict {kolom: list_nilai} dalam JSON.
    Mengembalikan ringkasan kualitas tiap kolom agar ringan dan mudah ditampilkan di UI.
    """
    try:
        headers = json.loads(headers_json) if isinstance(headers_json, str) else headers_json
        columns = json.loads(columns_json) if isinstance(columns_json, str) else columns_json

        profiles = []
        numeric_cols = []
        categorical_cols = []

        for h in headers:
            raw_vals = columns.get(h, [])
            total = len(raw_vals)
            missing = 0
            num_cnt = 0
            cat_cnt = 0

            for v in raw_vals:
                if is_missing_token(v):
                    missing += 1
                elif try_parse_float(v) is not None:
                    num_cnt += 1
                else:
                    cat_cnt += 1

            non_missing = total - missing
            if non_missing == 0:
                ctype = "empty"
            elif num_cnt == non_missing:
                ctype = "numeric"
                numeric_cols.append(h)
            elif num_cnt == 0:
                ctype = "categorical"
                categorical_cols.append(h)
            else:
                ctype = "mixed"

            profiles.append({
                "column": h,
                "type": ctype,
                "total": total,
                "numeric": num_cnt,
                "categorical": cat_cnt,
                "missing": missing,
            })

        return json.dumps({
            "status": "success",
            "column_count": len(headers),
            "numeric_columns": numeric_cols,
            "categorical_columns": categorical_cols,
            "profiles": profiles,
        })
    except Exception as e:
        return json.dumps({
            "status": "error",
            "message": f"Kesalahan ringkasan dataset: {str(e)}"
        })