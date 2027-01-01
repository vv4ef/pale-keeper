const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { start } = require('./harness');

// written by the last build before quests became data (save version 1)
const v1 = fs.readFileSync(path.join(__dirname, 'fixtures/save-v1.json'), 'utf8');

test('a version 1 save carries over, with the original kept', async () => {
  const g = await start({ storage: { paleKeeperSave: v1 } });
  try {
    const r = await g.run(() => ({ gold: keeper.gold, wood: keeper.resources.wood, quests: keeper.quests.data(), backup: JSON.parse(localStorage.getItem('paleKeeperSave.v1')).version }));
    assert.equal(r.gold, 321);
    assert.equal(r.wood, 9);
    assert.deepEqual(r.quests, { active: { ch4: [2, 1] }, done: ['ch1', 'ch2', 'ch3'], cool: {}, pinned: 'ch4', finished: 3 });
    assert.equal(r.backup, 1);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('unknown quest data is dropped, and a save survives a round trip', async () => {
  const g = await start();
  try {
    const clean = await g.run(() => keeper.quests.clean({ active: { zzz: [1], ch1: [99], b_shell: ['x'] }, done: ['nope', 'ch1', 'b_shell'], cool: { b_thorn: 1e9, q: 1 }, pinned: 'zzz', finished: -4 }));
    assert.deepEqual(clean, { active: { b_shell: [0] }, done: ['ch1'], cool: { b_thorn: 240 }, pinned: 'b_shell', finished: 0 });
    const trip = await g.run(() => {
      keeper.quests.accept('ch1'); keeper.saveGame(true); const text = localStorage.getItem('paleKeeperSave'), a = keeper.quests.data();
      keeper.resetSave(); const blank = keeper.quests.data(); localStorage.setItem('paleKeeperSave', text); keeper.loadGame();
      return { a, blank, b: keeper.quests.data(), version: JSON.parse(text).version };
    });
    assert.deepEqual(trip.b, trip.a);
    assert.deepEqual(trip.blank, { active: {}, done: [], cool: {}, pinned: null, finished: 0 });
    assert.equal(trip.version, 2);
  } finally { await g.close(); }
});
