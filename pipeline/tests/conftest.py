import json
import shutil
from datetime import datetime
from pathlib import Path

import pytest

from sharik.normalize import AMMAN

PIPELINE_DIR = Path(__file__).resolve().parents[1]
NOW = datetime(2026, 12, 9, 12, 0, tzinfo=AMMAN)


class FakeResponse:
    def __init__(self, status, text):
        self.status_code, self.text = status, text


class FakeFetcher:
    """Serves pages from a dict: url -> (status, body). Unknown URLs are 404."""

    def __init__(self, pages):
        self.pages = pages
        self.calls = []

    def get(self, url):
        self.calls.append(url)
        if url not in self.pages:
            return FakeResponse(404, "")
        status, body = self.pages[url]
        return None if status is None else FakeResponse(status, body)


class FakeExtractor:
    """Returns canned AI results by URL; records calls."""

    def __init__(self, results):
        self.results = results
        self.calls = 0

    @property
    def enabled(self):
        return True

    def extract(self, *, url, **_):
        self.calls += 1
        return self.results.get(url, {"is_announcement": False, "events": []})


@pytest.fixture
def root(tmp_path):
    (tmp_path / "pipeline").mkdir()
    for f in ("organizations.yaml",):
        shutil.copy(PIPELINE_DIR / f, tmp_path / "pipeline" / f)
    return tmp_path


def write_sources(root, sources):
    import yaml

    (root / "pipeline" / "sources.yaml").write_text(yaml.safe_dump({"sources": sources}, allow_unicode=True), encoding="utf-8")
