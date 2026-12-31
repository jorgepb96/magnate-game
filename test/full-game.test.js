import assert from 'node:assert/strict';
import test from 'node:test';
import { runFullTest } from '../test-support/full-game.js';

test('partidas completas por red cubren todos los casos', async () => {
  const r = await runFullTest({ maxGames: 40 });
  assert.deepEqual(r.missing, []);
});
