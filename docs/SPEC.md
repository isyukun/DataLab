# Spesifikasi Proyek: DataLab (Eks-Basic Statistic Lab)

## 1. Ringkasan & Visi
**DataLab** adalah pengembangan bertahap dari aplikasi web statistik **Basic Statistic Lab** berbasis **HTML5, CSS3, JavaScript (ES Modules), dan Python (via Pyodide)**.
* **Prinsip Utama:** Mempertahankan seluruh fitur yang sudah berjalan pada *Basic Statistic Lab* sambil merapikan arsitektur, memperkuat pembersihan & profil data, serta menambah alat eksplorasi secara terukur.
* **Strategi Rilis:** Dikembangkan per tahap (*Tahap 1: Fondasi & Input/EDA Awal*, diikuti tahap lanjutan) dengan evaluasi progres nyata sebelum menambah kompleksitas besar.
* **Kompatibilitas Repositori:** Repositori awal di GitHub bernama *Basic Statistic Lab* dan dapat diarahkan menjadi **DataLab** setelah fondasi fitur utama siap.

---

## 2. Fitur Yang Dipertahankan (Baseline Basic Statistic Lab)
Seluruh kemampuan awal tetap dijaga agar alur kerja lama tidak terganggu:
1. **Input Data:** Unggah berkas `.csv` (koma atau titik koma) serta input manual deret angka/token (termasuk pembersihan otomatis nilai kosong atau `'?'` saat komputasi).
2. **Navigasi Rute Hash:** Perpindahan tampilan berbasis hash (`#data`, `#descriptive`, `#correlation`).
3. **Statistika Deskriptif & Transformasi:**
   * Perhitungan `n`, mean, median, modus, min, max, range, Q1, Q3, IQR, ragam & simpangan baku contoh (`n - 1`) maupun populasi (`N`), serta Z-score.
   * Visualisasi **Histogram Frekuensi** pada `<canvas>`.
   * Transformasi **Centering**, **Standarisasi Z-Score**, dan **Min-Max Scaling [0, 1]**, lengkap dengan fitur salin hasil ke *clipboard*.
4. **Korelasi, Regresi & Probabilitas Bayesian:**
   * Analisis korelasi Pearson (`r`), `R²`, regresi linear sederhana, serta **Scatter Plot** dengan garis tren.
   * Kalkulator **Teorema Bayes** `P(A|B)` dan pembaruan **Beta-Binomial**.

---

## 3. Target Arsitektur Ringan (5 Subfolder & 13 File)
Struktur dirancang modular namun tetap ringkas agar ukuran aset sumber kecil dan tidak membebani *cache* browser:

* **Root (1 file)**
  * `index.html` — Kerangka antarmuka & navigasi **DataLab**
* **`css/` (2 file)**
  * `css/base.css` — Variabel warna, tipografi, dan *layout* dasar
  * `css/components.css` — Komponen kartu, form, tabel, dan *canvas*
* **`js/` (4 file)**
  * `js/router.js` — Pengelola rute hash
  * `js/pyodide-bridge.js` — Jembatan eksekusi skrip Python di Pyodide
  * `js/data-io.js` — *Parser* CSV/input manual, pemuat dataset sampel, dan ringkasan kolom
  * `js/app.js` — Koordinasi *state*, *event listener*, tabel, dan *canvas* plot
* **`python/` (3 file)**
  * `python/descriptive.py` — Statistik deskriptif, *outlier* IQR, profil kolom, dan transformasi data
  * `python/inferential.py` — Korelasi Pearson, regresi linear, Bayes, dan Beta-Binomial
  * `python/preprocessing.py` — Pembersihan token kosong/`?` dan ringkasan kualitas kolom dataset
* **`data/` (2 file)**
  * `data/sample_stats.csv` — Dataset sampel numerik ringan untuk uji cepat
  * `data/sample_auto_mini.csv` — Cuplikan sampel data ala *Automobile* untuk uji `'?'` & kolom campuran
* **`docs/` (1 file)**
  * `docs/SPEC.md` — Dokumen spesifikasi dan panduan pengembangan bertahap

---

## 4. Rencana Pengembangan Bertahap

### Tahap 1 — Fondasi DataLab & Optimalisasi Input/EDA Awal (Fokus Saat Ini)
* Menyiapkan lapisan Python (`descriptive.py` diperkaya & `preprocessing.py` baru) serta dokumen `docs/SPEC.md`.
* Menambahkan dataset sampel kecil di `data/` agar pengujian fitur bisa dilakukan instan.
* Memisahkan logika pemrosesan data ke `js/data-io.js` dan merapikan `js/app.js` / `index.html` / CSS untuk identitas **DataLab** serta ringkasan kualitas kolom/baris.
* Menghindari *handler* blokir interaksi yang menghambat eksplorasi data normal.

### Tahap 2 — Penguatan Deskriptif, Outlier & Transformasi
* Menampilkan informasi *outlier* IQR pada tabel/ringkasan deskriptif.
* Menambah opsi unduh/ekspor hasil transformasi selain salin ke *clipboard*.

### Tahap 3 — Matriks Korelasi & Eksplorasi Lanjutan
* Menambahkan ringkasan matriks korelasi antar-kolom numerik dan penyempurnaan visualisasi *canvas*.
* Meninjau kesiapan perubahan nama repositori GitHub menjadi **DataLab**.

---

## 5. Panduan Performa & Cache
* Pertahankan modul Python tetap fokus ke pustaka standar (`json`, `math`, `statistics`) agar *startup* Pyodide cepat dan tidak memicu unduhan paket berat yang tidak perlu.
* Jaga ukuran file CSV sampel di folder `data/` tetap kecil (beberapa kilobita saja) dan gunakan panduan kapasitas dataset (1.000 minimal, 5.000 optimal, 10.000 batas maksimal) sebagai acuan kenyamanan di browser.