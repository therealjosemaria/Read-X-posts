"""Disposable Chromium profiles only. Set BROWSER_PATH to test another Chromium browser."""
import os
from pathlib import Path

browser = os.getenv("BROWSER_PATH")
dist = Path(__file__).resolve().parents[1] / "dist/Read-X-offline"


def popup_url(context):
    worker = next(iter(context.service_workers), None) or context.wait_for_event("serviceworker")
    return worker.url.rsplit("/", 1)[0] + "/popup.html"

