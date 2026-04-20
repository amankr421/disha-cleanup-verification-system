import argparse
import hashlib
from pathlib import Path

import pandas as pd


def stable_split_key(before_path: str, after_path: str) -> int:
    raw = f"{before_path}|{after_path}".encode("utf-8")
    return int(hashlib.sha256(raw).hexdigest(), 16) % 100


def assign_split(bucket: int) -> str:
    if bucket < 70:
        return "train"
    if bucket < 85:
        return "val"
    return "test"


def _resolve_image_path(raw_path: str, base_dir: Path) -> str:
    p = Path(raw_path)
    if p.is_absolute():
        return str(p)
    return str((base_dir / p).resolve())


def main(input_csv: str, output_csv: str, base_dir: str, strict_paths: bool) -> None:
    src = pd.read_csv(input_csv)
    required = {"before_path", "after_path", "same_location", "cleanup_success"}
    missing = required - set(src.columns)
    if missing:
        raise ValueError(f"Missing required columns: {sorted(missing)}")

    base = Path(base_dir).resolve()
    df = src.copy()
    df["before_path"] = df["before_path"].astype(str).map(lambda p: _resolve_image_path(p, base))
    df["after_path"] = df["after_path"].astype(str).map(lambda p: _resolve_image_path(p, base))
    df["same_location"] = df["same_location"].astype(int)
    df["cleanup_success"] = df["cleanup_success"].astype(int)

    for col in ["same_location", "cleanup_success"]:
        bad = (~df[col].isin([0, 1])).sum()
        if bad:
            raise ValueError(f"Column {col} must be binary (0/1). Invalid rows: {bad}")

    if "group_id" in df.columns:
        df["group_id"] = df["group_id"].astype(str)
        buckets = df["group_id"].map(lambda g: int(hashlib.sha256(g.encode("utf-8")).hexdigest(), 16) % 100)
        df["split_bucket"] = buckets
    else:
        df["split_bucket"] = [stable_split_key(b, a) for b, a in zip(df["before_path"], df["after_path"])]

    df["split"] = df["split_bucket"].apply(assign_split)

    missing_before = (~df["before_path"].map(lambda p: Path(p).exists())).sum()
    missing_after = (~df["after_path"].map(lambda p: Path(p).exists())).sum()
    if strict_paths and (missing_before or missing_after):
        raise FileNotFoundError(
            f"Missing files found. before missing={missing_before}, after missing={missing_after}. "
            "Use --no-strict-paths only for dry runs."
        )

    out_path = Path(output_csv)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(out_path, index=False)

    print("Dataset index generated")
    print(df["split"].value_counts().to_dict())
    print({
        "total": int(len(df)),
        "missing_before": int(missing_before),
        "missing_after": int(missing_after),
        "with_group_split": bool("group_id" in df.columns),
    })


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True, help="Input annotations CSV")
    parser.add_argument("--output", required=True, help="Output processed index CSV")
    parser.add_argument("--base-dir", default=".", help="Base directory used to resolve relative image paths")
    parser.add_argument("--no-strict-paths", action="store_true", help="Allow missing image files (for dry-run only)")
    args = parser.parse_args()
    main(args.input, args.output, args.base_dir, not args.no_strict_paths)
