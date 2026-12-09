"""Usage: python -m sharik [--root ..] [--site-url URL]   (run from the pipeline/ folder)"""

import argparse
import json
import logging
from pathlib import Path

from .pipeline import Pipeline
from .publish import publish


def main() -> int:
    ap = argparse.ArgumentParser(prog="sharik")
    ap.add_argument("--root", default=str(Path(__file__).resolve().parents[2]))
    ap.add_argument("--site-url", default="https://abdullahbdour.github.io/sharik/")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    root = Path(args.root)
    p = Pipeline(root)
    stats = p.run()
    site_url = p.cfg.get("site_url") or args.site_url  # sources.yaml wins, so moving domains needs no workflow edit
    meta = publish(p, root / "web" / "public" / "data", site_url)
    print(json.dumps({"stats": p.state["last_run"]["stats"], "counts": meta["counts"], "failed": stats.sources_failed}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
