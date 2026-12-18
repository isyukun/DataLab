import json
import math
import re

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
    if isinstance(arg, list):
        return arg
    try:
        return list(arg)
    except TypeError:
        return arg


def _round_num(val, digits=4):
    num = float(val)
    if not math.isfinite(num):
        raise ValueError("Nilai numerik tidak valid atau tidak berhingga.")
    rounded = round(num, digits)
    return 0.0 if rounded == 0.0 else rounded


def _to_json(payload):
    return json.dumps(payload, allow_nan=False)


def clean_paired_data(raw_x, raw_y):
    """
    Membersihkan dua list secara berpasangan (pairwise deletion).
    Jika salah satu nilai pada indeks yang sama kosong/tidak valid, pasangan baris dilewati.
    """
    clean_x, clean_y = [], []

    for x_item, y_item in zip(raw_x, raw_y):
        x_num = _parse_number(x_item)
        y_num = _parse_number(y_item)
        if x_num is not None and y_num is not None:
            clean_x.append(x_num)
            clean_y.append(y_num)

    return clean_x, clean_y


def interpret_correlation(r):
    """Memberikan interpretasi kekuatan dan arah korelasi Pearson."""
    abs_r = abs(r)
    if abs_r == 0:
        strength = "Tidak ada korelasi linear"
    elif abs_r < 0.20:
        strength = "Sangat lemah"
    elif abs_r < 0.40:
        strength = "Lemah"
    elif abs_r < 0.60:
        strength = "Sedang (Moderat)"
    elif abs_r < 0.80:
        strength = "Kuat"
    else:
        strength = "Sangat kuat"

    if r > 0:
        direction = "Positif (searah)"
    elif r < 0:
        direction = "Negatif (berlawanan arah)"
    else:
        direction = "Netral"

    return strength, direction


def calculate_correlation_regression(raw_x_json, raw_y_json):
    """
    Menghitung Korelasi Pearson (r), R-Squared, Regresi Linear Sederhana (y = a + bx),
    dan titik garis tren untuk kebutuhan Scatter Plot.
    """
    try:
        raw_x = _parse_json_arg(raw_x_json, [])
        raw_y = _parse_json_arg(raw_y_json, [])

        if not isinstance(raw_x, list) or not isinstance(raw_y, list):
            raise ValueError("Input raw_x dan raw_y harus berupa list atau JSON array.")

        x, y = clean_paired_data(raw_x, raw_y)
        n = len(x)

        if n < 2:
            return _to_json({
                "status": "error",
                "message": "Minimal dibutuhkan 2 pasangan data valid untuk menghitung korelasi.",
            })

        mean_x = sum(x) / n
        mean_y = sum(y) / n

        cov_xy = sum((xi - mean_x) * (yi - mean_y) for xi, yi in zip(x, y)) / (n - 1)
        var_x = sum((xi - mean_x) ** 2 for xi in x) / (n - 1)
        var_y = sum((yi - mean_y) ** 2 for yi in y) / (n - 1)

        if var_x <= 0.0 or var_y <= 0.0:
            return _to_json({
                "status": "error",
                "message": "Varians salah satu variabel bernilai 0 (data konstan), korelasi tidak terdefinisi.",
            })

        std_x = math.sqrt(var_x)
        std_y = math.sqrt(var_y)
        denom = std_x * std_y
        if denom == 0.0:
            return _to_json({
                "status": "error",
                "message": "Simpangan baku salah satu variabel bernilai 0, korelasi tidak terdefinisi.",
            })

        r = max(-1.0, min(1.0, cov_xy / denom))
        r_squared = r ** 2

        slope = cov_xy / var_x
        intercept = mean_y - (slope * mean_x)

        min_x, max_x = min(x), max(x)
        trendline = [
            {"x": _round_num(min_x), "y": _round_num(intercept + slope * min_x)},
            {"x": _round_num(max_x), "y": _round_num(intercept + slope * max_x)},
        ]

        strength, direction = interpret_correlation(r)
        sign = "+" if intercept >= 0 else "-"
        equation = f"Y = {_round_num(slope)}X {sign} {_round_num(abs(intercept))}"
        scatter_points = [{"x": _round_num(xi), "y": _round_num(yi)} for xi, yi in zip(x, y)]

        return _to_json({
            "status": "success",
            "n_pairs": n,
            "pearson_r": _round_num(r),
            "r_squared": _round_num(r_squared),
            "strength": strength,
            "direction": direction,
            "slope": _round_num(slope),
            "intercept": _round_num(intercept),
            "equation": equation,
            "scatter_points": scatter_points,
            "trendline": trendline,
        })

    except Exception as e:
        return _to_json({
            "status": "error",
            "message": f"Kesalahan pemrosesan korelasi: {str(e)}",
        })


