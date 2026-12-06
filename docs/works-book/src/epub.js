// Export as multimedia EPUB. The book is built in the browser at the moment of the click, from the
// page's own DOM, so the EPUB always matches the page as published. One XHTML chapter for each part;
// each screen mock-up becomes an SVG picture a reader can zoom; pictures, clips and fonts are fetched
// from the addresses the page already uses and packed. At load this only asks for the downloads
// capability; everything else waits for the button.
(function () {
  var btn = document.getElementById('epub-export');
  var statusEl = document.getElementById('epub-status');
  if (!btn) return;

  var BOOK_ID = 'urn:uuid:5d0f3c1a-8b7e-4c2d-9a41-6e2f7b90c3d4';
  var TITLE = 'The Works: design book';
  var JSZIP_URL = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
  var XHTML = 'http://www.w3.org/1999/xhtml';
  var MONO = 'Menlo, "IBM Plex Mono", monospace';
  // the light theme's values, written out, because an EPUB reader does not have the page's variables
  var C = { paper: '#e8efe5', bar: '#dae5d6', panel: '#f4f8f1', ink: '#13241d', 'ink-2': '#44594e', rule: '#a2b7a9',
    enamel: '#1c4a3d', 'enamel-ink': '#f2f6ec', 'enamel-dim': '#b7cfc1', signal: '#b0380f', lamp: '#e2a81a', 'lamp-ink': '#241b00',
    term: '#14231d', 'term-ink': '#d9e6dc', 'term-dim': '#8fa698', 'term-hi': '#f0b93a', 'term-sig': '#ff9a73' };
  var DISPLAY = '"Big Shoulders Display", "Arial Narrow", sans-serif';
  var monoT = function (size, fill, bold) { var o = { 'font-family': MONO, 'font-size': size, fill: fill }; if (bold) o['font-weight'] = '600'; return o; };
  var SVG_CLASS = {
    'm-bg': { fill: C.panel }, 'm-dark': { fill: C.term }, 'm-bar': { fill: C.bar }, 'm-en': { fill: C.enamel }, 'm-hi': { fill: C.lamp },
    'm-sig': { fill: C.signal }, 'm-ink': { fill: C.ink }, 'm-rule': { fill: C.rule }, 'm-paper': { fill: C.paper }, 'm-none': { fill: 'none' },
    's-ink': { stroke: C.ink, 'stroke-width': '1.5' }, 's-dim': { stroke: C.rule, 'stroke-width': '1.2' }, 's-hi': { stroke: C.lamp, 'stroke-width': '2.5' },
    's-sig': { stroke: C.signal, 'stroke-width': '2' }, 's-term': { stroke: C['term-dim'], 'stroke-width': '1.2' }, 's-en': { stroke: C.enamel, 'stroke-width': '2' },
    's-dash': { 'stroke-dasharray': '5 4' },
    't': monoT('11', C.ink), 't-dim': monoT('10', C['ink-2']), 't-b': monoT('11', C.ink, true),
    't-h': { 'font-family': DISPLAY, 'font-size': '17', 'font-weight': '700', 'letter-spacing': '.04em', fill: C.ink },
    't-term': monoT('11', C['term-ink']), 't-term-hi': monoT('11', C['term-hi'], true), 't-term-dim': monoT('10', C['term-dim']),
    't-en': monoT('11', C['enamel-ink'], true), 't-lamp': monoT('11', C['lamp-ink'], true), 't-sig': monoT('11', C.signal, true)
  };

  var busy = false;
  var gone = false;   // set when this view turns out to be unable to save at all
  var lean = false;   // set after a save is refused as too large: the next copy leaves the clips out
  // Saving on claude.ai goes through the downloads capability. Ask for it early so the answer is ready
  // by the click; it is a promise and never holds up the page. null means this view has no such
  // capability (a local file, or the page opened on its own), and then a plain download link is used.
  var downloadsReady = null;
  function getDownloads() {
    if (!(window.claude && typeof window.claude.use === 'function')) return Promise.resolve(null);
    if (!downloadsReady) {
      downloadsReady = Promise.resolve().then(function () { return window.claude.use('downloads'); }).catch(function () { return null; });
    }
    return downloadsReady;
  }
  getDownloads();

  function say(t) { if (statusEl) statusEl.textContent = t; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  // an id in XHTML has to be an XML name: no leading digit, no odd characters
  function fixId(id) { id = String(id).replace(/[^A-Za-z0-9_.-]+/g, '-'); return /^[A-Za-z_]/.test(id) ? id : 'h-' + id; }
  function sizeText(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB'; }
  function safeName(s) { return String(s).split(/[?#]/)[0].split('/').pop().replace(/[^A-Za-z0-9._-]+/g, '-') || 'file'; }
  function mediaType(name) {
    var e = name.split('.').pop().toLowerCase();
    return { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', mp4: 'video/mp4',
      woff2: 'font/woff2', woff: 'font/woff', css: 'text/css', xhtml: 'application/xhtml+xml' }[e] || 'application/octet-stream';
  }
  // chapters are assembled in a document with no window, so their rewritten pictures are never requested by the page
  var inert = document.implementation.createHTMLDocument('');
  function el(name, attrs, text) {
    var n = inert.createElement(name);
    if (attrs) Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (text != null) n.textContent = text;
    return n;
  }

  function loadJSZip() {
    if (window.JSZip) return Promise.resolve(window.JSZip);
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = JSZIP_URL; s.async = true;
      s.onload = function () { window.JSZip ? resolve(window.JSZip) : reject(new Error('the zip library did not load')); };
      s.onerror = function () { reject(new Error('the zip library could not be fetched')); };
      document.head.appendChild(s);
    });
  }

  function fetchBytes(url) {
    return fetch(url).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); });
  }
  // a picture the page can show but fetch() may not reach: redraw it on a canvas
  function imageBytes(url, type) {
    return fetchBytes(url).catch(function () {
      return new Promise(function (resolve, reject) {
        var im = new Image();
        im.onload = function () {
          try {
            var c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
            c.getContext('2d').drawImage(im, 0, 0);
            c.toBlob(function (b) { b ? b.arrayBuffer().then(resolve, reject) : reject(new Error('no picture data')); }, type, 0.9);
          } catch (e) { reject(e); }
        };
        im.onerror = function () { reject(new Error('picture did not load')); };
        im.src = url;
      });
    });
  }

  // one screen mock-up as a standalone SVG: a line of text for each row, highlights as tspans
  function screenSvg(pre) {
    var lines = [[]];
    (function walk(node, cls) {
      Array.prototype.forEach.call(node.childNodes, function (n) {
        if (n.nodeType === 3) {
          n.nodeValue.replace(/\t/g, '  ').split('\n').forEach(function (piece, i) {
            if (i > 0) lines.push([]);
            if (piece) lines[lines.length - 1].push({ t: piece, c: cls });
          });
        } else if (n.nodeType === 1) {
          walk(n, n.classList.contains('h') ? 'h' : n.classList.contains('s') ? 's' : cls);
        }
      });
    })(pre, '');
    while (lines.length > 1 && !lines[lines.length - 1].length) lines.pop();
    var fs = 14, cw = 8.43, lh = 21, padX = 16, padY = 14;
    var cols = 1;
    var widths = lines.map(function (segs) { var n = 0; segs.forEach(function (s) { n += Array.from(s.t).length; }); if (n > cols) cols = n; return n; });
    var w = Math.ceil(cols * cw + padX * 2), h = lines.length * lh + padY * 2;
    var out = '<?xml version="1.0" encoding="utf-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '">\n' +
      '<rect width="' + w + '" height="' + h + '" rx="6" fill="' + C.term + '"/>\n' +
      '<g font-family=\'' + MONO + '\' font-size="' + fs + '" fill="' + C['term-ink'] + '">\n';
    lines.forEach(function (segs, i) {
      if (!segs.length) return;
      var y = padY + i * lh + 15;
      // textLength pins each row to its column width whichever monospace face the reader has
      out += '<text x="' + padX + '" y="' + y + '" xml:space="preserve" textLength="' + (widths[i] * cw).toFixed(1) + '" lengthAdjust="spacing">';
      segs.forEach(function (s) {
        if (s.c === 'h') out += '<tspan fill="' + C['term-hi'] + '" font-weight="600">' + esc(s.t) + '</tspan>';
        else if (s.c === 's') out += '<tspan fill="' + C['term-sig'] + '">' + esc(s.t) + '</tspan>';
        else out += esc(s.t);
      });
      out += '</text>\n';
    });
    return out + '</g>\n</svg>\n';
  }

  function explicitSvg(svg) {
    var all = [svg].concat(Array.prototype.slice.call(svg.querySelectorAll('*')));
    all.forEach(function (node) {
      (node.getAttribute('class') || '').split(/\s+/).forEach(function (cl) {
        var rule = SVG_CLASS[cl];
        if (rule) Object.keys(rule).forEach(function (k) { if (!node.hasAttribute(k)) node.setAttribute(k, rule[k]); });
      });
      Array.prototype.slice.call(node.attributes).forEach(function (a) {
        if (a.value.indexOf('var(--') >= 0) node.setAttribute(a.name, a.value.replace(/var\(--([a-z0-9-]+)\)/g, function (m, k) { return C[k] || C.ink; }));
      });
    });
  }

  function retag(node, name) {
    var n = inert.createElement(name);
    Array.prototype.slice.call(node.attributes).forEach(function (a) { n.setAttribute(a.name, a.value); });
    while (node.firstChild) n.appendChild(node.firstChild);
    node.parentNode.replaceChild(n, node);
    return n;
  }

  var EPUB_NS = 'http://www.idpf.org/2007/ops';
  // builds a strict XHTML file around a node; typed is a list of [selector, epub:type] to mark
  function xhtmlDoc(title, bodyNode, bodyType, typed) {
    var doc = document.implementation.createDocument(XHTML, 'html', null);
    var root = doc.documentElement;
    root.setAttributeNS('http://www.w3.org/2000/xmlns/', 'xmlns:epub', EPUB_NS);
    root.setAttribute('lang', 'en-GB');
    root.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:lang', 'en-GB');
    var head = doc.createElementNS(XHTML, 'head');
    var meta = doc.createElementNS(XHTML, 'meta'); meta.setAttribute('charset', 'utf-8'); head.appendChild(meta);
    var t = doc.createElementNS(XHTML, 'title'); t.textContent = title; head.appendChild(t);
    var link = doc.createElementNS(XHTML, 'link'); link.setAttribute('rel', 'stylesheet'); link.setAttribute('type', 'text/css'); link.setAttribute('href', 'book.css'); head.appendChild(link);
    root.appendChild(head);
    var body = doc.createElementNS(XHTML, 'body');
    if (bodyType) body.setAttributeNS(EPUB_NS, 'epub:type', bodyType);
    body.appendChild(doc.importNode(bodyNode, true));
    root.appendChild(body);
    (typed || []).forEach(function (pair) {
      Array.prototype.forEach.call(body.querySelectorAll(pair[0]), function (n) { n.setAttributeNS(EPUB_NS, 'epub:type', pair[1]); });
    });
    Array.prototype.forEach.call(body.querySelectorAll('[data-mark]'), function (n) { n.removeAttribute('data-mark'); });
    return '<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n' + new XMLSerializer().serializeToString(doc) + '\n';
  }

  function drawCover(dateText) {
    var W = 1400, H = 2100;
    var fonts = document.fonts && document.fonts.load
      ? Promise.all([document.fonts.load('900 300px "Big Shoulders Display"'), document.fonts.load('700 120px "Big Shoulders Display"'), document.fonts.load('600 40px "IBM Plex Mono"'), document.fonts.load('400 40px "IBM Plex Mono"')]).catch(function () {})
      : Promise.resolve();
    return fonts.then(function () {
      var c = document.createElement('canvas'); c.width = W; c.height = H;
      var g = c.getContext('2d');
      g.fillStyle = C.enamel; g.fillRect(0, 0, W, H);
      g.strokeStyle = C['enamel-ink']; g.lineWidth = 10;
      g.beginPath();
      if (g.roundRect) g.roundRect(90, 90, W - 180, H - 180, 44); else g.rect(90, 90, W - 180, H - 180);
      g.stroke();
      g.fillStyle = C['enamel-dim']; g.font = '600 40px "IBM Plex Mono", Menlo, monospace'; g.textBaseline = 'alphabetic';
      g.fillText('DESIGN BOOK · SECOND VOLUME', 170, 250);
      var face = '"Big Shoulders Display", "Arial Narrow", Impact, sans-serif';
      g.fillStyle = C['enamel-ink']; g.font = '900 400px ' + face;
      // fit the title inside the plate whichever face the canvas ends up with
      var big = Math.floor(400 * Math.min(1.1, (W - 360) / g.measureText('WORKS').width));
      g.font = '900 ' + big + 'px ' + face;
      g.fillText('THE', 165, 1350 - Math.round(big * 0.86)); g.fillText('WORKS', 165, 1350);
      g.fillStyle = C.lamp; g.fillRect(170, 1440, 300, 14);
      g.fillStyle = C['enamel-ink']; g.font = '700 120px "Big Shoulders Display", "Arial Narrow", Impact, sans-serif';
      g.fillText('DESIGN BOOK', 170, 1620);
      g.fillStyle = C['enamel-dim']; g.font = '400 44px "IBM Plex Mono", Menlo, monospace';
      g.fillText(dateText, 170, 1900);
      return new Promise(function (resolve, reject) {
        c.toBlob(function (b) { b ? b.arrayBuffer().then(resolve, reject) : reject(new Error('the cover could not be drawn')); }, 'image/jpeg', 0.9);
      });
    });
  }

  function epubCss(fonts) {
    var mono = '"IBM Plex Mono", Menlo, monospace';
    var css = '';
    fonts.forEach(function (f) {
      css += '@font-face{font-family:"' + f.family + '";font-weight:' + f.weight + ';font-style:' + f.style + ';src:url(fonts/' + f.file + ') format("woff2")}\n';
    });
    // no background and no text colour on body: the reader's themes, night included, set those
    css += [
      'body{font-family:"IBM Plex Sans","Helvetica Neue",Arial,sans-serif;line-height:1.5}',
      'h1,h2{font-family:' + DISPLAY + ';text-transform:uppercase;line-height:1.02;page-break-after:avoid;break-after:avoid}',
      'h1{font-weight:900;font-size:2.5em;margin:0 0 .5em}',
      'h2{font-weight:700;font-size:1.5em;letter-spacing:.03em;margin:1.6em 0 .5em;padding-top:.45em;border-top:3px solid}',
      'h3{font-family:' + mono + ';font-weight:600;font-size:.84em;letter-spacing:.08em;text-transform:uppercase;margin:1.4em 0 .4em;page-break-after:avoid;break-after:avoid}',
      'p{margin:0 0 .8em}',
      'ul,ol{margin:0 0 .8em;padding-left:1.3em}',
      'li{margin:0 0 .3em}',
      'strong{font-weight:600}',
      'code{font-family:' + mono + ';font-size:.88em}',
      '.lede{font-size:1.12em}',
      '.note{background:' + C.panel + ';color:' + C['ink-2'] + ';border-left:4px solid ' + C.lamp + ';padding:.5em .8em;font-size:.93em}',
      '.note a,.tbl a{color:' + C.signal + '}',
      '.tbl{background:' + C.panel + ';color:' + C.ink + ';border:1.5px solid ' + C.ink + ';border-radius:4px;margin:1em 0}',
      'table{border-collapse:collapse;width:100%;font-size:.8em;line-height:1.4}',
      'th,td{text-align:left;vertical-align:top;padding:.4em .5em;border-bottom:1px solid ' + C.rule + '}',
      'th{font-family:' + mono + ';font-size:.85em;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:' + C['ink-2'] + ';border-bottom:1.5px solid ' + C.ink + '}',
      'tr{page-break-inside:avoid;break-inside:avoid}',
      'td:first-child{font-weight:600}',
      '.meas,.est,.tag-model,.tag-played,.tag-mine,.tag-theirs,.tag-new,.tag-cut{font-family:' + mono + ';font-size:.66em;font-weight:600;letter-spacing:.05em;text-transform:uppercase;border-radius:3px;padding:.05em .32em;white-space:nowrap;border:1px solid ' + C.rule + '}',
      '.meas{background:' + C.ink + ';color:' + C.paper + '}',
      '.tag-played{background:' + C.enamel + ';color:' + C['enamel-ink'] + '}',
      '.tag-model{background:' + C.panel + ';color:' + C.ink + ';border-color:' + C.ink + '}',
      '.est{background:' + C.panel + ';color:' + C.signal + ';border:1px dashed ' + C.signal + '}',
      '.tag-mine{background:' + C.lamp + ';color:' + C['lamp-ink'] + '}',
      '.tag-theirs{background:' + C.panel + ';color:' + C['ink-2'] + ';border-color:' + C['ink-2'] + '}',
      '.tag-new{background:' + C.signal + ';color:' + C.paper + '}',
      '.tag-cut{background:' + C.panel + ';color:' + C.signal + ';border-color:' + C.signal + ';text-decoration:line-through}',
      'video,img{max-width:100%;height:auto}',
      'figure{margin:1.2em 0;page-break-inside:avoid;break-inside:avoid;background:' + C.panel + ';color:' + C.ink + ';border:1.5px solid ' + C.ink + ';border-radius:5px;overflow:hidden}',
      'figure img,figure video{display:block;margin:0 auto}',
      'figcaption{font-family:' + mono + ';font-size:.72em;color:' + C['ink-2'] + ';padding:.5em .7em;border-top:1px solid ' + C.rule + '}',
      'figure.screen{background:' + C.term + ';border-color:' + C.term + '}',
      'figure.screen img{margin:0}',
      '.mock{background:' + C.panel + ';color:' + C.ink + ';border:1.5px solid ' + C.ink + ';border-radius:5px;margin:1.2em 0;page-break-inside:avoid;break-inside:avoid}',
      '.mock svg{display:block;width:100%;height:auto}',
      '.mock .cap{font-family:' + mono + ';font-size:.72em;letter-spacing:.05em;text-transform:uppercase;color:' + C['ink-2'] + ';padding:.5em .7em;margin:0;border-top:1px solid ' + C.rule + '}',
      '.cover{margin:0;padding:0;text-align:center}',
      '.cover img{max-width:100%;max-height:100%}',
      // glossary terms read as text with a dotted rule under them, in the reader's own colour
      'a.gl{color:inherit;text-decoration:underline;text-decoration-style:dotted}',
      '.gl-az{font-family:' + mono + ';font-weight:600;margin:0 0 1em}',
      '.gl-az a,.gl-az span{display:inline-block;min-width:1.6em;text-align:center}',
      '.gl-entry{margin:0 0 1.1em;padding-left:.7em;border-left:3px solid ' + C.rule + '}',
      '.gl-head{margin:0 0 .2em}',
      'dfn{font-style:normal;font-family:' + DISPLAY + ';font-weight:700;font-size:1.15em;letter-spacing:.03em;text-transform:uppercase}',
      '.gl-def p{margin:0 0 .5em}',
      '.gl-used{font-family:' + mono + ';font-size:.75em}',
      'nav ol{list-style:none;padding-left:0}',
      'nav ol ol{padding-left:1.2em;font-size:.92em}'
    ].join('\n') + '\n';
    return css;
  }

  async function build() {
    var now = new Date();
    var day = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
    var modified = now.toISOString().replace(/\.\d+Z$/, 'Z');
    var longDate = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

    say('Fetching the zip library');
    var JSZip = await loadJSZip();

    var files = [];          // {path, data, media:boolean}
    var manifest = [];       // {id, href, type, props}
    var wanted = {};         // packed name -> promise of true/false
    var missing = [];
    function want(name, url, kind) {
      if (kind === 'video' && lean) return Promise.resolve(false);
      if (!wanted[name]) {
        var get = kind === 'image' ? imageBytes(url, mediaType(name)) : fetchBytes(url);
        wanted[name] = get.then(function (buf) {
          var dir = kind === 'font' ? 'fonts/' : 'media/';
          files.push({ path: 'OEBPS/' + dir + name, data: buf, media: true });
          manifest.push({ id: 'm-' + name.replace(/[^A-Za-z0-9]+/g, '-'), href: dir + name, type: mediaType(name) });
          return true;
        }).catch(function () { missing.push(name); return false; });
      }
      return wanted[name];
    }

    var sections = Array.prototype.slice.call(document.querySelectorAll('section.part'));
    var chapterOf = {};
    sections.forEach(function (s, i) { chapterOf[s.id] = 'part-' + pad(i + 1) + '-' + s.id.replace(/[^A-Za-z0-9-]+/g, '-') + '.xhtml'; });

    var chapters = [];
    var screens = 0;
    for (var i = 0; i < sections.length; i++) {
      var sec = sections[i];
      var file = chapterOf[sec.id];
      say('Setting part ' + (i + 1) + ' of ' + sections.length);
      var src = sec.querySelector('.wrap') || sec;
      var box = inert.createElement('section');
      box.className = 'part';
      Array.prototype.forEach.call(src.childNodes, function (n) { box.appendChild(inert.importNode(n, true)); });
      Array.prototype.forEach.call(box.querySelectorAll('script,style,button,[data-page-only]'), function (n) { n.parentNode.removeChild(n); });

      // glossary terms: what the page's script added to them stays on the page. In the book a term is a
      // note reference (Apple Books shows its target as a pop-up) and, for assistive technology, a glossref.
      var isGlossary = sec.id === 'glossary';
      Array.prototype.forEach.call(box.querySelectorAll('a.gl'), function (a) {
        ['aria-describedby', 'data-g', 'data-manual'].forEach(function (k) { a.removeAttribute(k); });
        a.setAttribute('role', 'doc-glossref');
      });
      Array.prototype.forEach.call(box.querySelectorAll('.gl-entry'), function (n) { n.removeAttribute('data-entry'); n.classList.remove('gl-flash'); });
      Array.prototype.forEach.call(box.querySelectorAll('.gl-def[id]'), function (n) { n.removeAttribute('id'); });
      Array.prototype.forEach.call(box.querySelectorAll('[data-nogloss]'), function (n) { n.removeAttribute('data-nogloss'); });
      if (isGlossary) box.setAttribute('role', 'doc-glossary');

      // screen mock-ups become pictures
      Array.prototype.forEach.call(box.querySelectorAll('pre.term'), function (pre) {
        screens++;
        var name = 'screen-' + pad(i + 1) + '-' + pad(screens) + '.svg';
        files.push({ path: 'OEBPS/media/' + name, data: screenSvg(pre), media: false });
        manifest.push({ id: 'scr-' + pad(i + 1) + '-' + screens, href: 'media/' + name, type: 'image/svg+xml' });
        var text = pre.textContent.replace(/\s+/g, ' ').trim();
        var fig = el('figure', { 'class': 'screen' });
        fig.appendChild(el('img', { src: 'media/' + name, alt: 'Screen mock-up, as text: ' + (text.length > 900 ? text.slice(0, 900) + ' (continues)' : text) }));
        pre.parentNode.replaceChild(fig, pre);
      });

      // pictures and clips
      var jobs = [];
      Array.prototype.forEach.call(box.querySelectorAll('img:not([src^="media/"])'), function (img) {
        var live = img.getAttribute('src');
        var name = safeName(img.getAttribute('data-name') || live);
        var url = new URL(live, document.baseURI).href;
        img.removeAttribute('loading'); img.removeAttribute('data-name'); img.removeAttribute('srcset');
        img.setAttribute('src', 'media/' + name);
        if (!img.hasAttribute('alt')) img.setAttribute('alt', '');
        jobs.push(want(name, url, 'image').then(function (ok) { if (!ok && img.parentNode) img.parentNode.removeChild(img); }));
      });
      Array.prototype.forEach.call(box.querySelectorAll('video'), function (v) {
        var source = v.querySelector('source');
        var live = (source && source.getAttribute('src')) || v.getAttribute('src') || '';
        var name = safeName(v.getAttribute('data-name') || live);
        var poster = v.getAttribute('poster');
        var posterName = poster ? safeName(v.getAttribute('data-poster-name') || poster) : '';
        var label = v.getAttribute('aria-label') || name;
        var nv = el('video', { controls: 'controls', playsinline: 'playsinline' });
        if (posterName) nv.setAttribute('poster', 'media/' + posterName);
        nv.setAttribute('aria-label', label);
        nv.appendChild(el('source', { src: 'media/' + name, type: 'video/mp4' }));
        nv.appendChild(el('p', null, 'This reader cannot play the clip ' + name + '. ' + label));
        v.parentNode.replaceChild(nv, v);
        var gotPoster = posterName ? want(posterName, new URL(poster, document.baseURI).href, 'image') : Promise.resolve(false);
        jobs.push(Promise.all([want(name, new URL(live, document.baseURI).href, 'video'), gotPoster]).then(function (ok) {
          if (ok[0]) { if (!ok[1]) nv.removeAttribute('poster'); return; }
          // no clip: leave the poster as a still, or a line saying what is missing
          var rep = ok[1] ? el('img', { src: 'media/' + posterName, alt: 'A still from the clip, which is not in this copy. ' + label })
            : el('p', null, 'The clip ' + name + ' is not in this copy. ' + label);
          nv.parentNode.replaceChild(rep, nv);
        }));
      });
      await Promise.all(jobs);

      // wireframes keep their drawing, with colours written out
      var svgs = box.querySelectorAll('svg');
      Array.prototype.forEach.call(svgs, explicitSvg);

      // headings step up one level: the part title is the chapter's h1
      Array.prototype.forEach.call(box.querySelectorAll('h2'), function (h) { retag(h, 'h1'); });
      Array.prototype.forEach.call(box.querySelectorAll('h3'), function (h) { retag(h, 'h2'); });
      Array.prototype.forEach.call(box.querySelectorAll('h4'), function (h) { retag(h, 'h3'); });

      // ids unique within the chapter
      var seen = {};
      Array.prototype.forEach.call(box.querySelectorAll('[id]'), function (node) {
        var base = fixId(node.id), id = base, n = 1;
        while (seen[id]) { n++; id = base + '-' + n; }
        seen[id] = true; if (id !== node.id) node.id = id;
      });

      // links inside the book point at chapter files
      Array.prototype.forEach.call(box.querySelectorAll('a[href^="#"]'), function (a) {
        var id = decodeURIComponent(a.getAttribute('href').slice(1));
        var href = null;
        if (chapterOf[id]) href = chapterOf[id];
        else {
          var t = id ? document.getElementById(id) : null;
          var holder = t && t.closest ? t.closest('section.part') : null;
          if (holder && chapterOf[holder.id]) href = chapterOf[holder.id] + '#' + fixId(id);
        }
        if (href) a.setAttribute('href', href);
        else { while (a.firstChild) a.parentNode.insertBefore(a.firstChild, a); a.parentNode.removeChild(a); }
      });
      Array.prototype.forEach.call(box.querySelectorAll('[hidden]'), function (node) { node.removeAttribute('hidden'); });

      var h1 = box.querySelector('h1');
      var title = sec.getAttribute('data-title') || (h1 ? h1.textContent.trim() : sec.id);
      var heads = Array.prototype.map.call(box.querySelectorAll('h2[id]'), function (h) { return { id: h.id, text: h.textContent.replace(/\s+/g, ' ').trim() }; });
      // the glossary chapter stays readable as a chapter: its entries are divs, which Apple Books leaves
      // on the page, where an aside marked as a footnote would be hidden
      var typed = [['a.gl', 'noteref']];
      if (isGlossary) typed = typed.concat([['section.part', 'glossary'], ['.gl-note', 'footnote'], ['dfn', 'glossterm'], ['.gl-def', 'glossdef']]);
      files.push({ path: 'OEBPS/' + file, data: xhtmlDoc(title, box, isGlossary ? 'backmatter' : 'bodymatter chapter', typed), media: false });
      manifest.push({ id: 'ch-' + pad(i + 1), href: file, type: 'application/xhtml+xml', props: svgs.length ? 'svg' : '', spine: true });
      chapters.push({ file: file, title: title, heads: heads, glossary: isGlossary });
    }

    say('Packing the fonts');
    var fontList = [];
    try { fontList = (JSON.parse(document.getElementById('epub-assets').textContent).fonts) || []; } catch (e) { fontList = []; }
    var packedFonts = [];
    await Promise.all(fontList.map(function (f) {
      return want(f.file, new URL(f.url, document.baseURI).href, 'font').then(function (ok) { if (ok) packedFonts.push(f); });
    }));
    packedFonts.sort(function (a, b) { return fontList.indexOf(a) - fontList.indexOf(b); });

    say('Drawing the cover');
    var cover = await drawCover(longDate);
    files.push({ path: 'OEBPS/media/cover.jpg', data: cover, media: true });

    var coverPage = el('div', { 'class': 'cover' });
    coverPage.appendChild(el('img', { src: 'media/cover.jpg', alt: 'Cover: an enamel green plate reading The Works, design book, ' + longDate }));

    function linkItem(href, text) { var li = el('li'); li.appendChild(el('a', { href: href }, text)); return li; }
    var navBox = el('div');
    var toc = el('nav', { id: 'toc', role: 'doc-toc' });
    toc.appendChild(el('h1', null, 'Contents'));
    var list = el('ol');
    chapters.forEach(function (c) {
      var li = linkItem(c.file, c.title);
      if (c.heads.length) { var sub = el('ol'); c.heads.forEach(function (h) { sub.appendChild(linkItem(c.file + '#' + h.id, h.text)); }); li.appendChild(sub); }
      list.appendChild(li);
    });
    toc.appendChild(list); navBox.appendChild(toc);
    var marks = el('nav', { id: 'landmarks', hidden: 'hidden' });
    marks.appendChild(el('h2', null, 'Guide'));
    var mlist = el('ol');
    var landmarks = [['cover', 'cover.xhtml', 'Cover'], ['toc', 'nav.xhtml#toc', 'Contents'], ['bodymatter', chapters[0].file, 'Start of the book']];
    var glossaryChapter = chapters.filter(function (c) { return c.glossary; })[0];
    if (glossaryChapter) landmarks.push(['glossary', glossaryChapter.file, 'Glossary']);
    landmarks.forEach(function (m) {
      var li = linkItem(m[1], m[2]); li.firstChild.setAttribute('data-mark', m[0]); mlist.appendChild(li);
    });
    marks.appendChild(mlist); navBox.appendChild(marks);
    var navXml = xhtmlDoc('Contents', navBox, '', [['#toc', 'toc'], ['#landmarks', 'landmarks'],
      ['a[data-mark="cover"]', 'cover'], ['a[data-mark="toc"]', 'toc'], ['a[data-mark="bodymatter"]', 'bodymatter'], ['a[data-mark="glossary"]', 'glossary']]);

    var opf = '<?xml version="1.0" encoding="utf-8"?>\n' +
      '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id" xml:lang="en-GB" prefix="ibooks: http://vocabulary.itunes.apple.com/rdf/ibooks/vocabulary-extensions-1.0/">\n' +
      '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">\n' +
      '<dc:identifier id="pub-id">' + BOOK_ID + '</dc:identifier>\n' +
      '<dc:title>' + esc(TITLE) + '</dc:title>\n' +
      '<dc:language>en-GB</dc:language>\n' +
      '<dc:creator>The Works project</dc:creator>\n' +
      '<dc:date>' + day + '</dc:date>\n' +
      '<meta property="dcterms:modified">' + modified + '</meta>\n' +
      '<meta property="ibooks:specified-fonts">true</meta>\n' +
      '<meta property="schema:accessMode">textual</meta>\n' +
      '<meta property="schema:accessMode">visual</meta>\n' +
      '<meta property="schema:accessModeSufficient">textual,visual</meta>\n' +
      '<meta property="schema:accessibilityFeature">alternativeText</meta>\n' +
      '<meta property="schema:accessibilityFeature">tableOfContents</meta>\n' +
      '<meta property="schema:accessibilityHazard">none</meta>\n' +
      '<meta property="schema:accessibilitySummary">A reflowable book with a table of contents; every picture and screen mock-up has alternative text, and the short silent clips are described in their captions.</meta>\n' +
      '<meta name="cover" content="cover-image"/>\n' +
      '</metadata>\n<manifest>\n' +
      '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>\n' +
      '<item id="css" href="book.css" media-type="text/css"/>\n' +
      '<item id="cover-image" href="media/cover.jpg" media-type="image/jpeg" properties="cover-image"/>\n' +
      '<item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>\n' +
      manifest.map(function (m) { return '<item id="' + esc(m.id) + '" href="' + esc(m.href) + '" media-type="' + m.type + '"' + (m.props ? ' properties="' + m.props + '"' : '') + '/>'; }).join('\n') +
      '\n</manifest>\n<spine>\n<itemref idref="cover"/>\n' +
      manifest.filter(function (m) { return m.spine; }).map(function (m) { return '<itemref idref="' + m.id + '"/>'; }).join('\n') +
      '\n</spine>\n</package>\n';

    say('Zipping');
    var zip = new JSZip();
    var plain = { createFolders: false, compression: 'STORE' };
    var squeezed = { createFolders: false, compression: 'DEFLATE', compressionOptions: { level: 9 } };
    zip.file('mimetype', 'application/epub+zip', plain);
    zip.file('META-INF/container.xml', '<?xml version="1.0" encoding="utf-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">\n<rootfiles>\n<rootfile full-path="OEBPS/package.opf" media-type="application/oebps-package+xml"/>\n</rootfiles>\n</container>\n', squeezed);
    zip.file('OEBPS/package.opf', opf, squeezed);
    zip.file('OEBPS/nav.xhtml', navXml, squeezed);
    zip.file('OEBPS/book.css', epubCss(packedFonts), squeezed);
    zip.file('OEBPS/cover.xhtml', xhtmlDoc(TITLE, coverPage, 'cover'), squeezed);
    files.forEach(function (f) { zip.file(f.path, f.data, f.media ? plain : squeezed); });
    var blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/epub+zip' });
    return { blob: blob, filename: 'The-Works-design-book-' + day + '.epub', missing: missing, parts: chapters.length, lean: lean };
  }

  function saveByLink(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename; a.style.display = 'none';
    document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 60000);
  }

  async function run() {
    if (busy) return;
    busy = true; btn.disabled = true;
    try {
      var book = await build();
      var note = book.filename + ', ' + sizeText(book.blob.size) + ', ' + book.parts + ' parts' +
        (book.lean ? ', without the clips' : '') +
        (book.missing.length ? '. Left out, could not be fetched: ' + book.missing.join(', ') : '');
      say('Asking where to save');
      var downloads = await getDownloads();
      if (!downloads) {
        saveByLink(book.blob, book.filename);
        say('Saved ' + note + '.');
      } else {
        try {
          // the viewer is shown the name and size and may decline; the Blob is handed over as it is
          await downloads.save({ filename: book.filename, data: book.blob });
          say('Saved ' + note + '.');
        } catch (err) {
          var code = (err && err.code) || 'unavailable';
          if (code === 'declined') {
            say('Not saved: the save was declined. Press again for another copy.');
          } else if (code === 'rate_limited') {
            say('Not saved: a save prompt is already open. Wait a moment and press again.');
          } else if (code === 'too_large') {
            if (lean) say('Not saved: at ' + sizeText(book.blob.size) + ' the book is too large for this view even without the clips.');
            else {
              lean = true;
              btn.textContent = 'Export as EPUB without the clips';
              say('Not saved: at ' + sizeText(book.blob.size) + ' the book is too large for this view. Press again for a copy with stills in place of the clips.');
            }
          } else if (code === 'rejected_extension' || code === 'extension_not_enabled') {
            gone = true;
            say('EPUB files cannot be saved from this view.');
          } else if (code === 'bad_request' || code === 'transform_error') {
            say('Not saved: the save was refused as badly formed (' + code + ').');
          } else {
            // unavailable, not_granted, capability_disabled, capability_removed and any code not known here
            gone = true;
            say('This view cannot save files, so the export is switched off here.');
          }
        }
      }
    } catch (e) {
      say('The export failed: ' + ((e && e.message) || e) + '.');
    } finally {
      busy = false; btn.disabled = false;
      if (gone) btn.hidden = true;   // saving cannot work in this view: take the control away, leave the reason
    }
  }
  btn.addEventListener('click', run);
})();
