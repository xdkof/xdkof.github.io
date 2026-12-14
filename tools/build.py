#!/usr/bin/env python3
"""Generate the Writing list, article pages and RSS feed from Markdown posts.

No third-party dependencies. Run through the Makefile:

    make new slug=my-post title="My title"
    make build
    make serve
    make check
"""

from __future__ import annotations

import datetime as dt
import email.utils
import hashlib
import html
import re
import shutil
import sys
from dataclasses import dataclass
from pathlib import Path
from xml.sax.saxutils import escape as xml_escape

ROOT = Path(__file__).resolve().parent.parent
POSTS_DIR = ROOT / "posts"
INDEX = ROOT / "index.html"
FEED = ROOT / "feed.xml"
MANIFEST = POSTS_DIR / ".generated"
BASE_URL = "https://xdkof.github.io"

MARKERS = {
    "badge": ("<!-- WRITING:BADGE:START -->", "<!-- WRITING:BADGE:END -->"),
    "note": ("<!-- WRITING:NOTE:START -->", "<!-- WRITING:NOTE:END -->"),
    "list": ("<!-- WRITING:LIST:START -->", "<!-- WRITING:LIST:END -->"),
}

PLACEHOLDER_BADGE = [
    (0, '<span class="section-action section-action--static">In progress</span>')
]
PLACEHOLDER_NOTE = [
    (
        0,
        '<p class="section-note reveal">Post titles are placeholders until there\'s '
        'something worth publishing.</p>',
    )
]
PLACEHOLDER_LIST = [
    (0, '<ol class="entry-list">'),
    (1, '<li class="entry reveal">'),
    (2, '<div class="entry-top">'),
    (3, '<span class="entry-date">To be written</span>'),
    (3, '<span class="tag">placeholder</span>'),
    (2, '</div>'),
    (2, '<p class="entry-title">Post title</p>'),
    (2, '<p class="entry-description">A sentence about what you\'d learn from reading it.</p>'),
    (1, '</li>'),
    (1, '<li class="entry reveal">'),
    (2, '<div class="entry-top">'),
    (3, '<span class="entry-date">To be written</span>'),
    (3, '<span class="tag">placeholder</span>'),
    (2, '</div>'),
    (2, '<p class="entry-title">Post title</p>'),
    (2, '<p class="entry-description">A sentence about what you\'d learn from reading it.</p>'),
    (1, '</li>'),
    (1, '<li class="entry reveal">'),
    (2, '<div class="entry-top">'),
    (3, '<span class="entry-date">To be written</span>'),
    (3, '<span class="tag">placeholder</span>'),
    (2, '</div>'),
    (2, '<p class="entry-title">Post title</p>'),
    (2, '<p class="entry-description">A sentence about what you\'d learn from reading it.</p>'),
    (1, '</li>'),
    (0, '</ol>'),
]


class BuildError(Exception):
    pass


@dataclass
class Post:
    slug: str
    title: str
    date: dt.date
    description: str
    tags: list[str]
    body: str
    link: str | None
    source: Path
    start_here: bool = False
    reading_minutes: int = 1

    @property
    def url(self) -> str:
        return f"/posts/{self.slug}/"

    @property
    def date_label(self) -> str:
        return self.date.strftime("%b %d, %Y")


# --------------------------------------------------------------------------- #
# Markdown (small, safe subset)
# --------------------------------------------------------------------------- #

BLOCK_STARTS = (
    re.compile(r"^\s*#{1,6}\s+"),
    re.compile(r"^\s*```"),
    re.compile(r"^\s*>\s?"),
    re.compile(r"^\s*[-*+]\s+"),
    re.compile(r"^\s*\d+[.)]\s+"),
    re.compile(r"^\s*(-{3,}|\*{3,}|_{3,})\s*$"),
)


def is_block_start(line: str) -> bool:
    return any(pattern.match(line) for pattern in BLOCK_STARTS)


def safe_url(value: str) -> str:
    value = html.unescape(value).strip()
    scheme = re.match(r"^([A-Za-z][A-Za-z0-9+.-]*):", value)
    if scheme and scheme.group(1).lower() not in {"http", "https", "mailto"}:
        return "#"
    return html.escape(value, quote=True)


