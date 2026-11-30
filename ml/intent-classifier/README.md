# Klasifier intent ringan (ML)

Model kecil (TF-IDF + Logistic Regression, beberapa MB) untuk memahami balasan kandidat
yang tidak tertangkap aturan. Dilatih di laptop/CI dengan Python, dijalankan di worker Node
lewat ONNX — server production tidak perlu Python.

## Kapan mulai dipakai

Setelah ada **minimal 200–300 balasan berlabel**. Label datang sendiri dari keputusan
recruiter di antrean `needs_review` (perintah `rsvp:set`) dan hasil klasifier yang yakin.

## 1. Ekspor data latih dari database

```sql
-- Simpan hasilnya sebagai data/labeled.csv (kolom: text,intent)
copy (
  select m.body as text,
         case e.new_value
           when 'confirmed' then 'confirm'
           when 'declined' then 'decline'
           when 'reschedule_requested' then 'reschedule'
         end as intent
    from invitation_events e
    join messages m on m.id = e.source_message_id
   where e.field = 'rsvp_status'
     and (e.actor_kind = 'recruiter' or e.confidence >= 0.95)
     and m.body is not null
) to stdout with csv header;
```

Tambahkan contoh `question` dan `other` secara manual bila jumlahnya masih sedikit.
File di `data/` **tidak di-commit** (berisi data kandidat).

## 2. Latih & ekspor

```bash
cd ml/intent-classifier
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python train.py --data data/labeled.csv --out artifacts/intent.onnx
```

Skrip mencetak laporan akurasi per intent dan menolak ekspor bila hasil ONNX berbeda dari sklearn.

## 3. Aktifkan

1. Salin `intent.onnx` + `intent.json` ke server, set `CLASSIFIER_ONNX_PATH`.
2. Restart worker (model dimuat saat start).
3. `bun run admin settings:set --key ml.enabled --value true --by admin@example.com`

Fungsi `normalize()` di `train.py` **harus identik** dengan `normalizeText()` di core.
