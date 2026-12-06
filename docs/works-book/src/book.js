// One part of the book shows at a time. Without this script every part is simply on the page in order,
// every glossary term is a plain link to its entry, and the glossary is a list to read.
(function () {
  var parts = Array.prototype.slice.call(document.querySelectorAll('.part'));
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.tab'));
  var names = parts.map(function (p) { return p.id; });
  var current = null;
  function remember(n) { try { localStorage.setItem('works-book-part', n); } catch (e) {} }
  function recall() { try { return localStorage.getItem('works-book-part'); } catch (e) { return null; } }
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function jump(y) { try { window.scrollTo({ top: y, left: 0, behavior: 'instant' }); } catch (e) { window.scrollTo(0, y); } }
  function show(name, scroll) {
    var target = null;
    if (names.indexOf(name) < 0) {
      // a heading or a glossary entry inside a part: find which part holds it
      var el = name ? document.getElementById(name) : null;
      var holder = el && el.closest ? el.closest('.part') : null;
      if (holder) { target = el; name = holder.id; } else { name = names.indexOf(current) >= 0 ? current : names[0]; }
    }
    current = name;
    parts.forEach(function (p) { p.hidden = p.id !== name; });
    tabs.forEach(function (t) {
      if (t.getAttribute('data-tab') === name) { t.setAttribute('aria-current', 'page'); if (t.scrollIntoView && !t.classList.contains('tab-gl')) t.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
      else t.removeAttribute('aria-current');
    });
    remember(name);
    if (target) {
      var entry = target.closest ? target.closest('.gl-entry') : null;
      if (entry) {
        if (entry.hidden && window.__glFilterClear) window.__glFilterClear();
        entry.classList.remove('gl-flash'); void entry.offsetWidth; entry.classList.add('gl-flash');
        setTimeout(function () { entry.classList.remove('gl-flash'); }, 2400);
      }
      target.scrollIntoView(reduced ? undefined : { behavior: 'smooth', block: 'start' });
    }
    else if (scroll) { var nav = document.querySelector('.tabs'); if (nav) jump(nav.offsetTop); }
  }

  // Back and Forward return the reader to the place they left, at the same scroll position. The page
  // restores that itself because the browser cannot: the part it would scroll in was hidden meanwhile.
  try { if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; } catch (e) {}
  function keepPlace() { try { history.replaceState({ y: window.scrollY, part: current }, '', location.href); } catch (e) {} }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a || e.defaultPrevented || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    keepPlace();
    // the same address again: no hashchange would fire, so go there by hand
    if (a.getAttribute('href') === location.hash) { e.preventDefault(); show(location.hash.slice(1), true); }
  });
  window.addEventListener('hashchange', function () {
    var st = history.state, name = location.hash.slice(1);
    if (st && typeof st.y === 'number') { show(name || st.part || current, false); jump(st.y); }
    else show(name, true);
  });
  var st0 = history.state;
  show(location.hash.slice(1) || (st0 && st0.part) || recall() || names[0], false);
  if (st0 && typeof st0.y === 'number') jump(st0.y);

  glossary();

  // ------------------------------------------------------------------ the glossary
  // A term in the text is a link to its entry. Hovering on it (or focusing it from the keyboard, or a
  // first tap on a touch screen) opens a small card with the entry's first paragraph, read from the
  // Glossary part itself so each definition is on the page once. The link's accessible description is
  // that same paragraph, by aria-describedby.
  function glossary() {
    var gl = document.getElementById('glossary');
    if (!gl) return;
    var terms = document.querySelectorAll('a.gl[data-g]');
    for (var i = 0; i < terms.length; i++) {
      var id = terms[i].getAttribute('data-g');
      if (document.getElementById(id + '-def')) terms[i].setAttribute('aria-describedby', id + '-def');
    }
    filter(gl);

    var card = null, head = null, body = null, go = null, owner = null;
    var openTimer = 0, closeTimer = 0, openedAt = 0, openedTime = 0, openedStart = 0, lastPointer = 'mouse';
    function termOf(node) {
      var a = node && node.closest ? node.closest('a.gl[data-g]') : null;
      return a && !(card && card.contains(a)) ? a : null;
    }
    function make() {
      card = document.createElement('div');
      card.className = 'gl-card'; card.id = 'gl-card'; card.hidden = true;
      card.setAttribute('data-page-only', ''); card.setAttribute('data-nogloss', '');
      card.setAttribute('role', 'note'); card.setAttribute('aria-label', 'Glossary');
      head = document.createElement('p'); head.className = 'gl-card-head';
      body = document.createElement('div'); body.className = 'gl-card-def';
      var foot = document.createElement('p'); foot.className = 'gl-card-foot';
      go = document.createElement('a'); go.className = 'gl-card-go'; go.textContent = 'Glossary';
      foot.appendChild(go);
      card.appendChild(head); card.appendChild(body); card.appendChild(foot);
      document.body.appendChild(card);
      card.addEventListener('pointerenter', function () { clearTimeout(closeTimer); });
      card.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') later(close, 250); });
      card.addEventListener('focusout', function (e) { if (!card.contains(e.relatedTarget) && e.relatedTarget !== owner) later(close, 0); });
    }
    function later(fn, ms) { clearTimeout(closeTimer); closeTimer = setTimeout(fn, ms); }
    function open(a) {
      clearTimeout(openTimer); clearTimeout(closeTimer);
      var id = a.getAttribute('data-g'), note = document.getElementById(id), def = document.getElementById(id + '-def');
      if (!note || !def) return;
      if (!card) make();
      if (owner !== a) {
        var dfn = note.querySelector('dfn');
        head.textContent = dfn ? dfn.textContent : a.textContent;
        while (body.firstChild) body.removeChild(body.firstChild);
        var copy = def.cloneNode(true);
        Array.prototype.forEach.call(copy.querySelectorAll('[id]'), function (n) { n.removeAttribute('id'); });
        Array.prototype.forEach.call(copy.querySelectorAll('[aria-describedby]'), function (n) { n.removeAttribute('aria-describedby'); });
        while (copy.firstChild) body.appendChild(copy.firstChild);
        go.setAttribute('href', '#' + id);
        go.setAttribute('aria-label', 'The entry for ' + head.textContent + ' in the Glossary');
      }
      owner = a;
      card.hidden = false;
      place(a);
      openedAt = window.scrollY; openedTime = openedStart = Date.now();
    }
    function close() {
      clearTimeout(openTimer); clearTimeout(closeTimer);
      if (card) card.hidden = true;
      owner = null;
    }
    function place(a) {
      var rects = a.getClientRects(), r = rects[0] || a.getBoundingClientRect();
      var vw = document.documentElement.clientWidth, vh = window.innerHeight;
      var w = Math.min(360, vw - 32);
      card.style.width = w + 'px'; card.style.left = '0px'; card.style.top = '0px';
      var h = card.offsetHeight;
      var left = Math.max(16, Math.min(r.left, vw - w - 16));
      var top = r.bottom + 8;
      if (top + h > vh - 8 && r.top - h - 8 >= 8) top = r.top - h - 8;
      card.style.left = (left + window.scrollX) + 'px';
      card.style.top = (top + window.scrollY) + 'px';
    }

    document.addEventListener('pointerdown', function (e) {
      lastPointer = e.pointerType || 'mouse';
      if (card && !card.hidden && !card.contains(e.target) && termOf(e.target) !== owner) close();
    }, true);
    document.addEventListener('pointerover', function (e) {
      if (e.pointerType !== 'mouse') return;
      var a = termOf(e.target);
      if (a) {
        clearTimeout(closeTimer);
        if (a !== owner) { clearTimeout(openTimer); openTimer = setTimeout(function () { open(a); }, 150); }
      }
    });
    document.addEventListener('pointerout', function (e) {
      if (e.pointerType !== 'mouse') return;
      var a = termOf(e.target);
      if (!a || a.contains(e.relatedTarget)) return;
      clearTimeout(openTimer);
      if (owner && !(card && card.contains(e.relatedTarget))) later(close, 250);
    });
    document.addEventListener('focusin', function (e) {
      var a = termOf(e.target);
      if (!a) return;
      var keyboard = true;
      try { keyboard = a.matches(':focus-visible'); } catch (err) {}
      if (keyboard) open(a);
    });
    document.addEventListener('focusout', function (e) {
      var a = termOf(e.target);
      if (a && a === owner && !(card && card.contains(e.relatedTarget))) later(close, 0);
    });
    document.addEventListener('click', function (e) {
      var a = termOf(e.target);
      if (!a) { if (card && card.contains(e.target) && e.target.closest('a')) close(); return; }
      var kind = e.pointerType || (e.detail === 0 ? '' : lastPointer);
      // on a touch screen the first tap shows the card and a second tap, or the card's link, goes on
      if (kind === 'touch' && owner !== a) { e.preventDefault(); e.stopImmediatePropagation(); open(a); return; }
      close();
    }, true);
    document.addEventListener('keydown', function (e) {
      if ((e.key === 'Escape' || e.key === 'Esc') && card && !card.hidden) {
        var back = owner; close();
        if (back && document.activeElement && card.contains(document.activeElement)) back.focus();
      }
    });
    // scrolling more than a little closes the card; a scroll that follows the opening itself (the page
    // bringing a focused term into view, or a smooth scroll still running) only moves the mark
    window.addEventListener('scroll', function () {
      if (!owner) return;
      var now = Date.now();
      if (now - openedTime < 400 && now - openedStart < 1200) { openedAt = window.scrollY; openedTime = now; return; }
      if (Math.abs(window.scrollY - openedAt) > 48) close();
    }, { passive: true });
    window.addEventListener('resize', function () { if (owner) close(); });
    window.addEventListener('hashchange', close);
  }

  // a box above the entries that narrows them as you type; without the script every entry shows
  function filter(gl) {
    var entries = Array.prototype.slice.call(gl.querySelectorAll('.gl-entry'));
    if (!entries.length) return;
    var heads = Array.prototype.slice.call(gl.querySelectorAll('.wrap > h3'));
    var text = entries.map(function (e) { var d = e.querySelector('dfn'); return { head: (d ? d.textContent : '').toLowerCase(), all: e.textContent.toLowerCase() }; });
    var box = document.createElement('div');
    box.className = 'gl-filter'; box.setAttribute('data-page-only', ''); box.setAttribute('data-nogloss', '');
    var label = document.createElement('label'); label.setAttribute('for', 'gl-filter-input'); label.textContent = 'Find a term';
    var input = document.createElement('input');
    input.type = 'search'; input.id = 'gl-filter-input'; input.autocomplete = 'off'; input.spellcheck = false;
    var count = document.createElement('span'); count.className = 'gl-count'; count.setAttribute('role', 'status');
    count.textContent = entries.length + ' entries';
    box.appendChild(label); box.appendChild(input); box.appendChild(count);
    var after = gl.querySelector('.gl-az') || gl.querySelector('.lede') || gl.querySelector('h2');
    var wrap = gl.querySelector('.wrap') || gl;
    if (after) after.parentNode.insertBefore(box, after.nextSibling); else wrap.insertBefore(box, wrap.firstChild);
    function apply() {
      var q = input.value.trim().toLowerCase(), shown = 0;
      entries.forEach(function (e, i) {
        var hit = !q || text[i].all.indexOf(q) >= 0;
        e.hidden = !hit; if (hit) shown++;
      });
      // a group heading with nothing left under it goes too
      heads.forEach(function (h) {
        var n = h.nextElementSibling, any = false, has = false;
        while (n && n.tagName !== 'H3') { if (n.classList.contains('gl-entry')) { has = true; if (!n.hidden) any = true; } n = n.nextElementSibling; }
        h.hidden = !!q && has && !any;
      });
      count.textContent = q ? shown + ' of ' + entries.length + ' entries' : entries.length + ' entries';
    }
    input.addEventListener('input', apply);
    input.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      // Enter goes to the best match: a headword that starts with what was typed, else the first shown
      var q = input.value.trim().toLowerCase(); if (!q) return;
      var best = -1;
      text.forEach(function (t, i) { if (best < 0 && t.head.indexOf(q) === 0) best = i; });
      if (best < 0) entries.some(function (e, i) { if (!e.hidden) { best = i; return true; } return false; });
      if (best >= 0) { var note = entries[best].querySelector('.gl-note'); if (note) location.hash = note.id; }
    });
    window.__glFilterClear = function () { input.value = ''; apply(); };
  }
})();
