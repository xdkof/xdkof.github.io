#!/usr/bin/env python3
"""Pull publish-tagged Simplenote notes into Markdown posts.

Reads the macOS Simplenote desktop app's local store directly — no API token,
no credentials, no network. Configure the note store with SIMPLENOTE_STORE or
--store if it lives somewhere unusual.
"""

from __future__ import annotations

import argparse
import datetime as dt
import html
import json
import os
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
POSTS_DIR = ROOT / "posts"
DEFAULT_STORE = (
    Path.home()
    / "Library/Containers/com.automattic.SimplenoteMac/Data/Library/Simplenote/Simplenote.storedata"
)
PUBLISH_TAG = "publish"
FEATURED_TAG = "start-here"
WPM = 225
EPOCH = dt.datetime(2001, 1, 1, tzinfo=dt.timezone.utc)


def normalize_tag(tag: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", tag.lower()).strip("-")


def normalize_slug(title: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")


def core_data_date(value: str, fallback: dt.date) -> dt.date:
    try:
        return (EPOCH + dt.timedelta(seconds=float(value))).date()
    except (TypeError, ValueError):
        return fallback


def reading_minutes(body: str) -> int:
    words = len(re.findall(r"\b[\w'-]+\b", re.sub(r"[*_`#>\\[\]()!]", " ", body)))
    return max(1, round(words / WPM))


def note_title(content: str) -> str:
    for line in content.splitlines():
        text = line.strip()
        if not text:
            continue
        return re.sub(r"^#+\s*", "", text).strip()
    return ""


def note_body(content: str) -> str:
    lines = content.replace("\r\n", "\n").split("\n")
    started = False
    body: list[str] = []
    for line in lines:
        if not started:
            if not line.strip():
                continue
            started = True
            continue
        body.append(line)
    return "\n".join(body).strip()


def frontmatter_value(text: str, key: str) -> str:
    match = re.search(rf"^{re.escape(key)}:\s*(.*)$", text, re.MULTILINE)
    return match.group(1).strip() if match else ""


def existing_post_paths() -> dict[str, Path]:
    found: dict[str, Path] = {}
    if not POSTS_DIR.exists():
        return found
    for path in POSTS_DIR.glob("*.md"):
        note_id = frontmatter_value(path.read_text(encoding="utf-8"), "simplenote_id")
        if note_id:
            found[note_id] = path
    return found


def published_notes(store: Path) -> list[dict]:
    root = ET.parse(store).getroot()
    notes: list[dict] = []
    for obj in root.findall("object"):
        if obj.get("type") != "NOTE":
            continue
        attributes = {item.get("name"): item.text or "" for item in obj.findall("attribute")}
        if attributes.get("deleted") == "1":
            continue

        tags = [normalize_tag(tag) for tag in json.loads(attributes.get("tags") or "[]")]
        if PUBLISH_TAG not in tags:
            continue

        content = attributes.get("content", "")
        title = note_title(content)
        body = note_body(content)
        if not title or not body:
            print(f"warning: skipping note {obj.get('id')} — needs a title line and a body", file=sys.stderr)
            continue

        created = core_data_date(attributes.get("creationdate"), dt.date.today())
        modified = core_data_date(attributes.get("modificationdate"), created)
        categories = [tag for tag in dict.fromkeys(tags) if tag not in {PUBLISH_TAG, FEATURED_TAG}]

        notes.append(
            {
                "id": obj.get("id") or "",
                "title": title,
                "body": body,
                "date": created,
                "modified": modified,
                "tags": categories,
                "featured": FEATURED_TAG in tags,
            }
        )
    return notes


def render_post(note: dict) -> str:
    tags = ", ".join(note["tags"])
    return (
        "---\n"
        f"title: {note['title']}\n"
        f"date: {note['date'].isoformat()}\n"
        "description: \n"
        f"tags: {tags}\n"
        f"start_here: {'true' if note['featured'] else 'false'}\n"
        f"reading_minutes: {reading_minutes(note['body'])}\n"
        f"simplenote_id: {note['id']}\n"
        "---\n\n"
        f"{note['body']}\n"
    )


def sync(store: Path) -> None:
    if not store.exists():
        raise SystemExit(f"Simplenote store not found: {store}")

    notes = published_notes(store)
    paths = existing_post_paths()
    active_ids = {note["id"] for note in notes}
    added = updated = unchanged = 0

    for note in notes:
        target = paths.get(note["id"])
        if target is None:
            slug = normalize_slug(note["title"]) or f"note-{note['id'][:8]}"
            target = POSTS_DIR / f"{note['date'].isoformat()}-{slug}.md"
        rendered = render_post(note)
        if target.exists() and target.read_text(encoding="utf-8") == rendered:
            unchanged += 1
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(rendered, encoding="utf-8")
        if target in paths.values():
            updated += 1
        else:
            added += 1
        print(f"  {'updated' if target in paths.values() else 'added'}  {target.relative_to(ROOT)}")

    for note_id, path in paths.items():
        if note_id not in active_ids:
            path.unlink()
            print(f"  removed {path.relative_to(ROOT)} (no longer tagged publish)")

    print(
        f"Synced {len(notes)} published note(s): "
        f"{added} added, {updated} updated, {unchanged} unchanged."
    )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--store",
        type=Path,
        default=Path(os.environ.get("SIMPLENOTE_STORE", DEFAULT_STORE)),
        help="path to Simplenote.storedata",
    )
    args = parser.parse_args()
    sync(args.store)
    return 0


if __name__ == "__main__":
    sys.exit(main())
