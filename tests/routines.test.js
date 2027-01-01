const { test } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./harness');

test('townsfolk reach their spots at every hour without getting stuck', async () => {
  const g = await start();
  try {
    for (let time = 0; time < 3; time++) {
      const folk = await g.run(time => {
        const R = keeper.routines.list; keeper.clock.on = false; keeper.combat.hero.root.position.set(0, 0, 52); keeper.setTimeOfDay(time);
        const log = R.map(v => ({ name: v.name, last: v.state, arrived: 0, stuck: 0, miss: 0 }));
        for (let i = 0; i < 60 * 150; i++) {
          __step(1);
          R.forEach((v, j) => {
            const o = log[j], q = v.p.root.position;
            if (v.state === 'act' && o.last === 'walk') { const s = v.round[v.goal]; o.arrived++; o.miss = Math.max(o.miss, Math.hypot(s[0] - q.x, s[1] - q.z)); }
            o.last = v.state; o.stuck = Math.max(o.stuck, v.stuck || 0);
          });
        }
        return log.map(o => ({ ...o, spots: R.find(v => v.name === o.name).round.length }));
      }, time);
      assert.ok(folk.length >= 6, 'townsfolk found: ' + folk.length);
      for (const v of folk) {
        assert.ok(v.stuck < 1.5, `${v.name} at hour ${time} stuck for ${v.stuck}s`);
        assert.ok(v.miss < 0.5, `${v.name} at hour ${time} stopped ${v.miss} short`);
        if (v.spots > 1) assert.ok(v.arrived > 0, `${v.name} at hour ${time} never arrived`);
      }
    }
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
