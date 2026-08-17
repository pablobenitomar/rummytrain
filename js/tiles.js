(function () {
  'use strict';

  var COLORS = ['red', 'blue', 'yellow', 'black'];
  var COLOR_ORDER = { red: 0, blue: 1, yellow: 2, black: 3 };
  var COLOR_LABELS = { red: 'rojo', blue: 'azul', yellow: 'amarillo', black: 'negro' };
  var COLOR_NAMES = { red: 'Rojo', blue: 'Azul', yellow: 'Amarillo', black: 'Negro' };

  var seq = 0;

  function makeTile(color, value) {
    return { id: ++seq, color: color, value: value, joker: false };
  }

  function makeJoker() {
    return { id: ++seq, color: null, value: null, joker: true };
  }

  function cloneTile(t) {
    var c = t.joker ? makeJoker() : makeTile(t.color, t.value);
    c.id = t.id;
    return c;
  }

  function buildDeck() {
    var deck = [];
    for (var copy = 0; copy < 2; copy++) {
      for (var i = 0; i < COLORS.length; i++) {
        for (var v = 1; v <= 13; v++) {
          deck.push(makeTile(COLORS[i], v));
        }
      }
    }
    deck.push(makeJoker());
    deck.push(makeJoker());
    return deck;
  }

  function countMap(tiles) {
    var m = new Map();
    for (var i = 0; i < tiles.length; i++) {
      var t = tiles[i];
      var key = t.joker ? 'joker' : t.color + ':' + t.value;
      m.set(key, (m.get(key) || 0) + 1);
    }
    return m;
  }

  function isLegalTileMultiset(tiles) {
    var m = countMap(tiles);
    var it = m.entries();
    var e;
    while (!(e = it.next()).done) {
      if (e.value[0] === 'joker') {
        if (e.value[1] > 2) return false;
      } else if (e.value[1] > 2) {
        return false;
      }
    }
    return true;
  }

  var api = {
    COLORS: COLORS,
    COLOR_ORDER: COLOR_ORDER,
    COLOR_LABELS: COLOR_LABELS,
    COLOR_NAMES: COLOR_NAMES,
    makeTile: makeTile,
    makeJoker: makeJoker,
    cloneTile: cloneTile,
    buildDeck: buildDeck,
    countMap: countMap,
    isLegalTileMultiset: isLegalTileMultiset
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.Tiles = api;
})();
