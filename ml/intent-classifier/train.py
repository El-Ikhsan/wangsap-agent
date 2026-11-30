"""
Latih klasifier intent ringan (TF-IDF + Logistic Regression) lalu ekspor ke ONNX.

    python train.py --data data/labeled.csv --out artifacts/intent.onnx

CSV wajib berkolom: text,intent   (intent: confirm|decline|reschedule|question|other)
Output: intent.onnx + intent.json (urutan label & versi) → dibaca @recap/ai OnnxIntentClassifier.
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import re
import sys
from pathlib import Path

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline

INTENTS = {"confirm", "decline", "reschedule", "question", "other"}


def normalize(text: str) -> str:
    """HARUS identik dengan normalizeText() di packages/core/src/classification/rule-classifier.ts"""
    t = text.lower()
    t = re.sub(r"(.)\1{2,}", r"\1", t)
    t = re.sub(r"[^\w?\s]", " ", t).replace("_", " ")
    return re.sub(r"\s+", " ", t).strip()


def load(path: Path) -> tuple[list[str], list[str]]:
    texts, labels = [], []
    with path.open(newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            intent = (row.get("intent") or "").strip()
            if intent not in INTENTS or not row.get("text"):
                continue
            texts.append(normalize(row["text"]))
            labels.append(intent)
    return texts, labels


def build() -> Pipeline:
    return Pipeline(
        [
            ("tfidf", TfidfVectorizer(analyzer="word", ngram_range=(1, 2), min_df=1, sublinear_tf=True)),
            ("clf", LogisticRegression(max_iter=2000, class_weight="balanced")),
        ]
    )


def export_onnx(model: Pipeline, out: Path, sample: list[str]) -> None:
    import numpy as np
    import onnxruntime as ort
    from skl2onnx import convert_sklearn
    from skl2onnx.common.data_types import StringTensorType

    onx = convert_sklearn(
        model,
        initial_types=[("text", StringTensorType([None, 1]))],
        options={id(model.named_steps["clf"]): {"zipmap": False}},
    )
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(onx.SerializeToString())

    # Uji paritas: hasil ONNX harus sama dengan sklearn.
    sess = ort.InferenceSession(str(out))
    x = np.array(sample, dtype=object).reshape(-1, 1)
    onnx_proba = sess.run(["probabilities"], {"text": x})[0]
    sk_proba = model.predict_proba(sample)
    if not np.allclose(onnx_proba, sk_proba, atol=1e-4):
        sys.exit("ONNX tidak sama dengan sklearn — jangan dipakai.")


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--data", type=Path, required=True)
    p.add_argument("--out", type=Path, default=Path("artifacts/intent.onnx"))
    p.add_argument("--min-samples", type=int, default=200)
    p.add_argument("--no-export", action="store_true", help="latih & evaluasi saja")
    a = p.parse_args()

    texts, labels = load(a.data)
    if len(texts) < a.min_samples:
        sys.exit(f"Data baru {len(texts)} baris; kumpulkan minimal {a.min_samples} dulu.")

    x_tr, x_te, y_tr, y_te = train_test_split(texts, labels, test_size=0.2, random_state=42, stratify=labels)
    model = build().fit(x_tr, y_tr)
    print(classification_report(y_te, model.predict(x_te), digits=3, zero_division=0))

    model = build().fit(texts, labels)  # latih ulang dengan seluruh data
    version = f"onnx-intent-{dt.date.today():%Y%m%d}-n{len(texts)}"
    if a.no_export:
        print(f"(tanpa ekspor) versi: {version}")
        return
    export_onnx(model, a.out, x_te[:50])
    a.out.with_suffix(".json").write_text(
        json.dumps({"labels": list(model.classes_), "version": version}, indent=2), encoding="utf-8"
    )
    print(f"Tersimpan: {a.out} ({version})")


if __name__ == "__main__":
    main()
