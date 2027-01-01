const { test } = require('node:test');
const assert = require('node:assert/strict');
const { start, PLAYER_KIT } = require('./harness');

const HELPERS = () => {
  const k = keeper;
  window.folk = name => __t.NEIGHBOURS.find(v => v.name === name);
  // stand beside a neighbour, talk, and press the button on the card
  window.talk = (name, button) => {
    const v = folk(name), q = v.p.root.position;
    for (const [dx, dz] of [[0, 1.4], [1.4, 0], [-1.4, 0], [0, -1.4]]) {
      tp(q.x + dx, q.z + dz); safe();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true }));
      if (__t.menu === 'quest' && document.getElementById('questTitle').textContent === name) break;
      if (__t.menu) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    }
    const b = document.querySelector('#questBody [data-key="' + button + '"]');
    if (!b) return false;
    b.click(); document.getElementById('questClose').click(); __step(5); return true;
  };
  window.cookTwo = () => {
    tp(30, 30); k.resources.wood += 10; k.resources.rawMeat += 4; __step(30);
    for (let i = 0; i < 40 && !k.craftCamp(); i++) { tp(30 + i % 5, 30 - i % 7); __step(5); }
    __step(90); k.cookMeal('skewer'); __step(5); k.cookMeal('skewer'); __step(5);
  };
};

test('the Fernhollow tasks add a piece to the green each time', async () => {
  const g = await start();
  try {
    await g.run(PLAYER_KIT); await g.run(HELPERS);
    const run = await g.run(() => {
      const k = keeper, Q = k.quests, out = [];
      k.clock.on = false;
      const table = () => __t.blockedAt(50.4, 55.6, .3);
      out.push(['start', k.feast.join(), table(), Q.status('fern_table')]);

      talk('Dunn', 'accept:fern_lamps'); k.resources.wood = 4; Q.progress('gather', 'herb', 2);
      talk('Dunn', 'turnin:fern_lamps'); __step(100);
      out.push(['lamps', k.feast.join(), table(), Q.status('fern_table'), k.resources.wood]);

      talk('Hew', 'accept:fern_table'); Q.progress('hunt', 'deer', 2); k.resources.wood = 5;
      talk('Hew', 'turnin:fern_table'); __step(100);
      out.push(['table', k.feast.join(), table(), Q.status('fern_supper')]);

      talk('Maren', 'accept:fern_flags'); Q.progress('gather', 'herb', 4, { x: 3, z: -45 }); k.resources.herb = 4;
      talk('Maren', 'turnin:fern_flags'); __step(20);
      out.push(['flags', k.feast.join(), table(), Q.status('fern_supper'), document.getElementById('notice').textContent]);

      talk('Orla', 'accept:fern_supper'); clearCamp('East meadow camp'); cookTwo();
      const ready = Q.status('fern_supper');
      talk('Orla', 'turnin:fern_supper'); __step(20);
      out.push(['supper', k.feast.join(), table(), ready, Q.status('fern_supper')]);
      return out;
    });
    assert.deepEqual(run[0], ['start', '', false, 'locked']);
    assert.deepEqual(run[1], ['lamps', 'fern_lamps', false, 'available', 0]);
    assert.deepEqual(run[2], ['table', 'fern_lamps,fern_table', true, 'locked']);
    assert.deepEqual(run[3].slice(0, 4), ['flags', 'fern_lamps,fern_table,fern_flags', true, 'available']);
    assert.match(run[3][4], /Orla has something to say/);
    assert.deepEqual(run[4], ['supper', 'fern_lamps,fern_table,fern_flags,fern_supper', true, 'ready', 'done']);

    // the pieces come back with the save, and leave with a New Game
    await g.run(() => keeper.saveGame(true));
    await g.reload();
    assert.deepEqual(await g.run(() => [keeper.feast.length, __t.blockedAt(50.4, 55.6, .3)]), [4, true]);
    assert.deepEqual(await g.run(() => { keeper.resetSave(); __step(10); return [keeper.feast.length, __t.blockedAt(50.4, 55.6, .3)]; }), [0, false]);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('after the supper the neighbours walk to the table for the evening and home again', async () => {
  const g = await start();
  try {
    await g.run(PLAYER_KIT); await g.run(HELPERS);
    await g.run(() => {
      const k = keeper;
      for (const id of ['fern_lamps', 'fern_table', 'fern_flags', 'fern_supper']) k.quests.state.done.add(id);
      k.quests.state.rev++; __step(5); tp(50, 63);
      // turn the hour and follow every neighbour until each has reached a place in the new round
      window.turnAndFollow = lead => {
        const N = __t.NEIGHBOURS; k.clock.on = false; __step(60 * lead); tp(50, 63);
        k.clock.on = true; k.clock.t = k.clock.lengths[k.clock.hour] - .001;
        const before = N.map(v => v.p.root.position.clone()), rounds = N.map(v => v.round);
        __step(1); k.clock.on = false;
        const log = N.map((v, i) => ({ name: v.name, moved: v.round !== rounds[i], jump: v.p.root.position.distanceTo(before[i]), took: v.round === rounds[i] ? 0 : null, stuck: 0, gaveUp: 0, goal: v.goal }));
        for (let f = 1; f < 60 * 60; f++) {
          __step(1);
          N.forEach((v, i) => {
            const o = log[i]; if (o.took !== null) return;
            o.stuck = Math.max(o.stuck, v.stuck || 0);
            if (v.goal !== o.goal) { o.gaveUp++; o.goal = v.goal; }
            if (v.state === 'act') { const s = v.round[v.goal], q = v.p.root.position; o.took = f / 60; o.miss = Math.hypot(s[0] - q.x, s[1] - q.z); }
          });
          if (log.every(o => o.took !== null)) break;
        }
        return { hour: k.clock.hour, log, routine: N.map(v => v.routine), seated: N.filter(v => v.round[0][2] === 'sit').length };
      };
    });

    for (const [day, lead] of [[1, 5], [2, 23]]) {
      for (const hour of [1, 2, 0]) {
        const r = await g.run(l => turnAndFollow(l), lead);
        const when = `day ${day}, turning to hour ${hour},`;
        assert.equal(r.hour, hour, when);
        assert.equal(r.seated >= 6, hour > 0, when + ' seated ' + r.seated);
        assert.ok(r.routine.every(x => x === (hour ? 'At the supper' : 'Fernhollow')), when);
        for (const v of r.log) {
          assert.equal(v.moved, hour !== 2, `${when} ${v.name} new round`);
          if (!v.moved) continue;
          assert.ok(v.jump < .3, `${when} ${v.name} jumped ${v.jump}`);
          assert.ok(v.took !== null, `${when} ${v.name} never arrived`);
          assert.equal(v.gaveUp, 0, `${when} ${v.name} gave up on the walk`);
          assert.ok(v.stuck < 1.5, `${when} ${v.name} stuck for ${v.stuck}s`);
          assert.ok(v.miss < .5, `${when} ${v.name} stopped ${v.miss} short`);
        }
      }
    }

    // a save made in the evening loads with everyone already at the table
    await g.run(() => { keeper.setTimeOfDay(2, true); __step(5); keeper.saveGame(true); });
    await g.reload(); await g.run(HELPERS);
    const loaded = await g.run(() => { __step(5); return __t.NEIGHBOURS.filter(v => v.state === 'act' && v.round[0][2] === 'sit' && Math.hypot(v.p.root.position.x - v.round[0][0], v.p.root.position.z - v.round[0][1]) < .5).length; });
    assert.equal(loaded, 6);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