def render_inline(text: str) -> str:
    parts = re.split(r"(`[^`\n]+`)", text)
    return "".join(
        "<code>" + html.escape(part[1:-1], quote=False) + "</code>"
        if len(part) >= 2 and part.startswith("`") and part.endswith("`")
        else render_text(part)
        for part in parts
    )


def render_text(text: str) -> str:
    escaped = html.escape(text, quote=False)
    stash: list[str] = []

    def keep(value: str) -> str:
        stash.append(value)
        return f"\x00{len(stash) - 1}\x00"

    escaped = re.sub(
        r"!\[([^\]]*)\]\(([^)\s]+)\)",
        lambda m: keep(
            f'<img src="{safe_url(m.group(2))}" alt="{html.escape(m.group(1), quote=True)}" loading="lazy" />'
        ),
        escaped,
    )
    escaped = re.sub(
        r"\[([^\]]+)\]\(([^)\s]+)\)",
        lambda m: keep(f'<a href="{safe_url(m.group(2))}">{m.group(1)}</a>'),
        escaped,
    )
    escaped = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", escaped)
    escaped = re.sub(r"(?<!\*)\*([^*\n]+)\*(?!\*)", r"<em>\1</em>", escaped)
    escaped = re.sub(r"~~(.+?)~~", r"<del>\1</del>", escaped)

    for index, value in enumerate(stash):
        escaped = escaped.replace(f"\x00{index}\x00", value)
    return escaped


def render_markdown(text: str) -> str:
    lines = text.replace("\r\n", "\n").split("\n")
    output: list[str] = []
    list_kind: str | None = None
    i = 0

    def close_list() -> None:
        nonlocal list_kind
        if list_kind:
            output.append(f"</{list_kind}>")
            list_kind = None

    while i < len(lines):
        line = lines[i]

        if not line.strip():
            close_list()
            i += 1
            continue

        if re.match(r"^\s*```", line):
            close_list()
            language = re.sub(r"[^a-zA-Z0-9+-]", "", re.sub(r"^```\s*", "", line.strip()))
            i += 1
            code: list[str] = []
            while i < len(lines) and not re.match(r"^\s*```", lines[i]):
                code.append(lines[i])
                i += 1
            i += 1
            css_class = f' class="language-{language}"' if language else ""
            output.append(
                f"<pre{css_class}><code>{html.escape(chr(10).join(code), quote=False)}</code></pre>"
            )
            continue

        heading = re.match(r"^(#{1,6})\s+(.*)$", line)
        if heading:
            close_list()
            level = len(heading.group(1))
            output.append(f"<h{level}>{render_inline(heading.group(2).strip())}</h{level}>")
            i += 1
            continue

        if re.match(r"^\s*(-{3,}|\*{3,}|_{3,})\s*$", line):
            close_list()
            output.append("<hr />")
            i += 1
            continue

        if re.match(r"^\s*>\s?", line):
            close_list()
            quoted: list[str] = []
            while i < len(lines) and re.match(r"^\s*>\s?", lines[i]):
                quoted.append(re.sub(r"^\s*>\s?", "", lines[i]))
                i += 1
            output.append("<blockquote>" + render_markdown("\n".join(quoted)) + "</blockquote>")
            continue

        unordered = re.match(r"^\s*[-*+]\s+(.*)$", line)
        ordered = re.match(r"^\s*\d+[.)]\s+(.*)$", line)
        if unordered or ordered:
            wanted = "ul" if unordered else "ol"
            if list_kind != wanted:
                close_list()
                output.append(f"<{wanted}>")
                list_kind = wanted
            item = unordered.group(1) if unordered else ordered.group(1)
            output.append(f"  <li>{render_inline(item)}</li>")
            i += 1
            continue

        paragraph = [line.strip()]
        i += 1
        while i < len(lines) and lines[i].strip() and not is_block_start(lines[i]):
            paragraph.append(lines[i].strip())
            i += 1

        pieces: list[str] = []
        for index, part in enumerate(paragraph):
            hard_break = part.endswith("  ") and index < len(paragraph) - 1
            pieces.append(render_inline(part.rstrip()))
            if hard_break:
                pieces.append("<br />")
        joined = " ".join(pieces).replace(" <br />", "<br />").replace("<br /> ", "<br />")
        output.append(f"<p>{joined}</p>")

    close_list()
    return "\n".join(output)


