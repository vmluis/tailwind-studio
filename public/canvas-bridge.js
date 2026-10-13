/**
 * Canvas editor bridge — injected into the editing iframe as an EXTERNAL
 * script (public/canvas-bridge.js). Inline scripts are not executed in
 * srcdoc iframes under the app CSP in WebKit, so the bridge ships as a
 * same-origin file (see docs/architecture/decisions.md ADR-010).
 */

(function () {
  if (window.__twStudioCanvas) return;
  window.__twStudioCanvas = true;

  var state = { hoverId: null, selectedIds: [], editing: false, interact: false, showBoxModel: false };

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

  // ---- canvas element dragging (design mode) ----
  var dragState = null; // { startX, startY, id, active }
  document.addEventListener('pointerdown', function (e) {
    if (state.interact || state.editing) return;
    if (e.button !== 0) return;
    var el2 = closest(e.target);
    var id = el2 ? idOf(el2) : null;
    if (!id) { dragState = null; return; }
    dragState = { startX: e.clientX, startY: e.clientY, id: id, active: false };
  }, true);

  document.addEventListener('pointermove', function (e) {
    if (!dragState || state.interact || state.editing) return;
    if (dragState.active) {
      e.preventDefault(); // suppress text selection while dragging
      // Forward the drop target: the parent cannot see moves inside the
      // iframe, so compute the hovered element here and mirror dndProbe.
      var hover = document.elementFromPoint(e.clientX, e.clientY);
      var hoverEl = closest(hover);
      if (!hoverEl || !hoverEl.getAttribute('data-tw-id')) hoverEl = document.body;
      var rr = hoverEl.getBoundingClientRect();
      var localY = e.clientY - rr.top;
      var position = 'inside';
      if (localY < rr.height * 0.3) position = 'before';
      else if (localY > rr.height * 0.7) position = 'after';
      post({ type: 'dndTarget', target: { id: idOf(hoverEl), position: position,
        rect: { top: rr.top, left: rr.left, width: rr.width, height: rr.height } } });
      return;
    }
    var dx = e.clientX - dragState.startX;
    var dy = e.clientY - dragState.startY;
    if (Math.sqrt(dx * dx + dy * dy) > 6) {
      dragState.active = true;
      // Select the element being dragged for visual feedback.
      post({ type: 'selection', ids: [dragState.id], mode: 'replace' });
      post({ type: 'canvasDragStart', id: dragState.id });
    }
  }, true);

  document.addEventListener('pointerup', function () {
    if (dragState && dragState.active) {
      justDragged = true;
      // Forward the release: the parent cannot see pointerup inside the iframe.
      post({ type: 'canvasDragEnd' });
    }
    dragState = null;
  }, true);

  var justDragged = false;

  // ---- selection ----
  document.addEventListener('click', function (e) {
    if (state.editing) return;
    if (justDragged) { justDragged = false; return; } // click after a drag: no reselect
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

  // ---- hover (+ optional box model) ----
  function boxModelOf(el) {
    try {
      var cs = getComputedStyle(el);
      var r = el.getBoundingClientRect();
      function nums(v) {
        var parts = v.split(' ').map(function (s) { return parseFloat(s) || 0; });
        return {
          top: parts[0],
          right: parts.length > 1 ? parts[1] : parts[0],
          bottom: parts.length > 2 ? parts[2] : parts[0],
          left: parts.length > 3 ? parts[3] : (parts.length > 1 ? parts[1] : parts[0]),
        };
      }
      return {
        rect: { top: r.top, left: r.left, width: r.width, height: r.height },
        margin: nums(cs.margin),
        padding: nums(cs.padding),
      };
    } catch (e) {
      return null;
    }
  }

  document.addEventListener('mousemove', function (e) {
    if (state.editing || state.interact) return;
    var el = closest(e.target);
    var id = el ? idOf(el) : null;
    if (id !== state.hoverId) {
      state.hoverId = id;
      post({ type: 'hover', id: id });
      if (id && el && state.showBoxModel) {
        var bm = boxModelOf(el);
        if (bm) post({ type: 'boxModel', id: id, model: bm });
      }
    }
  }, true);

  document.addEventListener('mouseleave', function () {
    state.hoverId = null;
    post({ type: 'hover', id: null });
    post({ type: 'boxModel', id: null, model: null });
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
    } else if (data.type === 'setBoxModel') {
      state.showBoxModel = !!data.value;
      if (!data.value) post({ type: 'boxModel', id: null, model: null });
    } else if (data.type === 'setInteract') {
      state.interact = !!data.value;
    } else if (data.type === 'dndProbe') {
      var target = document.elementFromPoint(data.x, data.y);
      var el4 = closest(target);
      if (!el4 || !el4.getAttribute('data-tw-id')) {
        // Empty/blank area: fall back to the page body so drops always land.
        el4 = document.body;
      }
      var r = el4.getBoundingClientRect();
      var localY = data.y - r.top;
      var position = 'inside';
      if (localY < r.height * 0.3) position = 'before';
      else if (localY > r.height * 0.7) position = 'after';
      post({ type: 'dndTarget', target: { id: idOf(el4), position: position,
        rect: { top: r.top, left: r.left, width: r.width, height: r.height } } });
    } else if (data.type === 'canvasDragCancel') {
      dragState = null;
    } else if (data.type === 'replayScrollAnimation') {
      var el5 = document.querySelector('[data-tw-id="' + data.id + '"]');
      if (el5) {
        var enc2 = el5.getAttribute('data-tw-scroll-anim');
        if (enc2) {
          el5.classList.remove('animate-[' + enc2 + ']');
          void el5.offsetWidth;
          el5.classList.add('animate-[' + enc2 + ']');
        }
      }
    } else if (data.type === 'replayAnimation') {
      var el = document.querySelector('[data-tw-id="' + data.id + '"]');
      if (el) {
        var cls = el.className || '';
        el.className = cls.replace(/ ?animate-\[[^\]]*\]/, '').replace(/ ?animate-(none|spin|ping|pulse|bounce)\b/, '');
        void el.offsetWidth; // force reflow so the animation restarts
        el.className = cls;
      }
    } else if (data.type === 'getBodyText') {
      post({ type: 'bodyText', text: document.body.innerText });
    }
  });

  // Scroll-triggered animations (IntersectionObserver adds the animate class).
  try {
    var scrollAnims = document.querySelectorAll('[data-tw-scroll-anim]');
    if (scrollAnims.length > 0 && window.IntersectionObserver) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            var enc = entry.target.getAttribute('data-tw-scroll-anim');
            if (enc) entry.target.classList.add('animate-[' + enc + ']');
            io.unobserve(entry.target);
          }
        });
      }, { threshold: 0.15 });
      scrollAnims.forEach(function (el) { io.observe(el); });
    }
  } catch (e) {}

  post({ type: 'ready' });
})();
