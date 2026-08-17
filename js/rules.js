(function () {
  'use strict';

  var T;
  if (typeof module !== 'undefined' && module.exports) {
    T = require('./tiles.js');
  } else {
    T = window.Tiles;
  }

  function analyzeRun(tiles) {
    var jokerValues = {};
    if (tiles.length < 3) return { kind: 'run', valid: false, jokerValues: jokerValues, reason: 'run_short' };

    var reals = [];
    var jokers = [];
    for (var i = 0; i < tiles.length; i++) {
      (tiles[i].joker ? jokers : reals).push(tiles[i]);
    }
    if (reals.length === 0) return { kind: 'run', valid: false, jokerValues: jokerValues, reason: 'run_no_anchor' };

    var colorSet = {};
    for (var c = 0; c < reals.length; c++) colorSet[reals[c].color] = true;
    if (Object.keys(colorSet).length > 1) return { kind: 'run', valid: false, jokerValues: jokerValues, reason: 'run_multi_color' };

    var vals = reals.map(function (t) { return t.value; }).sort(function (a, b) { return a - b; });
    for (var v = 1; v < vals.length; v++) {
      if (vals[v] === vals[v - 1]) return { kind: 'run', valid: false, jokerValues: jokerValues, reason: 'run_duplicate' };
    }

    var minV = vals[0];
    var maxV = vals[vals.length - 1];
    var n = vals.length;
    var j = jokers.length;
    var total = tiles.length;
    var range = maxV - minV + 1;
    var gaps = range - n;
    if (gaps > j) return { kind: 'run', valid: false, jokerValues: jokerValues, reason: 'run_gaps' };

    var extensions = j - gaps;
    var leftRoom = minV - 1;
    var rightRoom = 13 - maxV;
    if (extensions > leftRoom + rightRoom) return { kind: 'run', valid: false, jokerValues: jokerValues, reason: 'run_range' };

    var extLeft = Math.min(extensions, leftRoom);
    var extRight = extensions - extLeft;
    if (extRight > rightRoom) {
      extRight = rightRoom;
      extLeft = extensions - extRight;
    }

    var realSet = {};
    for (var r = 0; r < vals.length; r++) realSet[vals[r]] = true;

    var start = minV - extLeft;
    var jk = 0;
    for (var value = start; value < start + total; value++) {
      if (!realSet[value]) {
        jokerValues[jokers[jk].id] = value;
        jk++;
      }
    }

    return { kind: 'run', valid: true, jokerValues: jokerValues, reason: null, start: start, length: total };
  }

  function analyzeGroup(tiles) {
    var jokerValues = {};
    if (tiles.length < 3 || tiles.length > 4) return { kind: 'group', valid: false, jokerValues: jokerValues, reason: 'group_len' };

    var reals = [];
    var jokers = [];
    for (var i = 0; i < tiles.length; i++) {
      (tiles[i].joker ? jokers : reals).push(tiles[i]);
    }
    if (reals.length === 0) return { kind: 'group', valid: false, jokerValues: jokerValues, reason: 'group_no_anchor' };

    var v0 = reals[0].value;
    for (var r = 1; r < reals.length; r++) {
      if (reals[r].value !== v0) return { kind: 'group', valid: false, jokerValues: jokerValues, reason: 'group_value' };
    }

    var colorSet = {};
    for (var c = 0; c < reals.length; c++) colorSet[reals[c].color] = true;
    if (Object.keys(colorSet).length !== reals.length) return { kind: 'group', valid: false, jokerValues: jokerValues, reason: 'group_color' };

    if (jokers.length > 4 - reals.length) return { kind: 'group', valid: false, jokerValues: jokerValues, reason: 'group_jokers' };

    for (var j = 0; j < jokers.length; j++) jokerValues[jokers[j].id] = v0;
    return { kind: 'group', valid: true, jokerValues: jokerValues, reason: null, value: v0 };
  }

  function analyzeMeld(tiles) {
    var run = analyzeRun(tiles);
    if (run.valid) return run;
    var group = analyzeGroup(tiles);
    if (group.valid) return group;
    return { kind: null, valid: false, jokerValues: run.jokerValues, reason: run.reason || group.reason || 'invalid' };
  }

  function isValidMeld(tiles) {
    return analyzeMeld(tiles).valid;
  }

  function canAdd(meld, tile) {
    return isValidMeld(meld.concat([tile]));
  }

  function canSwap(meld, joker, tile) {
    if (!joker || !joker.joker || !tile || tile.joker) return false;
    var rest = [];
    for (var i = 0; i < meld.length; i++) {
      if (meld[i].id !== joker.id) rest.push(meld[i]);
    }
    return isValidMeld(rest.concat([tile]));
  }

  function sortTiles(tiles, jokerValues) {
    var jv = jokerValues || analyzeMeld(tiles).jokerValues || {};
    var av = function (t) {
      if (t.joker) return jv[t.id] != null ? jv[t.id] : 99.5;
      return t.value;
    };
    var ac = function (t) {
      return t.joker ? 99 : T.COLOR_ORDER[t.color];
    };
    return tiles.slice().sort(function (a, b) {
      var da = av(a) - av(b);
      if (da !== 0) return da;
      return ac(a) - ac(b);
    });
  }

  function autoSplit(tiles) {
    var sorted = sortTiles(tiles);
    for (var k = 1; k < sorted.length; k++) {
      var left = sorted.slice(0, k);
      var right = sorted.slice(k);
      if (isValidMeld(left) && isValidMeld(right)) {
        return [left, right];
      }
    }
    return null;
  }

  function tileLabel(tile) {
    if (tile.joker) return 'Comodín';
    return tile.value + ' ' + T.COLOR_LABELS[tile.color];
  }

  var REASONS = {
    run_short: 'La escalera necesita al menos 3 fichas.',
    run_no_anchor: 'La escalera necesita al menos una ficha de número.',
    run_multi_color: 'La escalera usa más de un color.',
    run_duplicate: 'La escalera repite un número.',
    run_gaps: 'La escalera tiene demasiados huecos para sus comodines.',
    run_range: 'La escalera se sale del rango 1-13.',
    group_len: 'El grupo necesita 3 o 4 fichas.',
    group_no_anchor: 'El grupo necesita al menos una ficha de número.',
    group_value: 'El grupo mezcla valores distintos.',
    group_color: 'El grupo repite un color.',
    group_jokers: 'El grupo tiene demasiados comodines.'
  };

  function meldError(analysis) {
    return REASONS[analysis.reason] || 'Este meld no es válido.';
  }

  var api = {
    analyzeRun: analyzeRun,
    analyzeGroup: analyzeGroup,
    analyzeMeld: analyzeMeld,
    isValidMeld: isValidMeld,
    canAdd: canAdd,
    canSwap: canSwap,
    sortTiles: sortTiles,
    autoSplit: autoSplit,
    tileLabel: tileLabel,
    meldError: meldError
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.Rules = api;
})();
