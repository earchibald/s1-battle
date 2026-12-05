"""Build the design book: a handful of small-markup files in this folder become one tabbed page.

Markup (a small subset of Markdown, plus a few things of our own):
  # Title / ## Heading / ### Sub-heading
  paragraphs, - bullets, 1. numbered lists, | tables |, ``` screens ```
  > a note set apart
  **bold**, *italic*, `mono`
  {measured} {model} {played} {guess} {mine} {theirs:Name}   evidence tags
  :::lede ... :::          the opening paragraph of a part
  :::cols ... +++ ... :::  two columns
"""
import re, html, sys, os
HERE = os.path.dirname(os.path.abspath(__file__))
PARTS = [("page", "Overview"), ("goals", "Goals"), ("knockon", "Knock-on"), ("lines", "Lines"), ("trade", "Trade"), ("deep", "The Deep"), ("offices", "The Offices"), ("town", "The town"),
         ("progress", "Progression"), ("tote", "The Tote"), ("opponents", "Opponents"), ("screens", "Screens"),
         ("company", "Voice and cast"), ("atlas", "Atlas"), ("evidence", "Evidence")]

TAGS = {"measured": ("meas", "measured"), "model": ("tag-model", "model"), "played": ("tag-played", "played"),
        "guess": ("est", "guess"), "mine": ("tag-mine", "my call"), "new": ("tag-new", "new"), "cut": ("tag-cut", "cut"), "moved": ("tag-new", "moved"), "changed": ("tag-new", "changed")}

def inline(t):
    t = html.escape(t, quote=False)
    t = re.sub(r"`([^`]+)`", r"<code>\1</code>", t)
    t = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", t)
    t = re.sub(r"(?<![*\w])\*([^*\n]+)\*(?![*\w])", r"<em>\1</em>", t)
    def tag(m):
        k = m.group(1)
        if k.startswith("theirs:"): return f'<span class="tag-theirs">from {html.escape(k[7:])}</span>'
        if k in TAGS: return f'<span class="{TAGS[k][0]}">{TAGS[k][1]}</span>'
        return m.group(0)
    t = re.sub(r"\{([a-z]+(?::[^}]+)?)\}", tag, t)
    t = re.sub(r"\[([^\]]+)\]\((#[a-z-]+)\)", r'<a href="\2">\1</a>', t)
    t = re.sub(r"\[([^\]]+)\]\((https://[^)]+)\)", r'<a href="\2">\1</a>', t)
    return t

def screen(lines):
    out = []
    for ln in lines:
        e = html.escape(ln, quote=False)
        e = re.sub(r"^([A-Z][A-Z .'0-9-]{2,}?)(  +)", lambda m: f'<span class="h">{m.group(1)}</span>{m.group(2)}', e) if re.match(r"^[A-Z][A-Z .'0-9-]{2,}?  +", ln) else e
        e = re.sub(r"(\[ [^\]]+ \])", r'<span class="s">\1</span>', e)
        out.append(e)
    return '<pre class="term">' + "\n".join(out) + "</pre>"

