const { test } = require('node:test');
const assert = require('node:assert/strict');
const { start, PLAYER_KIT } = require('./harness');

// Chapters and town tasks are played through real actions where that is practical;
// repeatable bounties feed the same progress() call the game uses.
test('every quest and bounty can be accepted, finished and turned in', async () => {
  const g = await start();
  try {
    await g.run(PLAYER_KIT);
    const results = await g.run(() => {
      const k = keeper, Q = k.quests, done = {};
      const finish = id => { done[id] = Q.status(id) === 'ready' && !!Q.turnIn(id); };
      const run = (id, act) => { if (Q.accept(id)) { act(); finish(id); } else done[id] = false; };
      const feed = id => { for (const o of Q.config.find(q => q.id === id).objectives) if (o.type !== 'deliver') Q.progress(o.type, o.target === 'any' ? 'deer' : o.target, o.count, o.zone === 'woods' ? { x: 3, z: -45 } : { x: 37, z: -47 }); else k.resources[o.target] += o.count; };
      const camp = () => { for (const [x, z] of [[22, -2], [-24, 28], [36, 20], [-34, 40], [8, -20], [-40, 25]]) { tp(x, z); __step(20); k.resources.wood += 10; if (k.craftCamp()) { __step(90); return true; } } return false; };

      run('ch1', () => clearCamp('West meadow camp'));
      // Rook does this one. He is set down beside each patch, so the result does not hang on path finding.
      run('wren_rack', () => {
        for (const f of k.CAMPS.flatMap(c => c.members)) { f.on = false; f.g.visible = false; }
        for (const order of ['herb', 'wood']) for (let picked = 0; picked < 3; picked++) {
          const n = k.RESOURCES.find(r => r.type === order && r.away <= 0 && __t.inWoods(r));
          tp(n.x, n.z + 2); k.ally.g.position.set(n.x, 0, n.z + .4); k.setOrder(order, n);
          for (let i = 0; i < 900 && n.away <= 0; i++) { safe(); __step(1); }
        }
        k.setOrder('follow');
      });
      run('ch2', () => { Q.progress('gather', 'wood', 4); Q.progress('gather', 'herb', 3); });
      run('ch3', () => { Q.progress('hunt', 'deer', 2); tp(30, 30); __step(20); k.resources.wood += 20; k.resources.rawMeat += 2; k.craftCamp(); __step(60); k.cookMeal('skewer'); });
      run('ch4', () => {
        tp(-46, -2); k.combat.hero.root.rotation.y = -1.57; __step(20);
        for (let tries = 0; tries < 60 && Q.status('ch4') !== 'ready'; tries++) {
          if (!k.castFish()) { __step(30); continue; }
          for (let i = 0; i < 900 && k.fishing; i++) { if (k.fishing === 'bite') __t.fishPress(); else if (k.fishing === 'reel' && Math.abs(__t.fish.mark - .5) < .03) __t.fishPress(); __step(1); }
        }
      });
      run('tansy_supper', () => { Q.progress('fish', 'commonFish', 2); camp(); k.resources.commonFish++; k.cookMeal('common'); });
      run('ch5', () => { camp(); __t.restAtCamp(); __step(60); });
      run('ch6', () => { for (const f of k.CAMPS.flatMap(c => c.members)) if ((f.kind === 'shell' || f.kind === 'blossom') && Q.status('ch6') !== 'ready') kill(revive(f)); });
      run('ch7', () => { clearCamp('Glade camp'); clearCamp('Broken road camp'); });
      run('ch8', () => {
        const b = k.boss; revive(b); tp(b.home.x, b.home.z + 4); k.engageBoss(); __step(150);
        for (let n = 0; n < 400 && !b.dead && b.on; n++) { safe(); b.invuln = 0; tp(b.g.position.x, b.g.position.z + 3); __t.damage(b, 2000, false, k.combat.hero.root.position, 0); __step(5); }
      });
      for (const id of ['bram_hides', 'iolen_watch', 'wren_order', 'iolen_patrol', 'b_sweep', 'b_larder', 'b_shell', 'b_thorn', 'b_grudge', 'fern_lamps', 'fern_table', 'fern_flags', 'fern_supper']) run(id, () => feed(id));
      return { done, ids: Q.config.map(q => q.id) };
    });
    assert.equal(results.ids.length, 23);
    for (const id of results.ids) assert.equal(results.done[id], true, id);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('a full pack refuses the turn-in and takes nothing', async () => {
  const g = await start();
  try {
    const r = await g.run(() => {
      const k = keeper, Q = k.quests; Q.state.done.add('ch1'); Q.accept('b_sweep'); Q.progress('clear', 'x', 2); k.resources.healthPotion = 9999;
      const gold = k.gold, xp = k.xp, got = Q.turnIn('b_sweep'), kept = [k.gold === gold, k.xp === xp, Q.status('b_sweep')];
      k.resources.healthPotion = 0; return { got, kept, after: !!Q.turnIn('b_sweep') };
    });
    assert.deepEqual(r, { got: false, kept: [true, true, 'ready'], after: true });
  } finally { await g.close(); }
});
