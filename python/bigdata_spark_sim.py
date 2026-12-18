from __future__ import annotations

import json
from typing import Any
import pandas as pd

KOTA_LIST = ["Jakarta", "Bandung", "Surabaya", "Medan", "Makassar"]
KATEGORI_LIST = ["Elektronik", "Fashion", "Makanan", "Buku"]
MAX_BROWSER_ROWS = 1_000_000


def _coerce_int(value: Any, name: str, default: int) -> int:
    if value is None:
        return default
    if isinstance(value, bool):
        raise ValueError(f"{name} tidak boleh berupa boolean.")
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        if value.is_integer():
            return int(value)
        raise ValueError(f"{name} harus berupa bilangan bulat.")
    raise ValueError(f"{name} harus berupa bilangan bulat.")


def _normalize_records(records: list[dict[str, Any]]) -> list[dict[str, Any]]:
    normalized: list[dict[str, Any]] = []
    for rec in records:
        row: dict[str, Any] = {}
        for k, v in rec.items():
            key_str = str(k)
            if hasattr(v, "item"):
                v = v.item()
            if isinstance(v, float) and v.is_integer():
                row[key_str] = int(v)
            else:
                row[key_str] = v
        normalized.append(row)
    return normalized


def generate_transaksi_df(n_rows: int = 10_000) -> pd.DataFrame:
    """Membuat DataFrame transaksi sintetis menggunakan Python standar dan pandas."""
    rows_count = _coerce_int(n_rows, "n_rows", 10_000)
    if rows_count < 1:
        raise ValueError("n_rows harus berupa bilangan bulat positif (>= 1).")
    if rows_count > MAX_BROWSER_ROWS:
        raise ValueError(f"n_rows melebihi batas aman browser ({MAX_BROWSER_ROWS:,}).")

    num_kota = len(KOTA_LIST)
    num_kategori = len(KATEGORI_LIST)

    ids = list(range(rows_count))
    kota = [KOTA_LIST[i % num_kota] for i in ids]
    kategori = [KATEGORI_LIST[i % num_kategori] for i in ids]
    qty = [(i % 7) + 1 for i in ids]
    harga = [((i % 50) + 1) * 10_000 for i in ids]
    total = [q * h for q, h in zip(qty, harga)]

    return pd.DataFrame(
        {
            "id": ids,
            "kota": kota,
            "kategori": kategori,
            "qty": qty,
            "harga": harga,
            "total": total,
        }
    )


def ringkas_transaksi(
    df: pd.DataFrame,
    ambang_besar: int = 2_000_000,
    sample_limit: int = 5,
) -> dict[str, Any]:
    """Menjalankan filter, agregasi per kota & kategori, serta pivot jumlah unit."""
    if not isinstance(df, pd.DataFrame):
        raise TypeError("df harus berupa pandas DataFrame.")

    threshold = _coerce_int(ambang_besar, "ambang_besar", 2_000_000)
    limit = max(0, _coerce_int(sample_limit, "sample_limit", 5))

    work = df.copy()
    if work.empty:
        return {
            "total_baris": 0,
            "jumlah_transaksi_besar": 0,
            "preview": [],
            "per_kota": [],
            "per_kategori": [],
            "pivot_qty": [],
            "partisi_kota": [],
        }

    if "total" not in work.columns:
        work["total"] = work["qty"] * work["harga"]

    transaksi_besar = work[work["total"] >= threshold]

    per_kota = (
        work.groupby("kota", as_index=False)
        .agg(
            jumlah=("id", "count"),
            omzet=("total", "sum"),
            rata2=("total", lambda s: int(round(float(s.mean()), 0))),
        )
        .sort_values("omzet", ascending=False)
        .reset_index(drop=True)
    )

    per_kategori = (
        work.groupby("kategori", as_index=False)
        .agg(
            omzet=("total", "sum"),
            unit=("qty", "sum"),
        )
        .sort_values("omzet", ascending=False)
        .reset_index(drop=True)
    )

    pivot_qty = (
        work.pivot_table(
            index="kota",
            columns="kategori",
            values="qty",
            aggfunc="sum",
            fill_value=0,
        )
        .reset_index()
    )
    pivot_qty.columns = [str(col) for col in pivot_qty.columns]

    partisi_kota = [
        {
            "folder": f"kota={row['kota']}",
            "baris": int(row["jumlah"]),
            "omzet": int(row["omzet"]),
        }
        for row in per_kota.to_dict(orient="records")
    ]

    return {
        "total_baris": int(len(work)),
        "jumlah_transaksi_besar": int(len(transaksi_besar)),
        "preview": _normalize_records(work.head(limit).to_dict(orient="records")),
        "per_kota": _normalize_records(per_kota.to_dict(orient="records")),
        "per_kategori": _normalize_records(per_kategori.to_dict(orient="records")),
        "pivot_qty": _normalize_records(pivot_qty.to_dict(orient="records")),
        "partisi_kota": partisi_kota,
    }


def jalankan_praktikum_bigdata(
    n_rows: int = 10_000,
    ambang_besar: int = 2_000_000,
) -> str:
    """Entry point satu panggilan untuk jembatan Pyodide / JS (mengembalikan JSON string)."""
    try:
        rows_count = _coerce_int(n_rows, "n_rows", 10_000)
        threshold = _coerce_int(ambang_besar, "ambang_besar", 2_000_000)
        df = generate_transaksi_df(n_rows=rows_count)
        summary = ringkas_transaksi(df=df, ambang_besar=threshold)
        payload = {"status": "success", **summary}
        return json.dumps(payload, allow_nan=False)
    except Exception as exc:
        return json.dumps(
            {
                "status": "error",
                "message": f"Kesalahan simulasi Big Data: {str(exc)}",
            },
            allow_nan=False,
        )