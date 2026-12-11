import json
import math
import statistics


def clean_numeric_list(raw_data):
    """
    Membersihkan list mentah (bisa berisi string angka, '?', None, atau spasi)
    menjadi list float yang valid.
    """
    cleaned = []
    for item in raw_data:
        if item is None:
            continue
        val_str = str(item).strip()
        if val_str in ("", "?", "NA", "NaN", "null", "None"):
            continue
        try:
            num = float(val_str.replace(",", "."))
            if not math.isnan(num) and not math.isinf(num):
                cleaned.append(num)
        except ValueError:
            continue
    return cleaned


def inspect_column_profile(col_name, raw_data_json):
    """
    Menganalisis profil kualitas satu kolom (jumlah total, valid numerik, missing/'?',
    dan kategori unik) untuk kebutuhan DataLab Tahap 1.
    """
    try:
        raw_list = json.loads(raw_data_json) if isinstance(raw_data_json, str) else raw_data_json
        total_count = len(raw_list)
        invalid_tokens = ("", "?", "NA", "NaN", "null", "None")

        missing_count = 0
        numeric_count = 0
        non_numeric_tokens = []

        for item in raw_list:
            if item is None:
                missing_count += 1
                continue
            val_str = str(item).strip()
            if val_str in invalid_tokens:
                missing_count += 1
                continue
            try:
                num = float(val_str.replace(",", "."))
                if math.isnan(num) or math.isinf(num):
                    missing_count += 1
                else:
                    numeric_count += 1
            except ValueError:
                non_numeric_tokens.append(val_str)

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

        return json.dumps({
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
        return json.dumps({
            "status": "error",
            "message": f"Kesalahan profil kolom: {str(e)}"
        })


def calculate_descriptive(raw_data_json):
    """
    Menerima JSON string berupa list data mentah.
    Mengembalikan JSON string berisi statistika deskriptif (contoh & populasi),
    Z-scores, informasi outlier IQR, serta daftar data bersih untuk histogram.
    """
    try:
        raw_list = json.loads(raw_data_json) if isinstance(raw_data_json, str) else raw_data_json
        data = clean_numeric_list(raw_list)
        n = len(data)

        if n == 0:
            return json.dumps({
                "status": "error",
                "message": "Tidak ada data numerik yang valid untuk dihitung."
            })

        sorted_data = sorted(data)
        mean_val = statistics.mean(data)
        median_val = statistics.median(data)

        modes = statistics.multimode(data)
        mode_val = modes[0] if len(modes) == 1 else modes[:3]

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
        outliers = [round(x, 4) for x in data if x < lower_fence or x > upper_fence]

        # Contoh (sample: pembagi n - 1) & Populasi (pembagi N)
        if n > 1:
            variance_val = statistics.variance(data)
            stdev_val = statistics.stdev(data)
        else:
            variance_val = 0.0
            stdev_val = 0.0

        pop_variance_val = statistics.pvariance(data)
        pop_stdev_val = statistics.pstdev(data)

        z_scores = [
            round((x - mean_val) / stdev_val, 4) if stdev_val > 0 else 0.0
            for x in data
        ]

        result = {
            "status": "success",
            "count": n,
            "mean": round(mean_val, 4),
            "median": round(median_val, 4),
            "mode": mode_val,
            "min": round(min_val, 4),
            "max": round(max_val, 4),
            "range": round(range_val, 4),
            "q1": round(q1, 4),
            "q3": round(q3, 4),
            "iqr": round(iqr_val, 4),
            "outlier_count": len(outliers),
            "outliers_preview": outliers[:10],
            "variance": round(variance_val, 4),
            "stdev": round(stdev_val, 4),
            "pop_variance": round(pop_variance_val, 4),
            "pop_stdev": round(pop_stdev_val, 4),
            "z_scores": z_scores,
            "cleaned_data": [round(x, 4) for x in data],
        }
        return json.dumps(result)

    except Exception as e:
        return json.dumps({
            "status": "error",
            "message": f"Kesalahan pemrosesan deskriptif: {str(e)}"
        })


def transform_data(raw_data_json, method="centering"):
    """
    Melakukan transformasi data numerik:
    - centering: x - mean
    - standardization: (x - mean) / stdev_sample
    - minmax: (x - min) / (max - min) ke rentang [0, 1]
    """
    try:
        raw_list = json.loads(raw_data_json) if isinstance(raw_data_json, str) else raw_data_json
        data = clean_numeric_list(raw_list)
        n = len(data)

        if n == 0:
            return json.dumps({
                "status": "error",
                "message": "Tidak ada data numerik valid untuk ditransformasikan."
            })

        mode = (method or "centering").strip().lower()
        mean_val = statistics.mean(data)

        if mode == "centering":
            transformed = [round(x - mean_val, 4) for x in data]
            label = "Centering (x - rata-rata)"

        elif mode == "standardization":
            stdev_val = statistics.stdev(data) if n > 1 else 0.0
            if stdev_val == 0:
                return json.dumps({
                    "status": "error",
                    "message": "Standar deviasi 0; standarisasi Z-score tidak dapat dihitung."
                })
            transformed = [round((x - mean_val) / stdev_val, 4) for x in data]
            label = "Standarisasi Z-Score ((x - rata-rata) / s)"

        elif mode == "minmax":
            min_val = min(data)
            max_val = max(data)
            span = max_val - min_val
            if span == 0:
                return json.dumps({
                    "status": "error",
                    "message": "Nilai maksimum sama dengan minimum; min-max scaling tidak dapat dihitung."
                })
            transformed = [round((x - min_val) / span, 4) for x in data]
            label = "Min-Max Scaling [0, 1]"

        else:
            return json.dumps({
                "status": "error",
                "message": f"Metode transformasi tidak dikenal: {method}"
            })

        return json.dumps({
            "status": "success",
            "method": mode,
            "method_label": label,
            "count": n,
            "transformed_data": transformed,
        })

    except Exception as e:
        return json.dumps({
            "status": "error",
            "message": f"Kesalahan transformasi data: {str(e)}"
        })