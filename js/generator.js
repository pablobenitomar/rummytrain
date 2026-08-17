(function () {
  'use strict';

  var T, R;
  if (typeof module !== 'undefined' && module.exports) {
    T = require('./tiles.js');
    R = require('./rules.js');
  } else {
    T = window.Tiles;
    R = window.Rules;
  }

  var meldSeq = 0;
  function nextMeldId() { return ++meldSeq; }

  var CONFIGS = {
    easy: {
      label: 'Fácil',
      boardMelds: [2, 3],
      handMin: 3,
      handMax: 5,
      jokers: 0,
      bridge: false,
      swap: false,
      wholeMeldsInHand: [0, 1],
      runMaxLen: 5,
      groupProb: 0.5,
      decoyMelds: [0, 0],
      split: false,
      trapProb: 0,
      minManipulations: 0,
      requireManipulation: false
    },
    medium: {
      label: 'Media',
      boardMelds: [3, 4],
      handMin: 6,
      handMax: 9,
      jokers: 1,
      bridge: true,
      swap: true,
      wholeMeldsInHand: [0, 1],
      runMaxLen: 7,
      groupProb: 0.4,
      decoyMelds: [1, 2],
      split: true,
      trapProb: 1,
      minManipulations: 2,
      minTechniques: 2,
      minTrueManip: 1,
      requireManipulation: true
    },
    hard: {
      label: 'Difícil',
      boardMelds: [5, 6],
      handMin: 10,
      handMax: 14,
      jokers: 2,
      bridge: true,
      swap: true,
      wholeMeldsInHand: [2, 3],
      runMaxLen: 9,
      groupProb: 0.35,
      decoyMelds: [2, 3],
      split: true,
      trapProb: 1,
      minManipulations: 3,
      minTechniques: 2,
      minTrueManip: 1,
      requireManipulation: true
    }
  };

  function randInt(min, max) {
    return min + Math.floor(Math.random() * (max - min + 1));
  }

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = randInt(0, i);
      var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  function cloneMelds(melds) {
    return melds.map(function (m) {
      return { id: m.id, tiles: m.tiles.map(T.cloneTile), whole: m.whole, donor: m.donor, trap: m.trap, decoy: m.decoy, frozen: m.frozen };
    });
  }

  function findMeld(board, id) {
    for (var i = 0; i < board.length; i++) if (board[i].id === id) return board[i];
    return null;
  }

  function removeTileFromMeld(meld, tileId) {
    for (var i = 0; i < meld.tiles.length; i++) {
      if (meld.tiles[i].id === tileId) { meld.tiles.splice(i, 1); return; }
    }
  }

  function boardState(board, hand) {
    var tiles = [];
    for (var i = 0; i < board.length; i++) tiles = tiles.concat(board[i].tiles);
    return tiles.concat(hand);
  }

  function randomRun(maxLen, used, jokersLeft, allowJoker, preferEnd) {
    for (var attempt = 0; attempt < 14; attempt++) {
      var color = T.COLORS[randInt(0, 3)];
      var len = randInt(3, Math.min(maxLen, 13));
      var start = randInt(1, 13 - len + 1);
      var jokerAt = -1;
      if (allowJoker && jokersLeft > 0 && Math.random() < 0.35) {
        jokerAt = preferEnd ? len - 1 : randInt(0, len - 1);
      }
      var tiles = [];
      var ok = true;
      for (var i = 0; i < len; i++) {
        if (i === jokerAt) { tiles.push(T.makeJoker()); continue; }
        var key = color + ':' + (start + i);
        if ((used.get(key) || 0) >= 2) { ok = false; break; }
        used.set(key, (used.get(key) || 0) + 1);
        tiles.push(T.makeTile(color, start + i));
      }
      if (ok) {
        return { tiles: tiles, usedJokers: jokerAt >= 0 ? 1 : 0, endJoker: jokerAt === len - 1 };
      }
      for (var rb = 0; rb < tiles.length; rb++) {
        if (tiles[rb].joker) continue;
        var rk = tiles[rb].color + ':' + tiles[rb].value;
        used.set(rk, (used.get(rk) || 0) - 1);
      }
    }
    return null;
  }

  function randomAdjacentRuns(maxLen, used, jokersLeft, allowJoker) {
    for (var attempt = 0; attempt < 14; attempt++) {
      var color = T.COLORS[randInt(0, 3)];
      var aLen = randInt(3, Math.min(4, maxLen));
      var bLen = randInt(5, Math.min(maxLen, 13));
      var total = aLen + bLen;
      if (total > 13) continue;
      var start = randInt(1, 13 - total + 1);
      var cutA = start + aLen - 1;
      var cutB = start + aLen;
      var jokerAtA = -1;
      var jokerAtB = -1;
      var jUsed = 0;
      if (allowJoker && jokersLeft > 0 && Math.random() < 0.35) { jokerAtA = randInt(0, aLen - 1); jUsed++; }
      if (allowJoker && jokersLeft - jUsed > 0 && Math.random() < 0.35) { jokerAtB = bLen - 1; jUsed++; }

      var committed = [];
      function build(from, to, jokerPos) {
        var tiles = [];
        for (var v = from; v <= to; v++) {
          if (v === jokerPos) { tiles.push(T.makeJoker()); continue; }
          var key = color + ':' + v;
          if ((used.get(key) || 0) >= 2) return null;
          used.set(key, (used.get(key) || 0) + 1);
          committed.push(key);
          tiles.push(T.makeTile(color, v));
        }
        return tiles;
      }

      var tilesA = build(start, cutA, jokerAtA >= 0 ? start + jokerAtA : -2);
      if (!tilesA) { rollback(committed, used); continue; }
      var tilesB = build(cutB, start + total - 1, jokerAtB >= 0 ? start + total - 1 : -2);
      if (!tilesB) { rollback(committed, used); continue; }

      return {
        tilesA: tilesA,
        tilesB: tilesB,
        usedJokers: jUsed,
        endJokerA: jokerAtA === aLen - 1,
        endJokerB: jokerAtB >= 0
      };
    }
    return null;
  }

  function rollback(keys, used) {
    for (var i = 0; i < keys.length; i++) {
      used.set(keys[i], (used.get(keys[i]) || 0) - 1);
    }
  }

  function randomGroup(used, jokersLeft, allowJoker) {
    for (var attempt = 0; attempt < 14; attempt++) {
      var value = randInt(1, 13);
      var colors = shuffle(T.COLORS).slice(0, randInt(3, 4));
      var jokerAt = -1;
      if (allowJoker && jokersLeft > 0 && Math.random() < 0.3) {
        jokerAt = randInt(0, colors.length - 1);
      }
      var tiles = [];
      var ok = true;
      for (var i = 0; i < colors.length; i++) {
        if (i === jokerAt) { tiles.push(T.makeJoker()); continue; }
        var key = colors[i] + ':' + value;
        if ((used.get(key) || 0) >= 2) { ok = false; break; }
        used.set(key, (used.get(key) || 0) + 1);
        tiles.push(T.makeTile(colors[i], value));
      }
      if (ok) {
        return { tiles: tiles, usedJokers: jokerAt >= 0 ? 1 : 0, endJoker: false };
      }
      for (var rb = 0; rb < tiles.length; rb++) {
        if (tiles[rb].joker) continue;
        var rk = tiles[rb].color + ':' + tiles[rb].value;
        used.set(rk, (used.get(rk) || 0) - 1);
      }
    }
    return null;
  }

  function buildTrap(used) {
    for (var attempt = 0; attempt < 15; attempt++) {
      var cRun = T.COLORS[randInt(0, 3)];
      var others = shuffle(T.COLORS.filter(function (c) { return c !== cRun; }));
      var vK = randInt(4, 10);
      var lLen = randInt(3, Math.min(4, vK - 1));
      var rLen = randInt(3, Math.min(4, 13 - vK));
      var v0 = vK - lLen;
      var vN = vK + rLen;
      var L = [];
      var R = [];
      var G = [];
      var ok = true;
      for (var v = v0; v <= vK - 1; v++) {
        if ((used.get(cRun + ':' + v) || 0) >= 2) { ok = false; break; }
        L.push(T.makeTile(cRun, v));
      }
      if (!ok) continue;
      for (var v2 = vK + 1; v2 <= vN; v2++) {
        if ((used.get(cRun + ':' + v2) || 0) >= 2) { ok = false; break; }
        R.push(T.makeTile(cRun, v2));
      }
      if (!ok) continue;
      var gColors = [cRun, others[0], others[1]];
      for (var gi = 0; gi < gColors.length; gi++) {
        if ((used.get(gColors[gi] + ':' + vK) || 0) >= 2) { ok = false; break; }
        G.push(T.makeTile(gColors[gi], vK));
      }
      if (!ok) continue;
      for (var a = 0; a < L.length; a++) used.set(cRun + ':' + (v0 + a), (used.get(cRun + ':' + (v0 + a)) || 0) + 1);
      for (var b = 0; b < R.length; b++) used.set(cRun + ':' + (vK + 1 + b), (used.get(cRun + ':' + (vK + 1 + b)) || 0) + 1);
      for (var c = 0; c < gColors.length; c++) used.set(gColors[c] + ':' + vK, (used.get(gColors[c] + ':' + vK) || 0) + 1);
      // Lock the trap: reserve the trap value across every color so no other
      // meld can host the group companions. Otherwise the companions would be
      // placeable elsewhere and the splitLift would be an optional shortcut
      // (trivial placement-only win).
      for (var lc = 0; lc < T.COLORS.length; lc++) {
        var lkey = T.COLORS[lc] + ':' + vK;
        used.set(lkey, Math.max(used.get(lkey) || 0, 2));
      }
      return { L: L, R: R, G: G, color: cRun, value: vK };
    }
    return null;
  }

  function usedCountMap(board, hand) {
    var m = new Map();
    var tiles = boardState(board, hand);
    for (var i = 0; i < tiles.length; i++) {
      var key = tiles[i].joker ? 'J' : tiles[i].color + ':' + tiles[i].value;
      m.set(key, (m.get(key) || 0) + 1);
    }
    return m;
  }

  function randomDecoyMeld(cap, hand, blockValues) {
    var pool = [];
    if (hand) {
      for (var hp = 0; hp < hand.length; hp++) {
        if (!hand[hp].joker) pool.push({ c: hand[hp].color, v: hand[hp].value });
      }
    }
    function pickPool() {
      return pool[randInt(0, pool.length - 1)];
    }
    function isBlocked(v) {
      if (!blockValues) return false;
      for (var bi = 0; bi < blockValues.length; bi++) if (blockValues[bi] === v) return true;
      return false;
    }
    for (var a = 0; a < 40; a++) {
      if (Math.random() < 0.45) {
        var value = pool.length && Math.random() < 0.7 ? pickPool().v : randInt(1, 13);
        if (isBlocked(value)) continue;
        var colors = shuffle(T.COLORS);
        var n = randInt(3, 4);
        var keys = [];
        var ok = true;
        for (var i = 0; i < n; i++) {
          var key = colors[i] + ':' + value;
          if ((cap.get(key) || 0) >= 2) { ok = false; break; }
          keys.push(key);
        }
        if (!ok) continue;
        var tiles = [];
        for (var g = 0; g < n; g++) {
          cap.set(keys[g], (cap.get(keys[g]) || 0) + 1);
          tiles.push(T.makeTile(colors[g], value));
        }
        return tiles;
      } else {
        var color = pool.length && Math.random() < 0.7 ? pickPool().c : T.COLORS[randInt(0, 3)];
        var len = randInt(3, 6);
        var start = randInt(1, 13 - len + 1);
        var rKeys = [];
        var ok2 = true;
        for (var r = 0; r < len; r++) {
          var k2 = color + ':' + (start + r);
          if (isBlocked(start + r)) { ok2 = false; break; }
          if ((cap.get(k2) || 0) >= 2) { ok2 = false; break; }
          rKeys.push(k2);
        }
        if (!ok2) continue;
        var run = [];
        for (var r2 = 0; r2 < len; r2++) {
          cap.set(rKeys[r2], (cap.get(rKeys[r2]) || 0) + 1);
          run.push(T.makeTile(color, start + r2));
        }
        return run;
      }
    }
    return null;
  }

  function buildTarget(cfg) {
    var nBoard = randInt(cfg.boardMelds[0], cfg.boardMelds[1]);
    var nWhole = randInt(cfg.wholeMeldsInHand[0], cfg.wholeMeldsInHand[1]);
    var melds = [];
    var used = new Map();
    var jokersUsed = 0;
    var maxJokers = cfg.jokers;

    var trap = null;
    if (cfg.split && nWhole >= 1 && Math.random() < cfg.trapProb) {
      trap = buildTrap(used);
    }

    var boardCount = 0;
    var wholeCount = 0;
    if (trap) {
      melds.push({ id: nextMeldId(), tiles: trap.L, whole: false, trap: true });
      melds.push({ id: nextMeldId(), tiles: trap.R, whole: false, trap: true });
      melds.push({ id: nextMeldId(), tiles: trap.G, whole: true, trap: true });
      boardCount = 2;
      wholeCount = 1;
    }

    var needsAdjacent = !!cfg.bridge;
    var adjacentDone = false;
    var targetMelds = nBoard + nWhole;
    var safety = 0;

    while (boardCount + wholeCount < targetMelds && safety++ < 60) {
      var isWhole = boardCount >= nBoard;
      var res = null;
      if (!isWhole && needsAdjacent && !adjacentDone) {
        res = randomAdjacentRuns(cfg.runMaxLen, used, maxJokers - jokersUsed, maxJokers - jokersUsed > 0);
        if (res) adjacentDone = true;
      }
      if (!res && Math.random() < cfg.groupProb) {
        res = randomGroup(used, maxJokers - jokersUsed, maxJokers - jokersUsed > 0 && !isWhole);
      }
      if (!res) {
        var curMax = isWhole ? Math.min(4, cfg.runMaxLen) : cfg.runMaxLen;
        res = randomRun(curMax, used, maxJokers - jokersUsed, maxJokers - jokersUsed > 0 && !isWhole, cfg.swap);
      }
      if (!res) return null;
      jokersUsed += res.usedJokers;
      if (res.tilesA) {
        melds.push({ id: nextMeldId(), tiles: res.tilesA, whole: isWhole });
        melds.push({ id: nextMeldId(), tiles: res.tilesB, whole: isWhole });
        boardCount += isWhole ? 0 : 2;
        wholeCount += isWhole ? 2 : 0;
      } else {
        melds.push({ id: nextMeldId(), tiles: res.tiles, whole: isWhole });
        boardCount += isWhole ? 0 : 1;
        wholeCount += isWhole ? 1 : 0;
      }
    }
    if (boardCount + wholeCount < targetMelds) return null;

    if (cfg.swap) {
      // Ensure a donor meld with a removable joker exists for the swap technique.
      var donor = null;
      for (var d = 0; d < melds.length; d++) {
        var mm = melds[d];
        var hasJokerAtEnd = mm.tiles.some(function (t) {
          return t.joker && R.analyzeMeld(mm.tiles.filter(function (x) { return x.id !== t.id; })).valid;
        });
        if (hasJokerAtEnd) { donor = mm; break; }
      }
      if (!donor && jokersUsed < maxJokers) {
        // Try to create a donor run with a joker at the end.
        for (var attempt = 0; attempt < 20; attempt++) {
          var dr = randomRun(Math.min(cfg.runMaxLen, 13), used, 1, true, true);
          if (dr && dr.endJoker) {
            donor = { id: nextMeldId(), tiles: dr.tiles, whole: false, donor: true };
            jokersUsed += dr.usedJokers;
            melds.push(donor);
            break;
          }
        }
      }
      if (!donor) return null;
      donor.donor = true;
    }

    return {
      melds: melds,
      jokersUsed: jokersUsed,
      trap: trap ? { LId: melds[0].id, RId: melds[1].id, color: trap.color, value: trap.value } : null
    };
  }

  function listReverseOps(board, hand, cfg) {
    var ops = [];

    for (var i = 0; i < board.length; i++) {
      var meld = board[i];
      if (meld.trap || meld.frozen || meld.decoy) continue;
      if (meld.tiles.length === 0) continue;
      if (meld.tiles.length === 3 && !meld.donor) continue;

      for (var t = 0; t < meld.tiles.length; t++) {
        var tile = meld.tiles[t];
        var remaining = meld.tiles.filter(function (x) { return x.id !== tile.id; });
        if (remaining.length === 0) continue;
        if (R.isValidMeld(remaining)) {
          ops.push({ type: 'removeToHand', meldId: meld.id, tileId: tile.id });
        }
      }
    }

    if (cfg.bridge) {
      for (var a = 0; a < board.length; a++) {
        for (var b = 0; b < board.length; b++) {
          if (a === b) continue;
          var mA = board[a];
          var mB = board[b];
          if (mA.trap || mA.frozen || mA.decoy || mB.trap || mB.frozen || mB.decoy) continue;
          var runA = R.analyzeMeld(mA.tiles);
          var runB = R.analyzeMeld(mB.tiles);
          if (!runA.valid || !runB.valid || runA.kind !== 'run' || runB.kind !== 'run') continue;
          if (mA.tiles[0].color !== mB.tiles[0].color) continue;
          if (runA.start + runA.length !== runB.start) continue;
          if (mB.tiles.length < 5) continue;
          ops.push({
            type: 'bridge',
            shortMeld: mA.id,
            longMeld: mB.id,
            boundary: mB.tiles[0].id,
            afterBoundary: mB.tiles[1] ? mB.tiles[1].id : null
          });
        }
      }
    }

    if (cfg.swap) {
      for (var d = 0; d < board.length; d++) {
        var donor = board[d];
        if (!donor.donor || donor.trap || donor.frozen || donor.decoy) continue;
        var joker = donor.tiles.filter(function (t) { return t.joker; })[0];
        if (!joker) continue;
        var remainingWithoutJoker = donor.tiles.filter(function (x) { return x.id !== joker.id; });
        if (!R.isValidMeld(remainingWithoutJoker)) continue;

        for (var m = 0; m < board.length; m++) {
          var recipient = board[m];
          if (recipient.id === donor.id) continue;
          if (recipient.trap || recipient.frozen || recipient.decoy) continue;
          if (recipient.tiles.length < 3) continue;
          for (var r = 0; r < recipient.tiles.length; r++) {
            var realTile = recipient.tiles[r];
            if (realTile.joker) continue;
            var afterInsert = recipient.tiles.map(function (t) { return t; });
            afterInsert.splice(r, 1, joker);
            if (R.isValidMeld(afterInsert)) {
              ops.push({
                type: 'jokerSwap',
                donorId: donor.id,
                jokerId: joker.id,
                meldId: recipient.id,
                tileId: realTile.id
              });
            }
          }
        }
      }
    }

    return ops;
  }

  function applyReverseOp(board, hand, op) {
    if (op.type === 'removeToHand') {
      var m1 = findMeld(board, op.meldId);
      if (!m1) return false;
      var tile1 = null;
      for (var i = 0; i < m1.tiles.length; i++) if (m1.tiles[i].id === op.tileId) tile1 = m1.tiles[i];
      if (!tile1) return false;
      removeTileFromMeld(m1, op.tileId);
      hand.push(tile1);
      return true;
    }
    if (op.type === 'addToMeld') {
      var m2 = findMeld(board, op.meldId);
      if (!m2) return false;
      var idx = -1;
      for (var j = 0; j < hand.length; j++) if (hand[j].id === op.tileId) idx = j;
      if (idx < 0) return false;
      var tile2 = hand[idx];
      var next = m2.tiles.concat([tile2]);
      if (!R.isValidMeld(next)) return false;
      hand.splice(idx, 1);
      m2.tiles = R.sortTiles(next);
      return true;
    }
    if (op.type === 'removeMeldToHand') {
      var m3 = findMeld(board, op.meldId);
      if (!m3) return false;
      var ids = m3.tiles.map(function (t) { return t.id; });
      for (var k = 0; k < ids.length; k++) {
        var tile3 = m3.tiles[k];
        hand.push(tile3);
      }
      for (var b = board.length - 1; b >= 0; b--) {
        if (board[b].id === op.meldId) board.splice(b, 1);
      }
      return true;
    }
    if (op.type === 'bridge') {
      var sMeld = findMeld(board, op.shortMeld);
      var lMeld = findMeld(board, op.longMeld);
      if (!sMeld || !lMeld) return false;
      var boundary = null;
      for (var q = 0; q < lMeld.tiles.length; q++) if (lMeld.tiles[q].id === op.boundary) boundary = lMeld.tiles[q];
      if (!boundary) return false;
      var second = null;
      for (var q2 = 0; q2 < lMeld.tiles.length; q2++) if (lMeld.tiles[q2].id === op.afterBoundary) second = lMeld.tiles[q2];
      if (!second) return false;
      if (!R.isValidMeld(sMeld.tiles.concat([boundary]))) return false;
      var rem = lMeld.tiles.filter(function (x) {
        return x.id !== op.boundary && x.id !== op.afterBoundary;
      });
      if (!R.isValidMeld(rem)) return false;
      if (!R.isValidMeld(rem.concat([second]))) return false;
      sMeld.tiles = R.sortTiles(sMeld.tiles.concat([boundary]));
      removeTileFromMeld(lMeld, op.boundary);
      removeTileFromMeld(lMeld, op.afterBoundary);
      hand.push(second);
      return true;
    }
    if (op.type === 'jokerSwap') {
      var dMeld = findMeld(board, op.donorId);
      var mMeld = findMeld(board, op.meldId);
      if (!dMeld || !mMeld) return false;
      var joker = null;
      for (var w = 0; w < dMeld.tiles.length; w++) if (dMeld.tiles[w].id === op.jokerId) joker = dMeld.tiles[w];
      if (!joker) return false;
      var real = null;
      for (var w2 = 0; w2 < mMeld.tiles.length; w2++) if (mMeld.tiles[w2].id === op.tileId) real = mMeld.tiles[w2];
      if (!real) return false;
      if (!R.isValidMeld(dMeld.tiles.filter(function (x) { return x.id !== op.jokerId; }))) return false;
      var replaceIdx = -1;
      for (var w3 = 0; w3 < mMeld.tiles.length; w3++) if (mMeld.tiles[w3].id === op.tileId) replaceIdx = w3;
      var nextTiles = mMeld.tiles.slice();
      nextTiles.splice(replaceIdx, 1, joker);
      if (!R.isValidMeld(nextTiles)) return false;
      removeTileFromMeld(dMeld, op.jokerId);
      removeTileFromMeld(mMeld, op.tileId);
      hand.push(real);
      mMeld.tiles.push(joker);
      mMeld.tiles = R.sortTiles(mMeld.tiles);
      return true;
    }
    if (op.type === 'mergeLift') {
      var sMeld = findMeld(board, op.shortMeld);
      var lMeld = findMeld(board, op.longMeld);
      if (!sMeld || !lMeld) return false;
      if (sMeld.tiles.some(function (t) { return t.joker; }) || lMeld.tiles.some(function (t) { return t.joker; })) return false;
      var hIdx = -1;
      for (var u = 0; u < hand.length; u++) if (hand[u].id === op.tileId) hIdx = u;
      if (hIdx < 0) return false;
      var h = hand[hIdx];
      var gapVal = R.analyzeMeld(sMeld.tiles).start + R.analyzeMeld(sMeld.tiles).length;
      if (h.joker || h.color !== sMeld.tiles[0].color || h.value !== gapVal) return false;
      var merged = sMeld.tiles.concat(lMeld.tiles, [h]);
      if (!R.isValidMeld(merged)) return false;
      hand.splice(hIdx, 1);
      for (var b3 = board.length - 1; b3 >= 0; b3--) if (board[b3].id === op.shortMeld) board.splice(b3, 1);
      lMeld.tiles = R.sortTiles(merged);
      lMeld.frozen = true;
      return true;
    }
    return false;
  }

  function invertReverseOps(reverseOps) {
    var solution = [];
    for (var i = reverseOps.length - 1; i >= 0; i--) {
      var op = reverseOps[i];
      if (op.type === 'removeToHand') {
        solution.push({ type: 'add', meldId: op.meldId, tileId: op.tileId, moves: 1 });
      } else if (op.type === 'addToMeld') {
        solution.push({ type: 'lift', meldId: op.meldId, tileId: op.tileId, moves: 1 });
      } else if (op.type === 'removeMeldToHand') {
        solution.push({ type: 'create', tileIds: op.tileIds, moves: op.tileIds.length });
      } else if (op.type === 'bridge') {
        solution.push({ type: 'add', meldId: op.longMeld, tileId: op.afterBoundary, moves: 1 });
        solution.push({ type: 'lift', meldId: op.shortMeld, tileId: op.boundary, moves: 1 });
        solution.push({ type: 'add', meldId: op.longMeld, tileId: op.boundary, moves: 1 });
      } else if (op.type === 'jokerSwap') {
        solution.push({ type: 'swap', meldId: op.meldId, jokerId: op.jokerId, tileId: op.tileId, moves: 1 });
        solution.push({ type: 'add', meldId: op.donorId, tileId: op.jokerId, moves: 1 });
      } else if (op.type === 'mergeLift') {
        solution.push({ type: 'splitLift', meldId: op.longMeld, tileId: op.tileId, moves: 1 });
      }
    }
    return solution;
  }

  function deriveInitial(target, cfg) {
    var board = cloneMelds(target.melds);
    var hand = [];
    var reverseOps = [];

    for (var w = 0; w < target.melds.length; w++) {
      if (target.melds[w].whole) {
        var meldObj = findMeld(board, target.melds[w].id);
        if (!meldObj) return null;
        var ids = meldObj.tiles.map(function (t) { return t.id; });
        reverseOps.push({ type: 'removeMeldToHand', meldId: target.melds[w].id, tileIds: ids });
        for (var k = 0; k < meldObj.tiles.length; k++) hand.push(meldObj.tiles[k]);
        for (var b = board.length - 1; b >= 0; b--) if (board[b].id === target.melds[w].id) board.splice(b, 1);
      }
    }

    if (target.trap) {
      var xTile = null;
      for (var xc = 0; xc < hand.length; xc++) {
        var ht = hand[xc];
        if (!ht.joker && ht.color === target.trap.color && ht.value === target.trap.value) { xTile = ht; break; }
      }
      if (xTile) {
        var opML = { type: 'mergeLift', shortMeld: target.trap.LId, longMeld: target.trap.RId, tileId: xTile.id };
        if (applyReverseOp(board, hand, opML)) reverseOps.push(opML);
      }
    }

    var nDecoy = cfg.decoyMelds ? randInt(cfg.decoyMelds[0], cfg.decoyMelds[1]) : 0;
    var blockValues = target.trap ? [target.trap.value] : null;
    for (var dc = 0; dc < nDecoy; dc++) {
      var dm = randomDecoyMeld(usedCountMap(board, hand), hand, blockValues);
      if (!dm) break;
      board.push({ id: nextMeldId(), tiles: dm, decoy: true });
    }

    function fwdManipCount() {
      var sol = invertReverseOps(reverseOps);
      var n = 0;
      for (var q = 0; q < sol.length; q++) {
        var st = sol[q].type;
        if (st === 'lift' || st === 'swap' || st === 'splitLift') n++;
      }
      return n;
    }

    // Deterministic manipulation planner: force the expensive techniques
    // (bridge -> forward lift, jokerSwap -> forward swap) so the intended
    // solution reliably contains enough diverse manipulations.
    if (cfg.bridge) {
      var brOps = listReverseOps(board, hand, cfg);
      for (var b1 = 0; b1 < brOps.length; b1++) {
        if (brOps[b1].type !== 'bridge') continue;
        if (applyReverseOp(board, hand, brOps[b1])) { reverseOps.push(brOps[b1]); break; }
      }
    }

    if (cfg.swap) {
      var swOps = listReverseOps(board, hand, cfg);
      for (var s1 = 0; s1 < swOps.length; s1++) {
        if (swOps[s1].type !== 'jokerSwap') continue;
        if (applyReverseOp(board, hand, swOps[s1])) { reverseOps.push(swOps[s1]); break; }
      }
    }

    var needManip = cfg.minManipulations - fwdManipCount();
    var fillSafety = 0;
    while (hand.length < cfg.handMax && fillSafety++ < 300) {
      var ops = listReverseOps(board, hand, cfg);
      if (ops.length === 0) break;
      var affordable = ops.filter(function (o) {
        return hand.length + 1 <= cfg.handMax;
      });
      if (affordable.length === 0) break;
      var op = null;
      if (needManip > 0) {
        var manips = affordable.filter(function (o) { return o.type !== 'removeToHand' && o.type !== 'removeMeldToHand'; });
        if (manips.length > 0) op = manips[randInt(0, manips.length - 1)];
      }
      if (!op) {
        var plains = affordable.filter(function (o) { return o.type === 'removeToHand'; });
        if (plains.length > 0) op = plains[randInt(0, plains.length - 1)];
      }
      if (!op) break;
      if (!applyReverseOp(board, hand, op)) continue;
      reverseOps.push(op);
      if (op.type !== 'removeToHand' && op.type !== 'removeMeldToHand') needManip--;
      if (hand.length >= cfg.handMin && fwdManipCount() >= cfg.minManipulations && Math.random() < 0.65) break;
    }

    var solution = invertReverseOps(reverseOps);
    return { board: board, hand: hand, solution: solution, reverseOps: reverseOps };
  }

  function verifySolution(board, hand, solution) {
    var tileMap = new Map();
    var meldTiles = [];
    var meldIndex = new Map();
    for (var i = 0; i < board.length; i++) {
      meldIndex.set(board[i].id, meldTiles.length);
      meldTiles.push({ id: board[i].id, tileIds: [] });
    }
    for (var m = 0; m < board.length; m++) {
      for (var t = 0; t < board[m].tiles.length; t++) {
        tileMap.set(board[m].tiles[t].id, board[m].tiles[t]);
        meldTiles[m].tileIds.push(board[m].tiles[t].id);
      }
    }
    var handIds = [];
    for (var h = 0; h < hand.length; h++) {
      tileMap.set(hand[h].id, hand[h]);
      handIds.push(hand[h].id);
    }

    function getMeld(id) {
      var idx = meldIndex.get(id);
      return idx == null ? null : meldTiles[idx];
    }
    function tilesOf(entry) {
      return entry.tileIds.map(function (id) { return tileMap.get(id); });
    }
    function inHand(id) {
      for (var i = 0; i < handIds.length; i++) if (handIds[i] === id) return i;
      return -1;
    }
    function removeFromHand(id) {
      for (var i = 0; i < handIds.length; i++) {
        if (handIds[i] === id) { handIds.splice(i, 1); return true; }
      }
      return false;
    }
    function removeFromMeld(meldId, tileId) {
      var meld = getMeld(meldId);
      if (!meld) return false;
      for (var i = 0; i < meld.tileIds.length; i++) {
        if (meld.tileIds[i] === tileId) { meld.tileIds.splice(i, 1); return true; }
      }
      return false;
    }

    for (var s = 0; s < solution.length; s++) {
      var a = solution[s];
      if (a.type === 'add') {
        var meld = getMeld(a.meldId);
        if (!meld) return false;
        if (inHand(a.tileId) < 0) return false;
        var tile = tileMap.get(a.tileId);
        if (!R.canAdd(tilesOf(meld), tile)) return false;
        removeFromHand(a.tileId);
        meld.tileIds.push(a.tileId);
      } else if (a.type === 'lift') {
        var meld2 = getMeld(a.meldId);
        if (!meld2) return false;
        if (!removeFromMeld(a.meldId, a.tileId)) return false;
        if (meld2.tileIds.length > 0 && !R.isValidMeld(tilesOf(meld2))) return false;
        handIds.push(a.tileId);
        if (meld2.tileIds.length === 0) {
          var idx2 = meldIndex.get(a.meldId);
          meldTiles.splice(idx2, 1);
          meldIndex.delete(a.meldId);
          for (var k = idx2; k < meldTiles.length; k++) meldIndex.set(meldTiles[k].id, k);
        }
      } else if (a.type === 'splitLift') {
        var m4 = getMeld(a.meldId);
        if (!m4) return false;
        var q = -1;
        for (var z = 0; z < m4.tileIds.length; z++) if (m4.tileIds[z] === a.tileId) q = z;
        if (q < 0) return false;
        var left = m4.tileIds.slice(0, q);
        var right = m4.tileIds.slice(q + 1);
        if (left.length < 3 || right.length < 3) return false;
        if (!R.isValidMeld(tilesOf(m4).slice(0, q))) return false;
        if (!R.isValidMeld(tilesOf(m4).slice(q + 1))) return false;
        var leftEntry = { id: nextMeldId(), tileIds: left };
        var rightEntry = { id: m4.id, tileIds: right };
        var idx4 = meldIndex.get(a.meldId);
        meldTiles.splice(idx4, 1, rightEntry, leftEntry);
        meldIndex.set(rightEntry.id, idx4);
        meldIndex.set(leftEntry.id, idx4 + 1);
        for (var k4 = idx4 + 2; k4 < meldTiles.length; k4++) meldIndex.set(meldTiles[k4].id, k4);
        handIds.push(a.tileId);
      } else if (a.type === 'swap') {
        var meld3 = getMeld(a.meldId);
        if (!meld3) return false;
        if (inHand(a.tileId) < 0) return false;
        var joker = tileMap.get(a.jokerId);
        var real = tileMap.get(a.tileId);
        if (!joker || !real || !R.canSwap(tilesOf(meld3), joker, real)) return false;
        removeFromMeld(a.meldId, a.jokerId);
        removeFromHand(a.tileId);
        meld3.tileIds.push(a.tileId);
        handIds.push(a.jokerId);
      } else if (a.type === 'create') {
        var sel = [];
        for (var c = 0; c < a.tileIds.length; c++) {
          if (inHand(a.tileIds[c]) < 0) return false;
          sel.push(tileMap.get(a.tileIds[c]));
        }
        if (!R.isValidMeld(sel)) return false;
        for (var c2 = 0; c2 < a.tileIds.length; c2++) removeFromHand(a.tileIds[c2]);
        var entry = { id: nextMeldId(), tileIds: a.tileIds.slice() };
        meldIndex.set(entry.id, meldTiles.length);
        meldTiles.push(entry);
      }
    }
    return handIds.length === 0;
  }

  function popcount(x) {
    var c = 0;
    while (x) { x &= x - 1; c++; }
    return c;
  }

  function cloneBoard(board) {
    return board.map(function (m) {
      return { id: m.id, tiles: m.tiles.map(T.cloneTile) };
    });
  }

  function cloneHand(hand) {
    return hand.map(T.cloneTile);
  }

  function stateKey(board, hand) {
    var melds = board.map(function (m) {
      return m.tiles.map(function (t) { return t.id; }).sort(function (a, b) { return a - b; }).join(',');
    }).sort().join('|');
    var hs = hand.map(function (t) { return t.id; }).sort(function (a, b) { return a - b; }).join(',');
    return melds + '::' + hs;
  }

  // True-difficulty oracle. Determines whether the whole hand can be emptied
  // using only create/add moves (no lift/swap/splitLift): i.e. whether a
  // trivial, manipulation-free win exists. Exact (memoized set-cover DFS).
  // Key observation: any run of length >= 6 decomposes into shorter runs, and
  // any valid meld-extension decomposes into single-tile extensions, so we
  // only need create-groups of size 3..5 plus single-tile adds to melds.
  function placeOnlySolvable(board, hand) {
    var n = hand.length;
    if (n === 0) return true;
    var full = (1 << n) - 1;
    var initial = board.map(function (m) { return m.tiles; });
    var memo = new Map();
    var byBit = [];
    for (var bi = 0; bi < n; bi++) byBit.push([]);

    function addOption(mask) {
      var lb = 0;
      while (!(mask & (1 << lb))) lb++;
      byBit[lb].push(mask);
    }

    for (var i = 0; i < n; i++) {
      var single = 1 << i;
      for (var m = 0; m < initial.length; m++) {
        if (R.isValidMeld(initial[m].concat([hand[i]]))) {
          addOption(single);
          break;
        }
      }
    }

    function combos(k, start, depth, idx) {
      if (depth === k) {
        var mask = 0;
        for (var c = 0; c < k; c++) mask |= (1 << idx[c]);
        var tiles = [];
        for (var t = 0; t < k; t++) tiles.push(hand[idx[t]]);
        if (R.isValidMeld(tiles)) addOption(mask);
        return;
      }
      for (var v = start; v < n; v++) {
        idx.push(v);
        combos(k, v + 1, depth + 1, idx);
        idx.pop();
      }
    }
    for (var k = 3; k <= 5; k++) combos(k, 0, 0, []);

    function dfs(remaining) {
      if (remaining === 0) return true;
      var cached = memo.get(remaining);
      if (cached !== undefined) return cached;
      var i = 0;
      while (!(remaining & (1 << i))) i++;
      var res = false;
      var opts = byBit[i];
      for (var o = 0; o < opts.length; o++) {
        var m2 = opts[o];
        if ((m2 & remaining) === m2) {
          if (dfs(remaining & ~m2)) { res = true; break; }
        }
      }
      memo.set(remaining, res);
      return res;
    }

    return dfs(full);
  }

  function manipulationMoves(board, hand) {
    var moves = [];
    for (var mi = 0; mi < board.length; mi++) {
      var meld = board[mi];
      for (var ti = 0; ti < meld.tiles.length; ti++) {
        var rem = meld.tiles.filter(function (t, idx) { return idx !== ti; });
        if (rem.length === 0 || R.isValidMeld(rem)) {
          moves.push({ type: 'lift', meld: mi, tile: ti });
        }
        var left = meld.tiles.slice(0, ti);
        var right = meld.tiles.slice(ti + 1);
        if (left.length >= 3 && right.length >= 3 && R.isValidMeld(left) && R.isValidMeld(right)) {
          moves.push({ type: 'splitLift', meld: mi, tile: ti });
        }
      }
      for (var ji = 0; ji < meld.tiles.length; ji++) {
        var j = meld.tiles[ji];
        if (!j.joker) continue;
        for (var hi = 0; hi < hand.length; hi++) {
          if (hand[hi].joker) continue;
          if (R.canSwap(meld.tiles, j, hand[hi])) {
            moves.push({ type: 'swap', meld: mi, joker: ji, hand: hi });
          }
        }
      }
    }
    return moves;
  }

  function applyManip(board, hand, mv) {
    var nb = cloneBoard(board);
    var nh = cloneHand(hand);
    if (mv.type === 'lift') {
      var meld = nb[mv.meld];
      var tile = meld.tiles[mv.tile];
      if (meld.tiles.length === 1) nb.splice(mv.meld, 1);
      else meld.tiles.splice(mv.tile, 1);
      nh.push(tile);
    } else if (mv.type === 'splitLift') {
      var m2 = nb[mv.meld];
      var tile2 = m2.tiles[mv.tile];
      var left = m2.tiles.slice(0, mv.tile);
      var right = m2.tiles.slice(mv.tile + 1);
      m2.tiles = right;
      nb.push({ id: -1 - nb.length, tiles: left });
      nh.push(tile2);
    } else if (mv.type === 'swap') {
      var m3 = nb[mv.meld];
      var joker = m3.tiles[mv.joker];
      var real = nh.splice(mv.hand, 1)[0];
      for (var k = 0; k < m3.tiles.length; k++) if (m3.tiles[k].id === joker.id) m3.tiles[k] = real;
      nh.push(joker);
    }
    return { board: nb, hand: nh };
  }

  function existsWithK(board, hand, k, memo, budget) {
    if (budget.n <= 0) return null;
    if (k === 0) {
      budget.n--;
      return placeOnlySolvable(board, hand);
    }
    var key = k + ':' + stateKey(board, hand);
    if (memo.has(key)) return memo.get(key);
    var moves = manipulationMoves(board, hand);
    for (var i = 0; i < moves.length; i++) {
      var st = applyManip(board, hand, moves[i]);
      var r = existsWithK(st.board, st.hand, k - 1, memo, budget);
      if (r === true) { memo.set(key, true); return true; }
      if (r === null) return null;
    }
    memo.set(key, false);
    return false;
  }

  // Returns true if no valid solution uses fewer than `threshold` manipulations
  // (i.e. the puzzle genuinely needs >= threshold manipulations); false if a
  // cheaper solution exists; null if the search budget was exhausted (unknown).
  // Searches the subset of solutions where manipulations happen before final
  // placements, so a `true` result is a conservative, sound lower bound.
  function minManipAtLeast(board, hand, threshold) {
    var memo = new Map();
    var budget = { n: 600000 };
    for (var k = 0; k < threshold; k++) {
      var r = existsWithK(board, hand, k, memo, budget);
      if (r === true) return false;
      if (r === null) return null;
    }
    return true;
  }

  function distinctTechniques(solution) {
    var seen = {};
    for (var i = 0; i < solution.length; i++) {
      var t = solution[i].type;
      if (t === 'lift' || t === 'swap' || t === 'splitLift') seen[t] = true;
    }
    var n = 0;
    for (var k in seen) n++;
    return n;
  }

  function generatePuzzle(difficulty) {
    var cfg = CONFIGS[difficulty];
    if (!cfg) return null;
    for (var attempt = 0; attempt < 300; attempt++) {
      var target = buildTarget(cfg);
      if (!target) continue;
      var res = deriveInitial(target, cfg);
      if (!res) continue;
      if (res.hand.length < cfg.handMin || res.hand.length > cfg.handMax) continue;
      var boardOk = res.board.length > 0 && res.board.every(function (m) { return R.isValidMeld(m.tiles); });
      if (!boardOk) continue;
      var isManip = function (a) { return a.type === 'lift' || a.type === 'swap' || a.type === 'splitLift'; };
      if (cfg.requireManipulation && !res.solution.some(isManip)) continue;
      var manipCount = res.solution.filter(isManip).length;
      if (cfg.minManipulations && manipCount < cfg.minManipulations) continue;
      if (!verifySolution(res.board, res.hand, res.solution)) continue;
      var allTiles = boardState(res.board, res.hand);
      if (!T.isLegalTileMultiset(allTiles)) continue;
      if (cfg.minTechniques && distinctTechniques(res.solution) < cfg.minTechniques) continue;
      if (cfg.minTrueManip) {
        var mm = minManipAtLeast(res.board, res.hand, cfg.minTrueManip);
        if (mm === false) continue;
      }
      var minMoves = 0;
      for (var i = 0; i < res.solution.length; i++) minMoves += res.solution[i].moves || 1;
      res.hand = shuffle(res.hand);
      return {
        difficulty: difficulty,
        config: cfg,
        board: res.board,
        hand: res.hand,
        solution: res.solution,
        minMoves: minMoves,
        target: target
      };
    }
    return null;
  }

  var api = {
    CONFIGS: CONFIGS,
    generatePuzzle: generatePuzzle,
    verifySolution: verifySolution,
    deriveInitial: deriveInitial,
    invertReverseOps: invertReverseOps,
    buildTarget: buildTarget,
    listReverseOps: listReverseOps,
    applyReverseOp: applyReverseOp,
    placeOnlySolvable: placeOnlySolvable,
    minManipAtLeast: minManipAtLeast,
    distinctTechniques: distinctTechniques
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.Generator = api;
})();
