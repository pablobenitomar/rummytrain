(function () {
  'use strict';

  var T, R, G;
  if (typeof module !== 'undefined' && module.exports) {
    T = require('./tiles.js');
    R = require('./rules.js');
    G = require('./generator.js');
  } else {
    T = window.Tiles;
    R = window.Rules;
    G = window.Generator;
  }

  function findTileInState(puzzle, tileId) {
    for (var i = 0; i < puzzle.board.length; i++) {
      for (var j = 0; j < puzzle.board[i].tiles.length; j++) {
        if (puzzle.board[i].tiles[j].id === tileId) return puzzle.board[i].tiles[j];
      }
    }
    for (var k = 0; k < puzzle.hand.length; k++) {
      if (puzzle.hand[k].id === tileId) return puzzle.hand[k];
    }
    return null;
  }

  function verifyPuzzle(puzzle) {
    if (!puzzle || !puzzle.board || !puzzle.hand || !puzzle.solution) return false;
    for (var i = 0; i < puzzle.board.length; i++) {
      if (!R.isValidMeld(puzzle.board[i].tiles)) return false;
    }
    return G.verifySolution(puzzle.board, puzzle.hand, puzzle.solution);
  }

  function actionDescription(action) {
    var parts = [];
    if (action.type === 'add') {
      parts.push('Coloca una ficha en el meld indicado.');
    } else if (action.type === 'lift') {
      parts.push('Levanta una ficha del tablero.');
    } else if (action.type === 'swap') {
      parts.push('Reemplaza un comodín por una ficha propia.');
    } else if (action.type === 'create') {
      parts.push('Crea un meld nuevo con ' + action.tileIds.length + ' fichas.');
    } else if (action.type === 'splitLift') {
      parts.push('Levanta una ficha del centro de un meld: se dividirá en dos.');
    }
    return parts.join(' ');
  }

  function solutionStepsWithLabels(puzzle) {
    var steps = [];
    for (var i = 0; i < puzzle.solution.length; i++) {
      steps.push({ index: i + 1, action: puzzle.solution[i], text: actionDescription(puzzle.solution[i]) });
    }
    return steps;
  }

  var api = {
    verifyPuzzle: verifyPuzzle,
    actionDescription: actionDescription,
    solutionStepsWithLabels: solutionStepsWithLabels,
    findTileInState: findTileInState
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.Solver = api;
})();
