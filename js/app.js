(function () {
  'use strict';

  var T = window.Tiles;
  var R = window.Rules;
  var G = window.Generator;
  var UI = window.UI;
  var S = window.Sound;

  var draftSeq = 0;
  var state = null;

  function cloneTiles(arr) {
    return arr.map(T.cloneTile);
  }

  function snapshot() {
    return {
      board: state.board.map(function (m) {
        return { id: m.id, draft: !!m.draft, tiles: cloneTiles(m.tiles) };
      }),
      hand: cloneTiles(state.hand),
      moves: state.moves
    };
  }

  function restore(s) {
    state.board = s.board;
    state.hand = s.hand;
    state.moves = s.moves;
  }

  function findMeld(id) {
    for (var i = 0; i < state.board.length; i++) {
      if (state.board[i].id === id) return state.board[i];
    }
    return null;
  }

  function handIndexOf(id) {
    for (var i = 0; i < state.hand.length; i++) if (state.hand[i].id === id) return i;
    return -1;
  }

  function tileInMeld(meld, id) {
    for (var i = 0; i < meld.tiles.length; i++) if (meld.tiles[i].id === id) return i;
    return -1;
  }

  function findTileAnywhere(id) {
    for (var i = 0; i < state.board.length; i++) {
      var idx = tileInMeld(state.board[i], id);
      if (idx >= 0) return state.board[i].tiles[idx];
    }
    var hi = handIndexOf(id);
    return hi >= 0 ? state.hand[hi] : null;
  }

  function guard(fn) {
    if (!state || state.playing || state.solved) return;
    var prev = snapshot();
    var r = fn();
    if (!r || !r.ok) { UI.shake(); S.play('error'); return; }
    state.history.push(prev);
    state.moves += (r.moves || 1);
    state.selectedId = null;
    UI.render(state);
    if (r.sound) S.play(r.sound);
    if (r.split) UI.toast('El meld se dividió en dos.');
    checkWin();
  }

  function actionLiftTile(meldId, tileId) {
    var m = findMeld(meldId);
    if (!m) return { ok: false };
    var idx = tileInMeld(m, tileId);
    if (idx < 0) return { ok: false };
    var tile = m.tiles[idx];
    var remaining = m.tiles.filter(function (t) { return t.id !== tileId; });
    if (remaining.length === 0) {
      state.board = state.board.filter(function (x) { return x.id !== meldId; });
      state.hand.push(tile);
      return { ok: true, moves: 1, sound: 'lift' };
    }
    if (m.draft) {
      m.tiles = remaining;
      state.hand.push(tile);
      return { ok: true, moves: 1, sound: 'lift' };
    }
    if (R.isValidMeld(remaining)) {
      m.tiles = remaining;
      if (m.tiles.length < 3) m.draft = true;
      state.hand.push(tile);
      return { ok: true, moves: 1, sound: 'lift' };
    }
    var left = m.tiles.slice(0, idx);
    var right = m.tiles.slice(idx + 1);
    if (left.length >= 3 && right.length >= 3 && R.isValidMeld(left) && R.isValidMeld(right)) {
      m.tiles = right;
      state.board.push({ id: 'new' + (++draftSeq), draft: false, tiles: left });
      state.hand.push(tile);
      return { ok: true, moves: 1, split: true, sound: 'lift' };
    }
    return { ok: false };
  }

  function actionAddTile(meldId) {
    var m = findMeld(meldId);
    if (!m) return { ok: false };
    var si = handIndexOf(state.selectedId);
    if (si < 0) return { ok: false };
    var tile = state.hand[si];
    var next = m.tiles.concat([tile]);
    if (!m.draft && !R.isValidMeld(next)) return { ok: false };
    m.tiles = R.sortTiles(next);
    if (R.isValidMeld(m.tiles) && m.tiles.length >= 3) m.draft = false;
    state.hand.splice(si, 1);
    return { ok: true, moves: 1, sound: 'place' };
  }

  function actionCreateMeld() {
    var si = handIndexOf(state.selectedId);
    if (si < 0) return { ok: false };
    var tile = state.hand[si];
    state.hand.splice(si, 1);
    state.board.push({ id: 'new' + (++draftSeq), draft: true, tiles: [tile] });
    state.selectedId = null;
    return { ok: true, moves: 1, sound: 'place' };
  }

  function actionSwap(meldId, jokerId) {
    var m = findMeld(meldId);
    if (!m) return { ok: false };
    var joker = null;
    for (var k = 0; k < m.tiles.length; k++) {
      if (m.tiles[k].id === jokerId) joker = m.tiles[k];
    }
    var si = handIndexOf(state.selectedId);
    if (si < 0 || !joker || !joker.joker) return { ok: false };
    var real = state.hand[si];
    if (real.joker || !R.canSwap(m.tiles, joker, real)) return { ok: false };
    m.tiles = R.sortTiles(m.tiles.map(function (t) { return t.id === jokerId ? real : t; }));
    state.hand.splice(si, 1);
    state.hand.push(joker);
    return { ok: true, moves: 1, sound: 'place' };
  }

  function actionLiftMeld(meldId) {
    var m = findMeld(meldId);
    if (!m) return { ok: false };
    for (var k = 0; k < m.tiles.length; k++) state.hand.push(m.tiles[k]);
    state.board = state.board.filter(function (x) { return x.id !== meldId; });
    return { ok: true, moves: m.tiles.length, sound: 'lift' };
  }

  function onBoardTile(meldId, tileId) {
    if (!state || state.playing || state.solved) return;
    var m = findMeld(meldId);
    if (!m) return;
    var idx = tileInMeld(m, tileId);
    if (idx < 0) return;
    var tile = m.tiles[idx];
    if (state.selectedId != null) {
      if (tile.joker) guard(function () { return actionSwap(meldId, tileId); });
    } else {
      guard(function () { return actionLiftTile(meldId, tileId); });
    }
  }

  function select(id) {
    if (!state || state.playing || state.solved) return;
    state.selectedId = (state.selectedId === id) ? null : id;
    UI.render(state);
  }

  function reorderHand(ids) {
    if (!state || state.playing || state.solved) return;
    var byId = {};
    for (var i = 0; i < state.hand.length; i++) byId[state.hand[i].id] = state.hand[i];
    var next = [];
    for (var j = 0; j < ids.length; j++) {
      var t = byId[ids[j]];
      if (t) next.push(t);
    }
    if (next.length !== state.hand.length) return;
    state.hand = next;
    UI.render(state);
  }

  function moveSelected(dir) {
    if (!state || state.playing || state.solved) return;
    var idx = handIndexOf(state.selectedId);
    if (idx < 0) return;
    var nIdx = idx + dir;
    if (nIdx < 0 || nIdx >= state.hand.length) return;
    var tmp = state.hand[idx];
    state.hand[idx] = state.hand[nIdx];
    state.hand[nIdx] = tmp;
    UI.render(state);
  }

  function undo() {
    if (!state || state.playing || state.solved) return;
    if (state.history.length === 0) {
      UI.toast('No hay movimientos para deshacer.', 'toast-warn');
      return;
    }
    restore(state.history.pop());
    state.selectedId = null;
    UI.render(state);
  }

  function stepApplicable(a) {
    if (a.type === 'add') {
      var m = findMeld(a.meldId);
      if (!m) return false;
      var hi = handIndexOf(a.tileId);
      if (hi < 0) return false;
      return R.canAdd(m.tiles, state.hand[hi]);
    }
    if (a.type === 'lift') {
      var m2 = findMeld(a.meldId);
      if (!m2) return false;
      var idx = tileInMeld(m2, a.tileId);
      if (idx < 0) return false;
      var rem = m2.tiles.filter(function (t) { return t.id !== a.tileId; });
      return rem.length === 0 || R.isValidMeld(rem);
    }
    if (a.type === 'splitLift') {
      var ms = findMeld(a.meldId);
      if (!ms) return false;
      var q = tileInMeld(ms, a.tileId);
      if (q < 0) return false;
      var left = ms.tiles.slice(0, q);
      var right = ms.tiles.slice(q + 1);
      if (left.length < 3 || right.length < 3) return false;
      return R.isValidMeld(left) && R.isValidMeld(right);
    }
    if (a.type === 'swap') {
      var m3 = findMeld(a.meldId);
      if (!m3) return false;
      var joker = null;
      for (var k = 0; k < m3.tiles.length; k++) {
        if (m3.tiles[k].id === a.jokerId) joker = m3.tiles[k];
      }
      var hi2 = handIndexOf(a.tileId);
      if (hi2 < 0 || !joker || !joker.joker) return false;
      return R.canSwap(m3.tiles, joker, state.hand[hi2]);
    }
    if (a.type === 'create') {
      var sels = [];
      for (var c = 0; c < a.tileIds.length; c++) {
        var ci = handIndexOf(a.tileIds[c]);
        if (ci < 0) return false;
        sels.push(state.hand[ci]);
      }
      return R.isValidMeld(sels);
    }
    return false;
  }

  function nextApplicableStep() {
    for (var i = 0; i < state.solution.length; i++) {
      if (stepApplicable(state.solution[i])) return state.solution[i];
    }
    return null;
  }

  function hintMessage(a) {
    function label(id) {
      var tile = findTileAnywhere(id);
      return tile ? R.tileLabel(tile) : '';
    }
    if (a.type === 'add') return 'Siguiente paso: coloca ' + label(a.tileId) + ' en el meld marcado.';
    if (a.type === 'lift') return 'Siguiente paso: levanta ' + label(a.tileId) + '.';
    if (a.type === 'splitLift') return 'Siguiente paso: levanta ' + label(a.tileId) + ' del meld marcado — se dividirá en dos.';
    if (a.type === 'swap') return 'Siguiente paso: cambia el comodín por ' + label(a.tileId) + '.';
    if (a.type === 'create') return 'Siguiente paso: crea un meld con las fichas marcadas.';
    return '';
  }

  function hint() {
    if (!state || state.playing || state.solved) return;
    var step = nextApplicableStep();
    if (!step) {
      UI.toast('No encontré un paso aplicable de la solución.', 'toast-warn');
      return;
    }
    var a = step;
    var opts = {};
    if (a.type === 'add') { opts.hintMeldId = a.meldId; opts.hintHandIds = [a.tileId]; }
    else if (a.type === 'lift') { opts.hintMeldId = a.meldId; opts.hintTileIds = [a.tileId]; }
    else if (a.type === 'splitLift') { opts.hintMeldId = a.meldId; opts.hintTileIds = [a.tileId]; }
    else if (a.type === 'swap') { opts.hintMeldId = a.meldId; opts.hintTileIds = [a.jokerId]; opts.hintHandIds = [a.tileId]; }
    else if (a.type === 'create') { opts.hintHandIds = a.tileIds; }
    UI.render(state, opts);
    UI.toast(hintMessage(a));
  }

  function applyForPlay(a) {
    if (a.type === 'add') {
      var m = findMeld(a.meldId);
      if (!m) return { ok: false };
      var i = handIndexOf(a.tileId);
      if (i < 0) return { ok: false };
      var tile = state.hand[i];
      if (!R.canAdd(m.tiles, tile)) return { ok: false };
      m.tiles = R.sortTiles(m.tiles.concat([tile]));
      state.hand.splice(i, 1);
      return { ok: true };
    }
    if (a.type === 'lift') {
      var m2 = findMeld(a.meldId);
      if (!m2) return { ok: false };
      var j = tileInMeld(m2, a.tileId);
      if (j < 0) return { ok: false };
      var tile2 = m2.tiles[j];
      var rem = m2.tiles.filter(function (t) { return t.id !== a.tileId; });
      if (rem.length > 0 && !R.isValidMeld(rem)) return { ok: false };
      m2.tiles = rem;
      if (m2.tiles.length === 0) {
        state.board = state.board.filter(function (x) { return x.id !== m2.id; });
      }
      state.hand.push(tile2);
      return { ok: true };
    }
    if (a.type === 'splitLift') {
      var ms = findMeld(a.meldId);
      if (!ms) return { ok: false };
      var q = tileInMeld(ms, a.tileId);
      if (q < 0) return { ok: false };
      var tileS = ms.tiles[q];
      var left = ms.tiles.slice(0, q);
      var right = ms.tiles.slice(q + 1);
      if (left.length < 3 || right.length < 3) return { ok: false };
      if (!R.isValidMeld(left) || !R.isValidMeld(right)) return { ok: false };
      ms.tiles = right;
      state.board.push({ id: 'new' + (++draftSeq), draft: false, tiles: left });
      state.hand.push(tileS);
      return { ok: true };
    }
    if (a.type === 'swap') {
      var m3 = findMeld(a.meldId);
      if (!m3) return { ok: false };
      var joker = null;
      for (var k = 0; k < m3.tiles.length; k++) {
        if (m3.tiles[k].id === a.jokerId) joker = m3.tiles[k];
      }
      var hi = handIndexOf(a.tileId);
      if (hi < 0 || !joker || !joker.joker) return { ok: false };
      var real = state.hand[hi];
      if (real.joker || !R.canSwap(m3.tiles, joker, real)) return { ok: false };
      m3.tiles = R.sortTiles(m3.tiles.map(function (t) { return t.id === a.jokerId ? real : t; }));
      state.hand.splice(hi, 1);
      state.hand.push(joker);
      return { ok: true };
    }
    if (a.type === 'create') {
      var sels = [];
      var positions = [];
      for (var c = 0; c < a.tileIds.length; c++) {
        var ci = handIndexOf(a.tileIds[c]);
        if (ci < 0) return { ok: false };
        sels.push(state.hand[ci]);
        positions.push(ci);
      }
      if (!R.isValidMeld(sels)) return { ok: false };
      positions.sort(function (x, y) { return y - x; });
      for (var c2 = 0; c2 < positions.length; c2++) state.hand.splice(positions[c2], 1);
      state.board.push({ id: 'new' + (++draftSeq), draft: false, tiles: R.sortTiles(sels) });
      return { ok: true };
    }
    return { ok: false };
  }

  function playSolution() {
    if (!state || state.playing || state.solved) return;
    state.playing = true;
    UI.setBusy(true);
    UI.toast('Resolviendo la partida…');
    var idx = 0;
    function tick() {
      if (idx >= state.solution.length) { endPlay(); return; }
      var a = state.solution[idx++];
      var r = applyForPlay(a);
      if (!r.ok) {
        setTimeout(tick, 60);
        return;
      }
      state.moves += (a.moves || 1);
      UI.render(state, { animate: true });
      S.play(a.type === 'lift' || a.type === 'splitLift' ? 'lift' : 'place');
      setTimeout(tick, 420);
    }
    setTimeout(tick, 350);
  }

  function endPlay() {
    state.playing = false;
    UI.setBusy(false);
    checkWin();
    if (!state.solved) UI.toast('La solución ya no es aplicable tal cual.', 'toast-warn');
  }

  function checkWin() {
    if (!state || state.solved) return;
    if (state.hand.length === 0 && state.board.length > 0 &&
        state.board.every(function (m) { return R.isValidMeld(m.tiles); })) {
      state.solved = true;
      UI.render(state);
      S.play('win');
      UI.showWin(state.moves, state.minMoves);
    }
  }

  function newGame(diff) {
    UI.setBusy(true);
    setTimeout(function () {
      var puzzle = G.generatePuzzle(diff);
      UI.setBusy(false);
      if (!puzzle) {
        UI.toast('No pude generar una partida, prueba de nuevo.', 'toast-warn');
        return;
      }
      state = {
        difficulty: diff,
        board: puzzle.board,
        hand: puzzle.hand,
        selectedId: null,
        moves: 0,
        minMoves: puzzle.minMoves,
        solution: puzzle.solution,
        history: [],
        playing: false,
        solved: false
      };
      UI.setDifficulty(diff);
      UI.render(state, { animate: true });
      UI.toast('Partida ' + puzzle.config.label + ' · vacía tu mano.');
    }, 30);
  }

  function init() {
    UI.init();
    UI.onBoardTile = onBoardTile;
    UI.onMeldAdd = function (meldId) { guard(function () { return actionAddTile(meldId); }); };
    UI.onMeldLift = function (meldId) {
      if (!state || state.playing || state.solved) return;
      var m = findMeld(meldId);
      if (!m) return;
      var n = m.tiles.length;
      UI.askConfirm(
        '¿Levantar ' + (n === 1 ? 'la' : 'las') + ' ' + n + ' ficha' + (n === 1 ? '' : 's') +
        ' de este meld a tu mano? Costará ' + n + (n === 1 ? ' movimiento.' : ' movimientos.'),
        function () {
          guard(function () { return actionLiftMeld(meldId); });
        }
      );
    };
    UI.onCreate = function () { guard(actionCreateMeld); };
    UI.onSelect = select;
    UI.onReorder = reorderHand;
    UI.onMove = moveSelected;

    var diffBtns = document.querySelectorAll('#difficulty button');
    for (var i = 0; i < diffBtns.length; i++) {
      diffBtns[i].addEventListener('click', function () {
        newGame(this.dataset.diff);
      });
    }

    document.getElementById('btnUndo').addEventListener('click', undo);
    document.getElementById('btnHint').addEventListener('click', hint);
    document.getElementById('btnPlay').addEventListener('click', playSolution);
    document.getElementById('btnNew').addEventListener('click', function () {
      newGame(state ? state.difficulty : 'medium');
    });
    document.getElementById('btnRules').addEventListener('click', function () {
      UI.showRules(true);
    });
    document.getElementById('btnRulesClose').addEventListener('click', function () {
      UI.showRules(false);
    });
    document.getElementById('btnWinNew').addEventListener('click', function () {
      UI.hideWin();
      newGame(state.difficulty);
    });
    document.getElementById('btnWinClose').addEventListener('click', function () {
      UI.hideWin();
    });

    var meldsEl = document.getElementById('melds');
    meldsEl.addEventListener('click', function (e) {
      if (e.target === meldsEl || e.target.closest('#emptyHint')) UI.onCreate();
    });

    var handEl = document.getElementById('hand');
    handEl.addEventListener('click', function (e) {
      if (e.target === handEl) select(null);
    });

    newGame('medium');
  }

  window.App = {
    init: init,
    _dbg: function () {
      return state ? {
        hand: state.hand.map(function (t) { return (t.joker ? 'J' : t.color[0] + t.value) + '#' + t.id; }),
        handRaw: state.hand.map(T.cloneTile),
        board: state.board.map(function (m) {
          return { id: m.id, draft: m.draft, tiles: m.tiles.map(function (t) { return (t.joker ? 'J' : t.color[0] + t.value) + '#' + t.id; }) };
        }),
        boardRaw: state.board.map(function (m) {
          return { id: m.id, draft: m.draft, tiles: m.tiles.map(T.cloneTile) };
        }),
        moves: state.moves,
        selectedId: state.selectedId,
        solved: state.solved,
        playing: state.playing,
        historyLen: state.history.length,
        solution: state.solution.map(function (o) {
          return {
            type: o.type,
            tileId: o.tileId,
            jokerId: o.jokerId,
            meldId: o.meldId,
            tileIds: o.tileIds,
            tiles: o.tiles ? o.tiles.map(function (t) { return (t.joker ? 'J' : t.color[0] + t.value) + '#' + t.id; }) : undefined
          };
        })
      } : null;
    }
  };

  if (typeof document !== 'undefined' && document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
