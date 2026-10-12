/**
 * Canvas editor bridge — injected into the editing iframe as an EXTERNAL
 * script (public/canvas-bridge.js). Inline scripts are not executed in
 * srcdoc iframes under the app CSP in WebKit, so the bridge ships as a
 * same-origin file (see docs/architecture/decisions.md ADR-010).
 */

(function () {
  if (window.__twStudioCanvas) return;
  window.__twStudioCanvas = true;
  try { window.parent.postMessage({ type: 'diag', step: 'bridge-start' }, '*'); } catch (e) {}

  var state = { hoverId: null, selectedIds: [], editing: false, interact: false };

  function post(msg) {
    try { window.parent.postMessage(msg, '*'); } catch (e) {}
  }

  function closest(node) {
    while (node && node.nodeType === 3) node = node.parentNode;
    if (!node || node.nodeType !== 1) return null;
    var el = node.closest ? node.closest('[data-tw-id]') : null;
    return el || null;
  }

  function idOf(el) { return el ? el.getAttribute('data-tw-id') : null; }

  // ---- selection ----
  document.addEventListener('click', function (e) {
    if (state.editing) return;
    var el = closest(e.target);
    var id = idOf(el);
    if (!id) { post({ type: 'selection', ids: [], mode: 'replace' }); return; }
    var add = e.shiftKey || e.metaKey || e.ctrlKey;
    if (e.altKey) {
      var parent = el.parentElement ? el.parentElement.closest('[data-tw-id]') : null;
      if (parent) { post({ type: 'selection', ids: [idOf(parent)], mode: 'replace' }); return; }
    }
    if (add) {
      post({ type: 'selection', ids: [id], mode: 'toggle' });
    } else {
      post({ type: 'selection', ids: [id], mode: 'replace' });
    }
  }, true);

  // ---- hover ----
  document.addEventListener('mousemove', function (e) {
    if (state.editing || state.interact) return;
    var id = idOf(closest(e.target));
    if (id !== state.hoverId) {
      state.hoverId = id;
      post({ type: 'hover', id: id });
    }
  }, true);

  document.addEventListener('mouseleave', function () {
    state.hoverId = null;
    post({ type: 'hover', id: null });
  });

  // ---- text editing ----
  document.addEventListener('dblclick', function (e) {
    if (state.interact) return; // preview: allow native text selection
    var el = closest(e.target);
    if (!el) return;
    var id = idOf(el);
    var hasElementChildren = Array.prototype.some.call(el.children, function (c) { return c.nodeType === 1; });
    if (hasElementChildren) {
      post({ type: 'dblclick', id: id });
      return;
    }
    startEditing(el);
  }, true);

  function startEditing(el) {
    state.editing = true;
    el.setAttribute('contenteditable', 'plaintext-only');
    if (!el.hasAttribute('contenteditable')) el.setAttribute('contenteditable', 'true');
    el.focus();
    var range = document.createRange();
    range.selectNodeContents(el);
    var sel = window.getSelection();
    if (sel) { sel.removeAllRanges(); sel.addRange(range); }
    post({ type: 'textEditing', id: idOf(el), active: true });

    function finish(commit) {
      el.removeAttribute('contenteditable');
      state.editing = false;
      var text = el.textContent || '';
      if (commit) post({ type: 'textCommit', id: idOf(el), text: text });
      else post({ type: 'textCancel' });
      el.removeEventListener('blur', onBlur);
      el.removeEventListener('keydown', onKey);
    }
    var onBlur = function () { finish(true); };
    var onKey = function (ev) {
      if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
      else if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); finish(true); }
      ev.stopPropagation();
    };
    el.addEventListener('blur', onBlur);
    el.addEventListener('keydown', onKey);
  }

  // ---- link interception (design mode) ----
  document.addEventListener('click', function (e) {
    if (state.interact) return;
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (a) {
      e.preventDefault();
      e.stopPropagation();
      post({ type: 'linkClicked', href: a.getAttribute('href') || '' });
    }
  }, true);

  // ---- scroll reporting ----
  window.addEventListener('scroll', function () {
    post({ type: 'scrolled' });
  }, true);

  // ---- parent → iframe commands ----
  window.addEventListener('message', function (event) {
    var data = event.data;
    if (!data || typeof data !== 'object') return;

    if (data.type === 'render') {
      state.hoverId = null;
      state.editing = false;
      document.body.innerHTML = data.html;
      post({ type: 'ready' });
    } else if (data.type === 'patchClasses') {
      var el = document.querySelector('[data-tw-id="' + data.id + '"]');
      if (el) el.setAttribute('class', data.classes);
    } else if (data.type === 'patchAttr') {
      var el2 = document.querySelector('[data-tw-id="' + data.id + '"]');
      if (el2) {
        if (data.value === null || data.value === undefined) el2.removeAttribute(data.name);
        else el2.setAttribute(data.name, data.value);
      }
    } else if (data.type === 'patchText') {
      var el3 = document.querySelector('[data-tw-id="' + data.id + '"]');
      if (el3) el3.textContent = data.text;
    } else if (data.type === 'requestRects') {
      var entries = (data.ids || []).map(function (id) {
        var node = document.querySelector('[data-tw-id="' + id + '"]');
        if (!node) return { id: id, rect: null };
        var r = node.getBoundingClientRect();
        return { id: id, rect: { top: r.top, left: r.left, width: r.width, height: r.height } };
      });
      post({ type: 'rects', entries: entries });
    } else if (data.type === 'scrollTo') {
      var node2 = document.querySelector('[data-tw-id="' + data.id + '"]');
      if (node2 && node2.scrollIntoView) node2.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } else if (data.type === 'setHover') {
      state.hoverId = data.id;
    } else if (data.type === 'setInteract') {
      state.interact = !!data.value;
    } else if (data.type === 'dndProbe') {
      var target = document.elementFromPoint(data.x, data.y);
      var el4 = closest(target);
      if (!el4) { post({ type: 'dndTarget', target: null }); return; }
      var r = el4.getBoundingClientRect();
      var localY = data.y - r.top;
      var position = 'inside';
      if (localY < r.height * 0.3) position = 'before';
      else if (localY > r.height * 0.7) position = 'after';
      post({ type: 'dndTarget', target: { id: idOf(el4), position: position,
        rect: { top: r.top, left: r.left, width: r.width, height: r.height } } });
    } else if (data.type === 'getBodyText') {
      post({ type: 'bodyText', text: document.body.innerText });
    }
  });

  function selftest() {
    if (!window.__TWS_SELFTEST__) return;
    try {
      var el2 = document.querySelector('[data-tw-id]');
      if (el2) {
        var id = el2.getAttribute('data-tw-id');
        // Synthetic click through the real handler (capture phase).
        var ev = new MouseEvent('click', { bubbles: true, cancelable: true, view: window });
        el2.dispatchEvent(ev);
        post({ type: 'selftest', step: 'synthetic-click', id: id });
      } else {
        post({ type: 'selftest', step: 'synthetic-click', id: null });
      }
      var probeTarget = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 3);
      post({ type: 'selftest', step: 'probe', hit: probeTarget ? (probeTarget.closest('[data-tw-id]') ? probeTarget.closest('[data-tw-id]').getAttribute('data-tw-id') : 'none') : 'no-hit' });
    } catch (err) {
      post({ type: 'selftest', step: 'error', message: String(err) });
    }
  }

  post({ type: 'ready' });
  setTimeout(selftest, 300);
})();
