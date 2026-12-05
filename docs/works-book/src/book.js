// One part of the book shows at a time. Without this script every part is simply on the page in order.
(function () {
  var parts = Array.prototype.slice.call(document.querySelectorAll('.part'));
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.tab'));
  var names = parts.map(function (p) { return p.id; });
  function remember(n) { try { localStorage.setItem('works-book-part', n); } catch (e) {} }
  function recall() { try { return localStorage.getItem('works-book-part'); } catch (e) { return null; } }
  function show(name, scroll) {
    var target = null;
    if (names.indexOf(name) < 0) {
      // a heading inside a part: find which part holds it
      var el = name ? document.getElementById(name) : null;
      var holder = el && el.closest ? el.closest('.part') : null;
      if (holder) { target = el; name = holder.id; } else { name = names[0]; }
    }
    parts.forEach(function (p) { p.hidden = p.id !== name; });
    tabs.forEach(function (t) {
      if (t.getAttribute('data-tab') === name) { t.setAttribute('aria-current', 'page'); if (t.scrollIntoView) t.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
      else t.removeAttribute('aria-current');
    });
    remember(name);
    if (target) target.scrollIntoView();
    else if (scroll) { var nav = document.querySelector('.tabs'); if (nav) window.scrollTo(0, nav.offsetTop); }
  }
  window.addEventListener('hashchange', function () { show(location.hash.slice(1), true); });
  show(location.hash.slice(1) || recall() || names[0], false);
})();
