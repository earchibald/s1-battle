"""Check an exported EPUB without epubcheck (which needs Java).

Run:  python3 docs/works-book/check_epub.py [path.epub]     (default: build/The-Works-design-book.epub)

Checks: mimetype is the first entry and stored; the container, the OPF, the nav and every XHTML and SVG
parse as XML; every manifest href exists and every file is in the manifest; every src, href and poster
inside the XHTML resolves, fragments included; ids are unique within a file; the spine is in the
book's order (build.py's PARTS). Prints sizes. Exits 1 on any failure.
"""
import sys, os, zipfile, posixpath, re
import xml.etree.ElementTree as ET
from urllib.parse import unquote
HERE = os.path.dirname(os.path.abspath(__file__))
X = "{http://www.w3.org/1999/xhtml}"
OPF = "{http://www.idpf.org/2007/opf}"

def main():
    path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "build", "The-Works-design-book.epub")
    bad = []
    def check(ok, msg):
        if not ok: bad.append(msg)
    z = zipfile.ZipFile(path)
    infos = [i for i in z.infolist() if not i.filename.endswith("/")]
    names = [i.filename for i in infos]
    first = z.infolist()[0]
    check(first.filename == "mimetype", "mimetype is not the first entry")
    check(first.compress_type == zipfile.ZIP_STORED, "mimetype is compressed")
    check(z.read("mimetype") == b"application/epub+zip", "mimetype has the wrong content")
    check(not first.extra, "mimetype entry carries an extra field")
    check(len(names) == len(set(names)), "duplicate entries in the zip")

    cont = ET.fromstring(z.read("META-INF/container.xml"))
    opf_path = cont.find(".//{urn:oasis:names:tc:opendocument:xmlns:container}rootfile").get("full-path")
    base = posixpath.dirname(opf_path)
    pkg = ET.fromstring(z.read(opf_path))
    check(pkg.get("version") == "3.0", "package version is not 3.0")
    items = {i.get("id"): i for i in pkg.iter(OPF + "item")}
    hrefs = {}
    for i in items.values():
        full = posixpath.normpath(posixpath.join(base, unquote(i.get("href"))))
        check(full not in hrefs, f"manifest lists {full} twice")
        hrefs[full] = i
        check(full in names, f"manifest href missing from the zip: {full}")
    for n in names:
        if n in ("mimetype", opf_path) or n.startswith("META-INF/"): continue
        check(n in hrefs, f"file not in the manifest: {n}")
    props = [i.get("properties") or "" for i in items.values()]
    check(sum("nav" in p.split() for p in props) == 1, "there is not exactly one nav item")
    check(sum("cover-image" in p.split() for p in props) == 1, "there is not exactly one cover-image item")
    meta = {m.get("property"): (m.text or "") for m in pkg.iter(OPF + "meta") if m.get("property")}
    for want in ("dcterms:modified", "ibooks:specified-fonts", "schema:accessMode", "schema:accessibilityFeature", "schema:accessibilityHazard", "schema:accessibilitySummary"):
        check(want in meta, f"metadata lacks {want}")
    check(re.match(r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$", meta.get("dcterms:modified", "")) is not None, "dcterms:modified is not in the required form")
    uid = pkg.get("unique-identifier")
    ident = [e for e in pkg.iter("{http://purl.org/dc/elements/1.1/}identifier") if e.get("id") == uid]
    check(len(ident) == 1 and (ident[0].text or "").startswith("urn:uuid:"), "dc:identifier is missing or not a urn:uuid")

    # parse every XML file, collect ids
    ids = {}; trees = {}
    for full, item in hrefs.items():
        mt = item.get("media-type")
        if mt not in ("application/xhtml+xml", "image/svg+xml"): continue
        try:
            trees[full] = ET.fromstring(z.read(full))
        except ET.ParseError as e:
            bad.append(f"{full} does not parse as XML: {e}"); continue
        seen = set()
        for e in trees[full].iter():
            i = e.get("id")
            if i is None: continue
            check(i not in seen, f"{full}: id used twice: {i}")
            check(re.match(r"^[A-Za-z_][\w.-]*$", i) is not None, f"{full}: id is not an XML name: {i}")
            seen.add(i)
        ids[full] = seen
    # references
    nrefs = 0
    for full, tree in trees.items():
        if hrefs[full].get("media-type") != "application/xhtml+xml": continue
        has_svg = any(e.tag == "{http://www.w3.org/2000/svg}svg" for e in tree.iter())
        declared = "svg" in (hrefs[full].get("properties") or "").split()
        check(has_svg == declared, f"{full}: inline SVG {'present' if has_svg else 'absent'} but properties svg {'set' if declared else 'not set'}")
        for e in tree.iter():
            for attr in ("src", "href", "poster"):
                v = e.get(attr)
                if v is None or e.tag.startswith("{http://www.w3.org/2000/svg}"): continue
                if re.match(r"^[a-z][a-z0-9+.-]*:", v): continue      # outside the book
                nrefs += 1
                target, _, frag = v.partition("#")
                tfull = posixpath.normpath(posixpath.join(posixpath.dirname(full), unquote(target))) if target else full
                if tfull not in names: bad.append(f"{full}: {attr}={v} does not resolve"); continue
                if frag and tfull in ids: check(unquote(frag) in ids[tfull], f"{full}: {attr}={v} names an id that is not in {tfull}")
            if e.tag == X + "img": check(e.get("alt") is not None, f"{full}: an img has no alt")
    # spine order
    spine = [items[r.get("idref")].get("href") for r in pkg.iter(OPF + "itemref") if r.get("idref") in items]
    check(len(spine) == len(list(pkg.iter(OPF + "itemref"))), "a spine itemref names no manifest item")
    sys.path.insert(0, os.path.join(HERE, "src"))
    try:
        from build import PARTS
        got = [re.sub(r"^part-\d+-|\.xhtml$", "", h) for h in spine if h.startswith("part-")]
        check(got == [k for k, _ in PARTS], f"spine is not in book order: {got}")
    except Exception as e:
        bad.append(f"could not read PARTS from build.py: {e}")
    check(spine == sorted(spine, key=lambda h: (h != "cover.xhtml", h)), "spine files are out of order")

    kinds = {}
    for i in infos:
        ext = i.filename.rsplit(".", 1)[-1] if "." in i.filename else i.filename
        k = kinds.setdefault(ext, [0, 0, 0]); k[0] += 1; k[1] += i.file_size; k[2] += i.compress_size
    print(f"{os.path.basename(path)}: {os.path.getsize(path):,} bytes, {len(infos)} files, {len(spine)} in the spine, {nrefs} references checked")
    for ext, (n, raw, packed) in sorted(kinds.items(), key=lambda kv: -kv[1][2]):
        print(f"  {ext:9} {n:4} files  {raw:>10,} bytes  {packed:>10,} packed")
    for i in sorted(infos, key=lambda i: -i.compress_size)[:6]:
        print(f"  largest: {i.filename}  {i.compress_size:,}")
    if bad:
        print(f"FAILED, {len(bad)} faults:")
        for b in bad[:60]: print("  -", b)
        sys.exit(1)
    print("All checks pass. (epubcheck itself has not been run: it needs Java.)")

if __name__ == "__main__":
    main()
