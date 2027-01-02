const { test } = require('node:test');
const assert = require('node:assert/strict');
const { start, PLAYER_KIT } = require('./harness');

test('a new player is shown one tip at a time and led to the noticeboard', async () => {
  const g = await start();
  try {
    const first = await g.run(() => ({
      tip: keeper.tips.now, text: document.getElementById('hint').textContent,
      title: document.getElementById('trackName').textContent, goal: document.getElementById('trackGoal').textContent,
    }));
    assert.equal(first.tip, 'move');
    assert.match(first.text, /WASD/);
    assert.equal(first.title, 'Welcome to Oakhaven');
    assert.equal(first.goal, 'Read the noticeboard');

    await g.page.keyboard.down('w');
    await g.run(() => __step(90));
    await g.page.keyboard.up('w');
    const moved = await g.run(() => { __step(30); return { tip: keeper.tips.now, seen: keeper.tips.seen }; });
    assert.ok(moved.seen.includes('move'), 'walking retires the walking tip');
    assert.equal(moved.tip, 'board');

    // walk off: the arrow points back while the board is out of view
    const away = await g.run(() => { keeper.combat.hero.root.position.set(-40, 0, 2); __step(90); return !document.getElementById('guide').hidden; });
    assert.ok(away, 'arrow shows when the board is off screen');

    const accepted = await g.run(() => {
      keeper.combat.hero.root.position.set(3, 0, 45); keeper.quests.accept('ch1'); __step(40);
      return { title: document.getElementById('trackName').textContent, seen: keeper.tips.seen };
    });
    assert.equal(accepted.title, 'The West Meadow');
    assert.ok(accepted.seen.includes('board'));

    const off = await g.run(() => {
      keeper.tips.set(false); keeper.combat.hero.root.position.set(-40, 0, 2); __step(90);
      return [document.getElementById('hint').classList.contains('gone'), document.getElementById('guide').hidden];
    });
    assert.deepEqual(off, [true, true], 'tips off hides the tip and the arrow');

    const kept = await g.run(() => { keeper.resetSave(); __step(40); return { seen: keeper.tips.seen, on: keeper.tips.on }; });
    assert.deepEqual(kept, { seen: [], on: false }, 'New Game forgets what was seen and keeps tips off');
    await g.page.keyboard.press('o');
    await g.page.click('#tipsAgain');
    const again = await g.run(() => { __step(40); return [keeper.tips.on, keeper.tips.now]; });
    assert.deepEqual(again, [true, 'move'], 'Show tips again turns them back on');
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('someone with progress from before tips existed is not lectured', async () => {
  const first = await start();
  let save;
  try { save = await first.run(() => { keeper.gold = 120; keeper.saveGame(true); return localStorage.getItem('paleKeeperSave'); }); }
  finally { await first.close(); }
  const g = await start({ storage: { paleKeeperSave: save } });
  try {
    const now = await g.run(() => { __step(30); return { tip: keeper.tips.now, n: keeper.tips.seen.length, all: keeper.tips.list.length, gold: keeper.gold }; });
    assert.equal(now.gold, 120);
    assert.equal(now.n, now.all);
    assert.equal(now.tip, null);
  } finally { await g.close(); }
});

// each tip is tried on its own: every other one is marked as learned, then its moment is set up
test('every tip appears at its moment and is retired by doing the thing', async () => {
  const g = await start();
  try {
    await g.run(PLAYER_KIT);
    const ids = await g.run(() => keeper.tips.list.map(t => t.id));
    assert.deepEqual(ids, ['potion', 'ward', 'swipe', 'dodge', 'spell', 'move', 'board', 'journal', 'fish', 'gather', 'camp', 'rook', 'lantern', 'pale']);

    const shown = await g.run(() => {
      const k = keeper, h = k.combat.hero.root, out = {};
      const foe = () => { const f = revive(k.CAMPS.find(c => c.name === 'West meadow camp').members[0]); tp(f.g.position.x, f.g.position.z + 6); safe(); };
      const set = {
        potion: () => { tp(0, 45); k.resources.healthPotion = 1; k.combat.heroHp = 1; },
        swipe: foe, dodge: foe,
        ward: () => { const c = k.CAMPS.find(c => c.name === 'East meadow camp'), w = revive(c.members.find(f => f.kind === 'warden')), t = revive(c.members.find(f => f !== w)); w.state = 'chase'; w.ward = t; t.wardBy = w; tp(w.g.position.x, w.g.position.z + 7); safe(); },
        spell: foe,
        move: () => tp(0, 45),
        board: () => tp(0, 45),
        journal: () => { tp(0, 45); k.quests.accept('ch1'); },
        fish: () => { tp(-46, -2); h.rotation.y = -1.57; },
        gather: () => { const n = k.RESOURCES.find(n => n.away <= 0); tp(n.x + 1, n.z); safe(); },
        camp: () => { tp(30, 30); k.resources.wood = 5; safe(); },
        rook: () => { tp(0, 45); k.setLevel(2); },
        lantern: () => { const l = k.pale.list[0]; tp(l.x, l.z - 18); safe(); },
        pale: () => { tp(0, 45); k.setLevel(2); },
      };
      for (const t of k.tips.list) {
        k.resetSave(); __step(10);
        for (const other of k.tips.list) if (other.id !== t.id) k.tips.learn(other.id);
        set[t.id](); __step(40);
        const el = document.getElementById('hint');
        out[t.id] = { now: k.tips.now, visible: !el.classList.contains('gone'), text: el.textContent };
      }
      return out;
    });
    for (const id of ids) {
      assert.equal(shown[id].now, id, id + ' did not come up');
      assert.ok(shown[id].visible && shown[id].text.length > 10, id + ' has no text on screen');
    }

    // doing the thing retires it at once
    const after = await g.run(() => {
      const k = keeper; k.resetSave(); __step(10);
      const f = revive(k.CAMPS[0].members[0]); tp(f.g.position.x, f.g.position.z + 6); safe(); __step(40);
      return k.tips.now;
    });
    assert.equal(after, 'swipe', 'fighting comes before walking and the noticeboard');
    await g.page.keyboard.press('Space');
    const next = await g.run(() => { safe(); __step(40); return [keeper.tips.now, keeper.tips.seen.includes('swipe')]; });
    assert.deepEqual(next, ['dodge', true]);

    // a tip nobody follows goes away by itself
    const timedOut = await g.run(() => {
      keeper.resetSave(); tp(0, 45); __step(20); const first = keeper.tips.now; __step(60 * 18);
      return [first, keeper.tips.seen.includes(first)];
    });
    assert.deepEqual(timedOut, ['move', true]);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
