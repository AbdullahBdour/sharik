"""Polite HTTP fetching: identifies itself, respects robots.txt, retries briefly, never hammers a site."""

from __future__ import annotations

import hashlib
import logging
import time
from urllib import robotparser
from urllib.parse import urlparse

import httpx

log = logging.getLogger(__name__)
USER_AGENT = "SharikBot/1.0 (+https://github.com/AbdullahBdour/sharik; events directory for Jordan)"


class Fetcher:
    def __init__(self, delay: float = 1.0, timeout: float = 25.0):
        self.client = httpx.Client(headers={"User-Agent": USER_AGENT, "Accept-Language": "ar,en;q=0.8"}, timeout=timeout, follow_redirects=True)
        self.delay = delay
        self._robots: dict[str, robotparser.RobotFileParser | None] = {}
        self._last: dict[str, float] = {}

    def allowed(self, url: str) -> bool:
        host = urlparse(url).scheme + "://" + urlparse(url).netloc
        if host not in self._robots:
            rp = robotparser.RobotFileParser()
            try:
                r = self.client.get(host + "/robots.txt")
                rp.parse(r.text.splitlines() if r.status_code == 200 else [])
                self._robots[host] = rp
            except httpx.HTTPError:
                self._robots[host] = None  # unreachable robots.txt: treat as allowed
        rp = self._robots[host]
        return True if rp is None else rp.can_fetch(USER_AGENT, url)

    def get(self, url: str) -> httpx.Response | None:
        if not self.allowed(url):
            log.info("robots.txt disallows %s", url)
            return None
        host = urlparse(url).netloc
        wait = self.delay - (time.monotonic() - self._last.get(host, 0))
        if wait > 0:
            time.sleep(wait)
        for attempt in range(2):
            try:
                self._last[host] = time.monotonic()
                r = self.client.get(url)
                if r.status_code >= 500 and attempt == 0:
                    time.sleep(3)
                    continue
                return r
            except httpx.HTTPError as e:
                log.warning("fetch failed %s: %s", url, e)
                if attempt == 0:
                    time.sleep(3)
        return None


def content_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8", "ignore")).hexdigest()[:16]
