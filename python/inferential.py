import json
import math


def clean_paired_data(raw_x, raw_y):
    """
    Membersihkan dua list secara berpasangan (pairwise deletion).
    Jika salah satu nilai pada indeks yang sama kosong/'?', pasangan baris tersebut dilewati.
    """
    clean_x, clean_y = [], []
    invalid_tokens = ("", "?", "NA", "NaN", "null", "None")

    for x_item, y_item in zip(raw_x, raw_y):
        if x_item is None or y_item is None:
            continue
        x_str = str(x_item).strip()
        y_str = str(y_item).strip()

        if x_str in invalid_tokens or y_str in invalid_tokens:
            continue

        try:
            x_num = float(x_str.replace(",", "."))
            y_num = float(y_str.replace(",", "."))
            if not (math.isnan(x_num) or math.isnan(y_num) or math.isinf(x_num) or math.isinf(y_num)):
                clean_x.append(x_num)
                clean_y.append(y_num)
        except ValueError:
            continue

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
        raw_x = json.loads(raw_x_json) if isinstance(raw_x_json, str) else raw_x_json
        raw_y = json.loads(raw_y_json) if isinstance(raw_y_json, str) else raw_y_json

        x, y = clean_paired_data(raw_x, raw_y)
        n = len(x)

        if n < 2:
            return json.dumps({
                "status": "error",
                "message": "Minimal dibutuhkan 2 pasangan data valid untuk menghitung korelasi."
            })

        mean_x = sum(x) / n
        mean_y = sum(y) / n

        num = sum((xi - mean_x) * (yi - mean_y) for xi, yi in zip(x, y))
        den_x = sum((xi - mean_x) ** 2 for xi in x)
        den_y = sum((yi - mean_y) ** 2 for yi in y)

        if den_x == 0 or den_y == 0:
            return json.dumps({
                "status": "error",
                "message": "Varians salah satu variabel bernilai 0 (data konstan), korelasi tidak terdefinisi."
            })

        r = num / math.sqrt(den_x * den_y)
        r_squared = r ** 2

        slope = num / den_x
        intercept = mean_y - (slope * mean_x)

        min_x, max_x = min(x), max(x)
        trendline = [
            {"x": round(min_x, 4), "y": round(intercept + slope * min_x, 4)},
            {"x": round(max_x, 4), "y": round(intercept + slope * max_x, 4)}
        ]

        strength, direction = interpret_correlation(r)
        sign = "+" if intercept >= 0 else "-"
        equation = f"Y = {round(slope, 4)}X {sign} {round(abs(intercept), 4)}"
        scatter_points = [{"x": xi, "y": yi} for xi, yi in zip(x, y)]

        result = {
            "status": "success",
            "n_pairs": n,
            "pearson_r": round(r, 4),
            "r_squared": round(r_squared, 4),
            "strength": strength,
            "direction": direction,
            "slope": round(slope, 4),
            "intercept": round(intercept, 4),
            "equation": equation,
            "scatter_points": scatter_points,
            "trendline": trendline,
        }
        return json.dumps(result)

    except Exception as e:
        return json.dumps({
            "status": "error",
            "message": f"Kesalahan pemrosesan korelasi: {str(e)}"
        })


def calculate_bayes_posterior(prior, likelihood, evidence):
    """
    Menghitung peluang posterior P(A|B) = (P(B|A) * P(A)) / P(B).
    """
    try:
        p_a = float(prior)
        p_b_given_a = float(likelihood)
        p_b = float(evidence)

        if not (0.0 <= p_a <= 1.0 and 0.0 <= p_b_given_a <= 1.0):
            return json.dumps({
                "status": "error",
                "message": "Prior P(A) dan Likelihood P(B|A) harus berada pada rentang [0, 1]."
            })

        if p_b <= 0.0 or p_b > 1.0:
            return json.dumps({
                "status": "error",
                "message": "Evidence P(B) harus lebih besar dari 0 dan maksimal 1."
            })

        posterior = (p_b_given_a * p_a) / p_b
        if posterior > 1.0:
            return json.dumps({
                "status": "error",
                "message": "Posterior melebihi 1.0; periksa kembali nilai Prior, Likelihood, dan Evidence."
            })

        return json.dumps({
            "status": "success",
            "posterior": round(posterior, 4),
            "posterior_pct": round(posterior * 100, 2),
        })

    except Exception as e:
        return json.dumps({
            "status": "error",
            "message": f"Kesalahan perhitungan Bayes: {str(e)}"
        })


def update_beta_binomial(alpha, beta, successes, trials):
    """
    Memperbarui distribusi prior Beta(alpha, beta) setelah observasi Binomial(trials, successes):
    alpha_post = alpha + k
    beta_post  = beta + (n - k)
    posterior_mean = alpha_post / (alpha_post + beta_post)
    """
    try:
        a = float(alpha)
        b = float(beta)
        k = int(float(successes))
        n = int(float(trials))

        if a <= 0 or b <= 0:
            return json.dumps({
                "status": "error",
                "message": "Parameter prior Alpha (α) dan Beta (β) harus lebih besar dari 0."
            })

        if n < 1 or k < 0 or k > n:
            return json.dumps({
                "status": "error",
                "message": "Jumlah percobaan (n) minimal 1 dan jumlah sukses (k) harus berada antara 0 dan n."
            })

        post_a = a + k
        post_b = b + (n - k)
        post_mean = post_a / (post_a + post_b)

        return json.dumps({
            "status": "success",
            "posterior_alpha": round(post_a, 4),
            "posterior_beta": round(post_b, 4),
            "posterior_mean": round(post_mean, 4),
        })

    except Exception as e:
        return json.dumps({
            "status": "error",
            "message": f"Kesalahan pembaruan Beta-Binomial: {str(e)}"
        })