def convert(src):
    L = src.split("\n"); i = 0; out = []; n = len(L)
    def block_until(pred):
        nonlocal i
        buf = []
        while i < n and not pred(L[i]): buf.append(L[i]); i += 1
        return buf
    while i < n:
        ln = L[i]
        if not ln.strip(): i += 1; continue
        if ln.startswith("```"):
            i += 1; buf = block_until(lambda x: x.startswith("```")); i += 1; out.append(screen(buf)); continue
        if ln.startswith(":::html"):
            i += 1; buf = block_until(lambda x: x.startswith(":::")); i += 1
            out.append("\n".join(buf)); continue
        if ln.startswith(":::lede"):
            i += 1; buf = block_until(lambda x: x.startswith(":::")); i += 1
            out.append('<div class="lede">' + convert("\n".join(buf)) + "</div>"); continue
        if ln.startswith(":::cols"):
            i += 1; buf = block_until(lambda x: x.startswith(":::")); i += 1
            cols = "\n".join(buf).split("\n+++\n")
            out.append('<div class="two">' + "".join(f'<div class="stack">{convert(c)}</div>' for c in cols) + "</div>"); continue
        m = re.match(r"^(#{1,3}) (.+)$", ln)
        if m:
            lvl = len(m.group(1)); txt = m.group(2); i += 1
            if lvl == 1: out.append(f"<h2>{inline(txt)}</h2>")
            elif lvl == 2: out.append(f'<h3 id="{slug(txt)}">{inline(txt)}</h3>')
            else: out.append(f"<h4>{inline(txt)}</h4>")
            continue
        if ln.startswith("|"):
            rows = block_until(lambda x: not x.startswith("|"))
            cells = [[c.strip() for c in r.strip().strip("|").split("|")] for r in rows if not re.match(r"^\|[\s:|-]+\|$", r)]
            head, body = cells[0], cells[1:]
            t = '<div class="tbl"><table><thead><tr>' + "".join(f"<th>{inline(c)}</th>" for c in head) + "</tr></thead><tbody>"
            for r in body: t += "<tr>" + "".join(f"<td>{inline(c)}</td>" for c in r) + "</tr>"
            out.append(t + "</tbody></table></div>"); continue
        if ln.startswith("> "):
            buf = block_until(lambda x: not x.startswith(">"))
            out.append('<p class="note">' + inline(" ".join(b[2:] if b.startswith("> ") else b[1:] for b in buf)) + "</p>"); continue
        if re.match(r"^(-|\d+\.) ", ln):
            ordered = not ln.startswith("-"); items = []
            while i < n and (re.match(r"^(-|\d+\.) ", L[i]) or (L[i].startswith("  ") and L[i].strip())):
                if re.match(r"^(-|\d+\.) ", L[i]): items.append(re.sub(r"^(-|\d+\.) ", "", L[i]))
                else: items[-1] += " " + L[i].strip()
                i += 1
            tagname = "ol" if ordered else "ul"
            out.append(f"<{tagname}>" + "".join(f"<li>{inline(x)}</li>" for x in items) + f"</{tagname}>"); continue
        buf = block_until(lambda x: not x.strip() or x.startswith(("#", "|", "```", "> ", "- ", ":::")) or re.match(r"^\d+\. ", x))
        out.append("<p>" + inline(" ".join(b.strip() for b in buf)) + "</p>")
    return "\n".join(out)

def slug(t): return re.sub(r"[^a-z0-9]+", "-", re.sub(r"\{[^}]+\}", "", t).lower()).strip("-")

PENDING = "*This result was still running when the page was published. It will be filled in.*"

def main():
    css = open(os.path.join(HERE, "book.css")).read() + open(os.path.join(HERE, "mock.css")).read()
    js = open(os.path.join(HERE, "book.js")).read()
    head = open(os.path.join(HERE, "head.html")).read()
    tabs = "".join(f'<a class="tab" href="#{k}" data-tab="{k}">{html.escape(v)}</a>' for k, v in PARTS)
    secs = []
    words = 0
    for k, v in PARTS:
        p = os.path.join(HERE, f"{k}.md")
        src = open(p).read() if os.path.exists(p) else f"# {v}\n\nNot written yet."
        src = re.sub(r"\b[A-Z0-9_]+_PLACEHOLDER\b", PENDING, src)
        words += len(src.split())
        secs.append(f'<section class="part" id="{k}" data-part="{k}"><div class="wrap stack">{convert(src)}</div></section>')
    page = head.replace("/*CSS*/", css).replace("<!--TABS-->", tabs).replace("<!--PARTS-->", "\n".join(secs)).replace("/*JS*/", js)
    out = os.path.join(HERE, "..", "..", "works-book.html")
    open(out, "w").write(page)
    print(os.path.abspath(out), len(page), "bytes,", words, "words of source")

if __name__ == "__main__":
    main()