# --------------------------------------------------------------------------- #
# Posts
# --------------------------------------------------------------------------- #


def parse_scalar(value: str) -> str:
    value = value.strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
        return value[1:-1]
    return value


def parse_tags(value: str) -> list[str]:
    value = value.strip()
    if value.startswith("[") and value.endswith("]"):
        value = value[1:-1]
    return [parse_scalar(tag) for tag in value.split(",") if tag.strip()]


def normalize_slug(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")


def derive_description(body: str) -> str:
    for line in body.splitlines():
        text = line.strip()
        if not text or is_block_start(text):
            continue
        plain = re.sub(r"[*_`\[\]()!]", "", text).strip()
        if plain:
            return plain if len(plain) <= 140 else plain[:137] + "…"
    return ""


def estimate_reading_minutes(body: str) -> int:
    words = len(re.findall(r"\b[\w'-]+\b", re.sub(r"[*_`#>\[\]()!]", " ", body)))
    return max(1, round(words / 225))


def load_posts() -> list[Post]:
    if not POSTS_DIR.exists():
        return []

    posts: list[Post] = []
    seen: set[str] = set()

    for source in sorted(POSTS_DIR.glob("*.md")):
        text = source.read_text(encoding="utf-8")
        parts = text.split("---", 2)
        if len(parts) < 3 or parts[0].strip():
            raise BuildError(f"{source.name}: start the file with a --- frontmatter block")

        fields: dict[str, str] = {}
        for line in parts[1].splitlines():
            if not line.strip() or line.lstrip().startswith("#"):
                continue
            if ":" not in line:
                raise BuildError(f"{source.name}: invalid frontmatter line {line!r}")
            key, value = line.split(":", 1)
            fields[key.strip().lower()] = parse_scalar(value)

        if fields.get("draft", "").lower() in {"true", "yes", "1"}:
            continue

        title = fields.get("title", "").strip()
        if not title:
            raise BuildError(f"{source.name}: missing required 'title'")

        raw_date = fields.get("date", "").strip()
        try:
            date = dt.date.fromisoformat(raw_date)
        except ValueError:
            raise BuildError(f"{source.name}: 'date' must be YYYY-MM-DD (got {raw_date!r})")

        slug = normalize_slug(fields.get("slug") or re.sub(r"^\d{4}-\d{2}-\d{2}-", "", source.stem))
        if not slug or slug.startswith("."):
            raise BuildError(f"{source.name}: invalid slug {slug!r}")
        if slug in seen:
            raise BuildError(f"duplicate slug {slug!r}")

        body = parts[2].strip()
        link = fields.get("link", "").strip() or None
        if not body and not link:
            raise BuildError(f"{source.name}: the post has no body and no 'link'")

        try:
            minutes = int(fields.get("reading_minutes", "") or estimate_reading_minutes(body))
        except ValueError:
            raise BuildError(f"{source.name}: 'reading_minutes' must be a whole number")

        posts.append(
            Post(
                slug=slug,
                title=title,
                date=date,
                description=fields.get("description", "").strip() or derive_description(body),
                tags=parse_tags(fields.get("tags", "")),
                body=body,
                link=link,
                source=source,
                start_here=fields.get("start_here", "").lower() in {"true", "yes", "1"},
                reading_minutes=max(1, minutes),
            )
        )
        seen.add(slug)

    return sorted(posts, key=lambda post: (post.date, post.slug), reverse=True)


# --------------------------------------------------------------------------- #
# Rendering
# --------------------------------------------------------------------------- #


def render_lines(lines: list[tuple[int, str]], indent: str = "") -> str:
    return "\n".join(indent + "  " * level + text for level, text in lines)


def render_badge(posts: list[Post]) -> list[tuple[int, str]]:
    if not posts:
        return PLACEHOLDER_BADGE
    return [
        (
            0,
            '<a class="section-action" href="/feed.xml">RSS '
            '<span aria-hidden="true">↗</span></a>',
        )
    ]


def render_note(posts: list[Post]) -> list[tuple[int, str]]:
    return [] if posts else PLACEHOLDER_NOTE


def render_list(posts: list[Post]) -> list[tuple[int, str]]:
    if not posts:
        return PLACEHOLDER_LIST

    lines: list[tuple[int, str]] = [(0, '<ol class="entry-list">')]
    for post in posts:
        target = post.link or post.url
        external = bool(post.link)
        attrs = ' target="_blank" rel="noopener noreferrer"' if external else ""
        arrow = ' <span aria-hidden="true">↗</span>' if external else ""
        lines.extend(
            [
                (1, '<li class="entry reveal">'),
                (2, '<div class="entry-top">'),
                (3, f'<span class="entry-date">{html.escape(post.date_label)}</span>'),
            ]
        )
        if post.tags:
            lines.append((3, f'<span class="tag">{html.escape(post.tags[0])}</span>'))
        lines.extend(
            [
                (2, "</div>"),
                (2, f'<a class="entry-title" href="{safe_url(target)}"{attrs}>{html.escape(post.title)}{arrow}</a>'),
                (2, f'<p class="entry-description">{html.escape(post.description)}</p>'),
                (1, "</li>"),
            ]
        )
    lines.append((0, "</ol>"))
    return lines


def replace_marked(source: str, name: str, content: list[tuple[int, str]]) -> str:
    start, end = MARKERS[name]
    pattern = re.compile(re.escape(start) + r".*?" + re.escape(end), re.DOTALL)
    match = pattern.search(source)
    if not match:
        raise BuildError(f"index.html is missing the {name} markers")
    indent_match = re.search(r"^(?P<indent>\s*)" + re.escape(start), source, re.MULTILINE)
    indent = indent_match.group("indent") if indent_match else ""
    body = render_lines(content, indent)
    replacement = start + "\n" + (body + "\n" if body else "") + indent + end
    return source[: match.start()] + replacement + source[match.end() :]


def content_hash(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()[:8]


def bump_asset_versions(source: str) -> str:
    css = content_hash(ROOT / "styles.css")
    script = content_hash(ROOT / "script.js")
    source = re.sub(
        r'href="styles\.css(?:\?v=[^"]*)?"', f'href="styles.css?v={css}"', source
    )
    source = re.sub(r'src="script\.js(?:\?v=[^"]*)?"', f'src="script.js?v={script}"', source)
    return source


def render_article_markup(post: Post, posts: list[Post]) -> str:
    index = posts.index(post)
    newer = posts[index - 1] if index > 0 else None
    older = posts[index + 1] if index + 1 < len(posts) else None

    tags = "".join(f'<span class="tag">{html.escape(tag)}</span>' for tag in post.tags[:2])
    lines: list[tuple[int, str]] = [
        (0, '<main id="main" class="post-page">'),
        (1, '<article class="post">'),
        (2, '<header class="post-header">'),
        (3, '<a class="post-back" href="/#writing">← Writing</a>'),
        (3, f'<h1 class="post-title">{html.escape(post.title)}</h1>'),
        (3, f'<p class="post-meta"><span class="entry-date">{html.escape(post.date_label)}</span>{tags}</p>'),
        (2, "</header>"),
        (2, '<div class="post-body">'),
    ]
    lines.extend((3, line) for line in render_markdown(post.body).splitlines())
    lines.append((2, "</div>"))
    if older or newer:
        lines.append((2, '<nav class="post-nav" aria-label="More writing">'))
        if older:
            lines.append((3, f'<a href="{older.url}">← Older: {html.escape(older.title)}</a>'))
        if newer:
            lines.append((3, f'<a href="{newer.url}">Newer: {html.escape(newer.title)} →</a>'))
        lines.append((2, "</nav>"))
    lines.extend([(1, "</article>"), (0, "</main>")])
    return render_lines(lines)


def rewrite_shell(
    page: str, *, body_attr: str, title: str, description: str, url: str, og_type: str = "website"
) -> str:
    title = html.escape(title, quote=True)
    description = html.escape(description, quote=True)
    page = page.replace("<title>xdkof</title>", f"<title>{title}</title>", 1)
    page = re.sub(
        r'<meta name="description" content="[^"]*" />',
        f'<meta name="description" content="{description}" />',
        page,
        count=1,
    )
    page = re.sub(
        r'<link rel="canonical" href="[^"]*" />',
        f'<link rel="canonical" href="{url}" />',
        page,
        count=1,
    )
    page = page.replace(
        '<meta property="og:type" content="website" />',
        f'<meta property="og:type" content="{og_type}" />',
        1,
    )
    page = re.sub(
        r'<meta property="og:url" content="[^"]*" />',
        f'<meta property="og:url" content="{url}" />',
        page,
        count=1,
    )
    page = re.sub(
        r'<meta property="og:title" content="[^"]*" />',
        f'<meta property="og:title" content="{title}" />',
        page,
        count=1,
    )
    page = re.sub(
        r'<meta property="og:description" content="[^"]*" />',
        f'<meta property="og:description" content="{description}" />',
        page,
        count=1,
    )
    page = re.sub(
        r'<meta name="twitter:title" content="[^"]*" />',
        f'<meta name="twitter:title" content="{title}" />',
        page,
        count=1,
    )
    page = re.sub(
        r'<meta name="twitter:description" content="[^"]*" />',
        f'<meta name="twitter:description" content="{description}" />',
        page,
        count=1,
    )

    page = page.replace("<body>", f'<body data-page="{body_attr}">', 1)
    page = page.replace('href="#top"', 'href="/"')
    # The footer link scrolls this page, so it must not go home like the logo does.
    page = page.replace('<a href="/">back to top', '<a href="#top">back to top')
    for section in ("projects", "writing", "connect"):
        page = page.replace(f'href="#{section}"', f'href="/#{section}"')
    page = page.replace(
        '<li><a href="/" data-nav="top" aria-current="page">Home</a></li>',
        '<li><a href="/" data-nav="top">Home</a></li>',
        1,
    )
    page = page.replace(
        '<li><a href="/#writing" data-nav="writing">Writing</a></li>',
        '<li><a href="/#writing" data-nav="writing" aria-current="page">Writing</a></li>',
        1,
    )
    page = page.replace('href="assets/icon.svg"', 'href="/assets/icon.svg"')
    page = re.sub(r'href="styles\.css\?v=', 'href="/styles.css?v=', page)
    page = re.sub(r'src="script\.js\?v=', 'src="/script.js?v=', page)
    page = page.replace('src="assets/lenis/', 'src="/assets/lenis/')
    return page


def swap_main(shell: str, markup: str) -> str:
    def replace(match: re.Match) -> str:
        indent = match.group("indent")
        return "\n".join(indent + line for line in markup.splitlines())

    return re.sub(
        r'^(?P<indent>[ \t]*)<main id="main">.*?</main>',
        replace,
        shell,
        count=1,
        flags=re.DOTALL | re.MULTILINE,
    )


def render_article_page(post: Post, posts: list[Post], shell: str) -> str:
    page = rewrite_shell(
        shell,
        body_attr="post",
        title=f"{post.title} — xdkof",
        description=post.description,
        url=f"{BASE_URL}{post.url}",
        og_type="article",
    )
    return swap_main(page, render_article_markup(post, posts))


def normalize_tag(tag: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", tag.lower()).strip("-")


def post_tags(post: Post) -> list[str]:
    return list(dict.fromkeys(normalize_tag(tag) for tag in post.tags if normalize_tag(tag)))


def render_post_row(post: Post, level: int) -> list[tuple[int, str]]:
    target = post.link or post.url
    external = bool(post.link)
    attrs = ' target="_blank" rel="noopener noreferrer"' if external else ""
    tags = post_tags(post)
    label = tags[0] if tags else "notes"
    date = f"{post.date.day} {post.date.strftime('%b %Y')}"
    meta = (
        f'<span class="post-row-meta"><span class="entry-date">{date}</span>'
        f'<span aria-hidden="true">·</span>{post.reading_minutes} min'
        f'<span aria-hidden="true">•</span><span class="post-row-tag">{html.escape(label)}</span></span>'
    )
    return [
        (level, f'<li class="post-row" data-tags="{" ".join(tags)}">'),
        (
            level + 1,
            f'<a class="post-row-title" href="{safe_url(target)}"{attrs}>{html.escape(post.title)}</a>',
        ),
        (level + 1, meta),
        (level, "</li>"),
    ]


def render_writing_markup(posts: list[Post]) -> str:
    featured = [post for post in posts if post.start_here]
    rest = [post for post in posts if not post.start_here]
    tags = sorted({tag for post in posts for tag in post_tags(post)})

    lines: list[tuple[int, str]] = [
        (0, '<main id="main" class="writing-page">'),
        (1, '<div class="writing-inner">'),
        (2, '<header class="writing-header">'),
        (3, '<h1 class="writing-title">writing</h1>'),
        (3, '<p class="writing-intro">notes and deep dives on the systems stuff i build.</p>'),
        (2, "</header>"),
    ]

    if tags:
        lines.append((2, '<nav class="tag-filters" aria-label="Filter writing by tag">'))
        lines.append(
            (
                3,
                '<button class="tag-chip is-active" type="button" data-filter="all" aria-pressed="true">all</button>',
            )
        )
        for index, tag in enumerate(tags):
            extra = " tag-chip--extra" if index >= 9 else ""
            hidden = " hidden" if index >= 9 else ""
            lines.append(
                (
                    3,
                    f'<button class="tag-chip{extra}"{hidden} type="button" data-filter="{html.escape(tag, quote=True)}" '
                    f'aria-pressed="false">{html.escape(tag)}</button>',
                )
            )
        if len(tags) > 9:
            lines.append(
                (
                    3,
                    '<button class="tag-chip tag-show-more" type="button" aria-expanded="false">show more</button>',
                )
            )
        lines.append((2, "</nav>"))

    if not posts:
        lines.extend(
            [
                (2, '<p class="writing-empty">Nothing published yet. Add the '
                '<code>publish</code> tag to a Simplenote note.</p>'),
            ]
        )

    for heading, group in (("start here", featured), ("everything else", rest)):
        if not group:
            continue
        lines.extend(
            [
                (2, '<section class="writing-section">'),
                (3, f'<h2 class="writing-section-title">{heading}</h2>'),
                (3, '<ol class="writing-list">'),
            ]
        )
        for post in group:
            lines.extend(render_post_row(post, 4))
        lines.extend([(3, "</ol>"), (2, "</section>")])

    lines.extend([(1, "</div>"), (0, "</main>")])
    return render_lines(lines)


def render_writing_page(posts: list[Post], shell: str) -> str:
    page = rewrite_shell(
        shell,
        body_attr="writing",
        title="Writing — xdkof",
        description="notes and deep dives on the systems stuff i build.",
        url=f"{BASE_URL}/writing/",
    )
    return swap_main(page, render_writing_markup(posts))


def render_feed(posts: list[Post]) -> str:
    items: list[str] = []
    for post in posts:
        url = f"{BASE_URL}{post.url}"
        published = email.utils.format_datetime(
            dt.datetime.combine(post.date, dt.time(), tzinfo=dt.timezone.utc), usegmt=True
        )
        items.append(
            "    <item>\n"
            f"      <title>{xml_escape(post.title)}</title>\n"
            f"      <link>{url}</link>\n"
            f"      <guid isPermaLink=\"true\">{url}</guid>\n"
            f"      <pubDate>{published}</pubDate>\n"
            f"      <description>{xml_escape(render_markdown(post.body))}</description>\n"
            "    </item>"
        )
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<rss version="2.0">\n'
        "  <channel>\n"
        "    <title>xdkof — Writing</title>\n"
        f"    <link>{BASE_URL}/#writing</link>\n"
        "    <description>Writing by xdkof.</description>\n"
        + "\n".join(items)
        + "\n  </channel>\n</rss>\n"
    )


# --------------------------------------------------------------------------- #
# Commands
# --------------------------------------------------------------------------- #


def read_manifest() -> set[str]:
    if not MANIFEST.exists():
        return set()
    return {line.strip() for line in MANIFEST.read_text(encoding="utf-8").splitlines() if line.strip()}


def clean_generated() -> None:
    for slug in read_manifest():
        target = POSTS_DIR / slug
        if target.is_dir():
            shutil.rmtree(target)
    if MANIFEST.exists():
        MANIFEST.unlink()
    if FEED.exists():
        FEED.unlink()
    print("Removed generated post pages and feed.")


def check() -> None:
    posts = load_posts()
    source = INDEX.read_text(encoding="utf-8")
    for name, (start, end) in MARKERS.items():
        if start not in source or end not in source:
            raise BuildError(f"index.html is missing the {name} markers")
    print(f"OK — {len(posts)} published post(s), {len(list(POSTS_DIR.glob('*.md')))} source file(s).")


def build() -> None:
    posts = load_posts()

    source = INDEX.read_text(encoding="utf-8")
    source = bump_asset_versions(source)
    source = replace_marked(source, "badge", render_badge(posts))
    source = replace_marked(source, "note", render_note(posts))
    source = replace_marked(source, "list", render_list(posts))
    INDEX.write_text(source, encoding="utf-8")

    local_posts = [post for post in posts if not post.link]

    for slug in read_manifest() - {post.slug for post in local_posts}:
        stale = POSTS_DIR / slug
        if stale.is_dir():
            shutil.rmtree(stale)

    for post in local_posts:
        target = POSTS_DIR / post.slug
        target.mkdir(parents=True, exist_ok=True)
        (target / "index.html").write_text(
            render_article_page(post, local_posts, source), encoding="utf-8"
        )

    writing_dir = ROOT / "writing"
    writing_dir.mkdir(parents=True, exist_ok=True)
    (writing_dir / "index.html").write_text(
        render_writing_page(posts, source), encoding="utf-8"
    )

    MANIFEST.write_text(
        "".join(f"{post.slug}\n" for post in local_posts), encoding="utf-8"
    )
    if local_posts:
        FEED.write_text(render_feed(local_posts), encoding="utf-8")
    elif FEED.exists():
        FEED.unlink()

    feed_note = "and feed.xml" if local_posts else "(no feed — no local posts yet)"
    print(
        f"Built {len(local_posts)} article page(s), "
        f"{len(posts) - len(local_posts)} link(s) {feed_note}."
    )


def new_post(args: list[str]) -> None:
    slug = normalize_slug(args[0]) if args else ""
    if not slug:
        raise BuildError("usage: python3 tools/build.py new <slug> [title]")
    title = args[1] if len(args) > 1 else "Untitled post"
    date = dt.date.today().isoformat()
    path = POSTS_DIR / f"{date}-{slug}.md"
    if path.exists():
        raise BuildError(f"{path.relative_to(ROOT)} already exists")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        f"---\ntitle: {title}\ndate: {date}\ndescription: \ntags: \ndraft: true\n---\n\n",
        encoding="utf-8",
    )
    print(f"Created {path.relative_to(ROOT)} — write it, then set draft: false and run make build.")


def main(argv: list[str]) -> int:
    if not argv or argv[0] in {"-h", "--help"}:
        print(
            "usage: python3 tools/build.py <build|check|new|clean> [args]\n"
            "  build          regenerate index.html, post pages and feed.xml\n"
            "  check          validate posts without writing files\n"
            "  new <slug>     scaffold a dated draft post\n"
            "  clean          remove generated post pages and feed\n"
        )
        return 0

    command = argv[0]
    try:
        if command == "build":
            build()
        elif command == "check":
            check()
        elif command == "new":
            new_post(argv[1:])
        elif command == "clean":
            clean_generated()
        else:
            raise BuildError(f"unknown command {command!r}")
    except BuildError as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
