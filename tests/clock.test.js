const { test } = require('node:test');
const assert = require('node:assert/strict');
const { start, PLAYER_KIT } = require('./harness');

test('the day moves on by itself, holds when it should, and is saved', async () => {
  const g = await start();
  try {
    await g.run(PLAYER_KIT);
    // run the clock to just short of the next hour, then give it half a second
    await g.run(() => { window.turn = () => { keeper.clock.t = keeper.clock.lengths[keeper.clock.hour] - .1; safe(); __step(30); return keeper.clock.hour; }; });
    const label = () => g.run(() => [keeper.clock.hour, document.getElementById('hour').textContent]);
    assert.deepEqual(await label(), [0, 'Morning']);
    assert.deepEqual(await g.run(() => [turn(), document.getElementById('notice').textContent]), [1, 'Dusk. The town is closing up.']);
    assert.deepEqual(await label(), [1, 'Dusk']);

    assert.equal(await g.run(() => { keeper.settings.open(); const h = turn(); document.getElementById('setClose').click(); return h; }), 1, 'a menu holds the clock');
    assert.equal(await g.run(() => turn()), 2);
    assert.equal(await g.run(() => turn()), 0, 'night gives way to morning');

    assert.equal(await g.run(() => {
      const b = keeper.boss; revive(b); tp(b.home.x, b.home.z + 4); keeper.engageBoss(); safe(); __step(30);
      const h = turn(); keeper.resetSave(); __step(5); return h;
    }), 0, 'the boss fight holds the clock');

    // resting skips ahead and starts the next hour from the top
    const rested = await g.run(() => {
      keeper.clock.t = 100; tp(30, 30); keeper.resources.wood = 10; keeper.craftCamp();
      for (let i = 0; i < 900 && !__t.restAtCamp(); i++) { safe(); __step(1); }
      return { hour: keeper.clock.hour, t: keeper.clock.t, settled: keeper.routines.list.every(v => v.state === 'act') };
    });
    assert.deepEqual(rested, { hour: 1, t: 0, settled: true });

    await g.run(() => { keeper.clock.t = 100; keeper.saveGame(true); });
    await g.reload();
    const back = await g.run(() => [keeper.clock.hour, Math.round(keeper.clock.t), document.getElementById('hour').textContent]);
    assert.deepEqual(back, [1, 100, 'Dusk']);

    // the setting stops the clock, survives a reload and a New Game
    await g.page.keyboard.press('o');
    await g.page.click('#dayClock');
    assert.equal(await g.run(() => document.getElementById('dayClock').textContent), 'Day clock: Held');
    await g.page.keyboard.press('Escape');
    await g.reload();
    await g.run(PLAYER_KIT);
    const held = await g.run(() => {
      keeper.resetSave(); __step(5); keeper.clock.t = keeper.clock.lengths[0] - .1; safe(); __step(60);
      return [keeper.clock.on, keeper.clock.hour];
    });
    assert.deepEqual(held, [false, 0]);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

// townsfolk are sent on while standing at their spots and while half way between them
test('when the hour turns, townsfolk walk to their new places', async () => {
  const g = await start();
  try {
    const trips = await g.run(() => {
      const k = keeper, R = k.routines.list, out = [];
      k.combat.hero.root.position.set(0, 0, 52);
      for (const from of [0, 1, 2]) for (const lead of [0, 9, 23, 41]) {
        k.clock.on = false; k.setTimeOfDay(from, true); __step(60 * lead);
        k.clock.on = true; k.clock.t = k.clock.lengths[from] - .001;
        const before = R.map(v => v.p.root.position.clone());
        __step(1);
        const log = R.map((v, i) => ({ name: v.name, from, lead, jump: v.p.root.position.distanceTo(before[i]), took: null, miss: null, stuck: 0, gaveUp: 0, goal: v.goal }));
        let slowest = 0;
        for (let f = 1; f < 60 * 100; f++) {
          const t0 = performance.now(); __step(1); slowest = Math.max(slowest, performance.now() - t0);
          R.forEach((v, i) => {
            const o = log[i]; if (o.took !== null) return;
            const q = v.p.root.position;
            o.stuck = Math.max(o.stuck, v.stuck || 0);
            if (v.goal !== o.goal) { o.gaveUp++; o.goal = v.goal; }
            if (v.state === 'act') { const s = v.round[v.goal]; o.took = f / 60; o.miss = Math.hypot(s[0] - q.x, s[1] - q.z); }
          });
          if (log.every(o => o.took !== null)) break;
        }
        out.push(...log.map(o => ({ ...o, slowest, hour: k.clock.hour })));
      }
      return out;
    });
    assert.equal(trips.length, 3 * 4 * 6);
    for (const v of trips) {
      const at = `${v.name}, leaving hour ${v.from} after ${v.lead}s:`;
      assert.equal(v.hour, (v.from + 1) % 3);
      assert.ok(v.jump < .3, `${at} jumped ${v.jump}`);
      assert.ok(v.took !== null, `${at} never arrived`);
      assert.equal(v.gaveUp, 0, `${at} gave up on a walk`);
      assert.ok(v.stuck < 1.5, `${at} stuck for ${v.stuck}s`);
      assert.ok(v.miss < .5, `${at} stopped ${v.miss} short`);
    }
    console.log('# longest walk', Math.max(...trips.map(v => v.took)).toFixed(1) + 's, slowest frame', Math.max(...trips.map(v => v.slowest)).toFixed(1) + 'ms');
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
