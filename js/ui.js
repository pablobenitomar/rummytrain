(function () {
  'use strict';

  var COLOR_CLASS = { red: 'tile-red', blue: 'tile-blue', yellow: 'tile-yellow', black: 'tile-black' };

  var dom = {};
  var toastTimer = null;
  var drag = null;
  var suppressClickEl = null;
  var confirmCb = null;

  var UI = {
    onBoardTile: function () {},
    onMeldAdd: function () {},
    onMeldLift: function () {},
    onCreate: function () {},
    onSelect: function () {},
    onReorder: function () {},
    onMove: function () {}
  };

  function init() {
    dom.melds = document.getElementById('melds');
    dom.hand = document.getElementById('hand');
    dom.moves = document.getElementById('moves');
    dom.minMoves = document.getElementById('minMoves');
    dom.emptyHint = document.getElementById('emptyHint');
    dom.toast = document.getElementById('toast');
    dom.win = document.getElementById('winOverlay');
    dom.winMoves = document.getElementById('winMoves');
    dom.winMin = document.getElementById('winMin');
    dom.winMinLine = document.getElementById('winMinLine');
    dom.busy = document.getElementById('busy');
    dom.rules = document.getElementById('rulesModal');
    dom.diff = document.getElementById('difficulty');
    dom.newMeld = document.getElementById('btnNewMeld');
    dom.moveLeft = document.getElementById('btnMoveLeft');
    dom.moveRight = document.getElementById('btnMoveRight');
    dom.newMeld.addEventListener('click', function () {
      UI.onCreate();
    });
    dom.moveLeft.addEventListener('click', function () {
      UI.onMove(-1);
    });
    dom.moveRight.addEventListener('click', function () {
      UI.onMove(1);
    });
    dom.confirm = document.getElementById('confirmOverlay');
    dom.confirmText = document.getElementById('confirmText');
    dom.confirmOk = document.getElementById('btnConfirmOk');
    dom.confirmCancel = document.getElementById('btnConfirmCancel');
    dom.confirmOk.addEventListener('click', function () {
      var cb = confirmCb;
      hideConfirm();
      if (cb) cb();
    });
    dom.confirmCancel.addEventListener('click', hideConfirm);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !dom.confirm.classList.contains('hidden')) {
        hideConfirm();
      }
    });
    window.addEventListener('resize', function () {
      fitBoard();
    });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        fitBoard();
      });
    }
  }

  function makeTileEl(tile, extra) {
    extra = extra || {};
    var el = document.createElement('div');
    var cls = 'tile' + (tile.joker ? ' tile-joker' : ' ' + (COLOR_CLASS[tile.color] || 'tile-black'));
    if (extra.board) cls += ' tile-board';
    if (extra.selected) cls += ' tile-selected';
    if (extra.hint) cls += ' tile-hint';
    if (extra.anim) cls += ' tile-pop';
    el.className = cls;
    el.dataset.tile = tile.id;
    if (tile.joker) {
      el.innerHTML = '<span class="joker-mark">★</span>';
    } else {
      el.innerHTML =
        '<span class="tile-corner tc-tl">' + tile.value + '</span>' +
        '<span class="tile-num">' + tile.value + '</span>' +
        '<span class="tile-corner tc-br">' + tile.value + '</span>';
    }
    return el;
  }

  function handLocked(state) {
    return !!state && (state.playing || state.solved);
  }

  function insertionIndexFromPoint(x, y) {
    var children = dom.hand.children;
    if (children.length === 0) return 0;
    var best = 0;
    var bestD = Infinity;
    for (var i = 0; i < children.length; i++) {
      var r = children[i].getBoundingClientRect();
      var cx = r.left + r.width / 2;
      var cy = r.top + r.height / 2;
      var d = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      if (d < bestD) { bestD = d; best = i; }
    }
    var br = children[best].getBoundingClientRect();
    return x < br.left + br.width / 2 ? best : best + 1;
  }

  function moveElToIndex(el, index) {
    var children = dom.hand.children;
    var cur = -1;
    for (var i = 0; i < children.length; i++) if (children[i] === el) { cur = i; break; }
    if (cur < 0) return;
    if (index === cur || index === cur + 1) return;
    var ref = children[index] || null;
    if (ref === el) return;
    dom.hand.insertBefore(el, ref);
  }

  function startHandDrag(el, e) {
    drag = {
      el: el,
      startX: e.clientX,
      startY: e.clientY,
      dragging: false
    };
    if (el.setPointerCapture) {
      try { el.setPointerCapture(e.pointerId); } catch (err) { }
    }
  }

  function handDragMove(e) {
    if (!drag) return;
    var dx = e.clientX - drag.startX;
    var dy = e.clientY - drag.startY;
    if (!drag.dragging) {
      if (dx * dx + dy * dy < 36) return;
      drag.dragging = true;
      suppressClickEl = drag.el;
      drag.el.classList.add('tile-dragging');
      dom.hand.classList.add('hand-dragging');
    }
    moveElToIndex(drag.el, insertionIndexFromPoint(e.clientX, e.clientY));
  }

  function endHandDrag(el) {
    if (!drag || drag.el !== el) return;
    var wasDragging = drag.dragging;
    drag.el.classList.remove('tile-dragging');
    dom.hand.classList.remove('hand-dragging');
    drag = null;
    suppressClickEl = null;
    if (wasDragging) commitReorder();
  }

  function cancelHandDrag(el) {
    if (!drag || drag.el !== el) return;
    drag.el.classList.remove('tile-dragging');
    dom.hand.classList.remove('hand-dragging');
    drag = null;
    suppressClickEl = null;
  }

  function commitReorder() {
    var ids = [];
    var children = dom.hand.children;
    for (var i = 0; i < children.length; i++) {
      var id = Number(children[i].dataset.tile);
      if (!isNaN(id)) ids.push(id);
    }
    UI.onReorder(ids);
  }

  function render(state, opts) {
    opts = opts || {};
    dom.moves.textContent = state.moves;
    dom.minMoves.textContent = state.minMoves;
    renderBoard(state, opts);
    renderHand(state, opts);
    if (state.board.length === 0) dom.emptyHint.classList.add('show');
    else dom.emptyHint.classList.remove('show');
    renderContextActions(state);
    fitBoard();
  }

  function fitBoard() {
    var el = dom.melds;
    var wrap = el ? el.querySelector('.melds-inner') : null;
    if (!wrap) return;
    var style = getComputedStyle(el);
    var availW = el.clientWidth - (parseFloat(style.paddingLeft) + parseFloat(style.paddingRight));
    var availH = el.clientHeight - (parseFloat(style.paddingTop) + parseFloat(style.paddingBottom));
    var minScale = parseFloat(getComputedStyle(el).getPropertyValue('--board-scale-min')) || 0;
    var best = 1;
    for (var i = 0; i < 8; i++) {
      var s = Math.min(1,
        availW / Math.max(wrap.scrollWidth, 1),
        availH / Math.max(wrap.scrollHeight, 1));
      if (s < best) best = s;
      if (best <= minScale) best = minScale;
      el.style.setProperty('--board-scale', String(best));
      if (wrap.scrollWidth <= availW + 0.5 && wrap.scrollHeight <= availH + 0.5) break;
      if (best <= minScale) break;
    }
  }

  function renderContextActions(state) {
    var showCtx = state.selectedId != null && !state.playing && !state.solved;
    if (showCtx) {
      if (dom.newMeld.hidden) {
        dom.newMeld.hidden = false;
        void dom.newMeld.offsetWidth;
      }
      dom.newMeld.classList.add('show');
      dom.moveLeft.hidden = false;
      dom.moveRight.hidden = false;
      var selIdx = -1;
      for (var i = 0; i < state.hand.length; i++) {
        if (state.hand[i].id === state.selectedId) { selIdx = i; break; }
      }
      dom.moveLeft.disabled = selIdx <= 0;
      dom.moveRight.disabled = selIdx < 0 || selIdx >= state.hand.length - 1;
    } else {
      dom.newMeld.hidden = true;
      dom.newMeld.classList.remove('show');
      dom.moveLeft.hidden = true;
      dom.moveRight.hidden = true;
    }
  }

  function renderBoard(state, opts) {
    dom.melds.innerHTML = '';
    var meldsWrap = document.createElement('div');
    meldsWrap.className = 'melds-inner';
    dom.melds.appendChild(meldsWrap);

    state.board.forEach(function (m) {
      var valid = Rules.isValidMeld(m.tiles);
      var row = document.createElement('div');
      row.className = 'meld' + (m.draft ? ' meld-draft' : '') + (valid ? '' : ' meld-invalid') + (opts.hintMeldId === m.id ? ' meld-hint' : '');

      var liftBtn = document.createElement('button');
      liftBtn.className = 'meld-btn meld-lift';
      liftBtn.type = 'button';
      liftBtn.title = 'Levantar todas las fichas';
      liftBtn.textContent = '↑';
      liftBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        UI.onMeldLift(m.id);
      });

      var tilesBox = document.createElement('div');
      tilesBox.className = 'meld-tiles';
      tilesBox.dataset.meld = m.id;
      var hintMeld = opts.hintMeldId === m.id;
      var hintTiles = opts.hintTileIds || [];
      m.tiles.forEach(function (t) {
        var hint = hintMeld && hintTiles.indexOf(t.id) >= 0;
        tilesBox.appendChild(makeTileEl(t, { board: true, hint: hint, anim: opts.animate }));
      });
      tilesBox.addEventListener('click', function (e) {
        e.stopPropagation();
        UI.onMeldAdd(m.id);
      });

      var addBtn = document.createElement('button');
      addBtn.className = 'meld-btn meld-add';
      addBtn.type = 'button';
      addBtn.title = 'Añadir la ficha seleccionada';
      addBtn.textContent = '+';
      addBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        UI.onMeldAdd(m.id);
      });

      row.appendChild(liftBtn);
      row.appendChild(tilesBox);
      row.appendChild(addBtn);
      meldsWrap.appendChild(row);
    });

    var boardTiles = meldsWrap.querySelectorAll('.tile-board');
    for (var i = 0; i < boardTiles.length; i++) {
      (function (tileEl) {
        var meldId = tileEl.parentElement.dataset.meld;
        var tileId = tileEl.dataset.tile;
        if (/^\d+$/.test(meldId)) meldId = Number(meldId);
        tileEl.addEventListener('click', function (e) {
          e.stopPropagation();
          UI.onBoardTile(meldId, Number(tileId));
        });
      })(boardTiles[i]);
    }
  }

  function renderHand(state, opts) {
    dom.hand.innerHTML = '';
    var hintHand = opts.hintHandIds || [];
    var locked = handLocked(state);
    state.hand.forEach(function (t) {
      var selected = t.id === state.selectedId;
      var hint = hintHand.indexOf(t.id) >= 0;
      var el = makeTileEl(t, { selected: selected, hint: hint, anim: opts.animate });
      el.addEventListener('click', function () {
        if (suppressClickEl === el) { suppressClickEl = null; return; }
        UI.onSelect(t.id);
      });
      if (!locked) {
        el.addEventListener('pointerdown', function (e) {
          if (e.button !== 0) return;
          startHandDrag(el, e);
        });
        el.addEventListener('pointermove', handDragMove);
        el.addEventListener('pointerup', function () {
          endHandDrag(el);
        });
        el.addEventListener('pointercancel', function () {
          cancelHandDrag(el);
        });
      }
      dom.hand.appendChild(el);
    });
  }

  function toast(msg, cls) {
    dom.toast.textContent = msg;
    dom.toast.className = 'toast show' + (cls ? ' ' + cls : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      dom.toast.className = 'toast';
    }, 3400);
  }

  function shake() {
    var el = dom.melds;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }

  function showWin(moves, minMoves) {
    dom.winMoves.textContent = moves;
    dom.winMin.textContent = minMoves;
    dom.win.classList.remove('hidden');
  }

  function hideWin() {
    dom.win.classList.add('hidden');
  }

  function showRules(on) {
    dom.rules.classList.toggle('hidden', !on);
  }

  function askConfirm(message, onOk) {
    dom.confirmText.textContent = message;
    confirmCb = onOk || null;
    dom.confirm.classList.remove('hidden');
    dom.confirmCancel.focus();
  }

  function hideConfirm() {
    dom.confirm.classList.add('hidden');
    confirmCb = null;
  }

  function setBusy(on) {
    dom.busy.hidden = !on;
  }

  function setDifficulty(diff) {
    var btns = dom.diff.querySelectorAll('button');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('active', btns[i].dataset.diff === diff);
    }
  }

  var api = {
    init: init,
    render: render,
    toast: toast,
    shake: shake,
    showWin: showWin,
    hideWin: hideWin,
    showRules: showRules,
    askConfirm: askConfirm,
    hideConfirm: hideConfirm,
    setBusy: setBusy,
    setDifficulty: setDifficulty
  };

  for (var k in api) UI[k] = api[k];

  window.UI = UI;
})();