def calculate_bayes_posterior(prior, likelihood, evidence):
    """
    Menghitung peluang posterior P(A|B) = (P(B|A) * P(A)) / P(B).
    """
    try:
        p_a = _parse_number(prior)
        p_b_given_a = _parse_number(likelihood)
        p_b = _parse_number(evidence)

        if p_a is None or p_b_given_a is None or p_b is None:
            return _to_json({
                "status": "error",
                "message": "Nilai Prior, Likelihood, dan Evidence harus berupa angka valid.",
            })

        if not (0.0 <= p_a <= 1.0 and 0.0 <= p_b_given_a <= 1.0):
            return _to_json({
                "status": "error",
                "message": "Prior P(A) dan Likelihood P(B|A) harus berada pada rentang [0, 1].",
            })

        if p_b <= 0.0 or p_b > 1.0:
            return _to_json({
                "status": "error",
                "message": "Evidence P(B) harus lebih besar dari 0 dan maksimal 1.",
            })

        posterior = (p_b_given_a * p_a) / p_b
        if posterior > 1.0 + 1e-9:
            return _to_json({
                "status": "error",
                "message": "Posterior melebihi 1.0; periksa kembali nilai Prior, Likelihood, dan Evidence.",
            })

        posterior_clamped = max(0.0, min(1.0, posterior))
        return _to_json({
            "status": "success",
            "posterior": _round_num(posterior_clamped),
            "posterior_pct": _round_num(posterior_clamped * 100, 2),
        })

    except Exception as e:
        return _to_json({
            "status": "error",
            "message": f"Kesalahan perhitungan Bayes: {str(e)}",
        })


def update_beta_binomial(alpha, beta, successes, trials):
    """
    Memperbarui distribusi prior Beta(alpha, beta) setelah observasi Binomial(trials, successes):
    alpha_post = alpha + k
    beta_post  = beta + (n - k)
    posterior_mean = alpha_post / (alpha_post + beta_post)
    """
    try:
        a = _parse_number(alpha)
        b = _parse_number(beta)
        k_num = _parse_number(successes)
        n_num = _parse_number(trials)

        if a is None or b is None or k_num is None or n_num is None:
            return _to_json({
                "status": "error",
                "message": "Seluruh parameter Alpha, Beta, Successes, dan Trials harus berupa angka valid.",
            })

        if not (k_num.is_integer() and n_num.is_integer()):
            return _to_json({
                "status": "error",
                "message": "Jumlah percobaan (n) dan jumlah sukses (k) harus berupa bilangan bulat.",
            })

        k = int(k_num)
        n = int(n_num)

        if a <= 0 or b <= 0:
            return _to_json({
                "status": "error",
                "message": "Parameter prior Alpha (α) dan Beta (β) harus lebih besar dari 0.",
            })

        if n < 1 or k < 0 or k > n:
            return _to_json({
                "status": "error",
                "message": "Jumlah percobaan (n) minimal 1 dan jumlah sukses (k) harus berada antara 0 dan n.",
            })

        post_a = a + k
        post_b = b + (n - k)
        post_mean = post_a / (post_a + post_b)

        return _to_json({
            "status": "success",
            "posterior_alpha": _round_num(post_a),
            "posterior_beta": _round_num(post_b),
            "posterior_mean": _round_num(post_mean),
        })

    except Exception as e:
        return _to_json({
            "status": "error",
            "message": f"Kesalahan pembaruan Beta-Binomial: {str(e)}",
        })