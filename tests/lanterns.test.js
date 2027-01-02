const { test } = require('node:test');
const assert = require('node:assert/strict');
const { start, PLAYER_KIT } = require('./harness');

const HELPERS = () => {
  const k = keeper;
  k.clock.on = false;
  window.L = id => k.pale.list.find(l => l.id === id);
  window.at = () => k.combat.hero.root.position;
  window.seconds = s => __step(Math.round(s * 60));
  window.press = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true }));
  // walk the keeper to a point on foot, going round anything in the road
  window.walk = (x, z, limit = 12, until = () => false) => {
    for (let t = 0; t < limit * 10; t++) {
      if (Math.hypot(at().x - x, at().z - z) < .5 || until()) return true;
      k.goto(x, z); __step(6);
    }
    return Math.hypot(at().x - x, at().z - z) < 1;
  };
  window.flameAt = id => L(id).play.spots[L(id).play.i];
};

async function open(opts) {
  const g = await start(opts);
  await g.run(PLAYER_KIT); await g.run(HELPERS);
  return g;
}

test('every lantern and its pieces stand on open, walkable ground', async () => {
  const g = await open();
  try {
    const bad = await g.run(() => keeper.pale.list.flatMap(l => {
      const out = [];
      for (const [i, s] of (l.play.spots || []).entries()) {
        if (!__t.walkable(s.x, s.z) || Math.abs(s.x) > 78 || Math.abs(s.z) > 78) out.push(l.id + ' spot ' + i + ' off the map');
        // bowls are solid themselves
        if (l.puzzle !== 'bowls' && __t.blockedAt(s.x, s.z, .42)) out.push(l.id + ' spot ' + i + ' blocked');
        for (const [j, o] of l.play.spots.entries()) if (j > i && Math.hypot(s.x - o.x, s.z - o.z) < 2.5) out.push(l.id + ' spots ' + i + ' and ' + j + ' crowded');
      }
      if (keeper.CAMPS.some(c => Math.hypot(c.x - l.x, c.z - l.z) < 20)) out.push(l.id + ' too near a camp');
      return out;
    }));
    assert.deepEqual(bad, []);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('the wandering flame is lit by following it on foot', async () => {
  const g = await open();
  try {
    const out = await g.run(() => {
      const l = L('ember');
      tp(l.x, l.z - 6); safe(); seconds(.5);
      const hops = [];
      for (let n = 0; n < 8 && !keeper.pale.lit.has('ember'); n++) {
        const s = flameAt('ember'), before = l.play.i;
        walk(s.x, s.z, 12, () => l.play.i !== before || l.play.fly > 0);
        hops.push(l.play.i); seconds(1);
      }
      return { lit: keeper.pale.lit.has('ember'), hops, hp: keeper.state.hp, max: keeper.state.maxHp };
    });
    assert.ok(out.lit, 'lit after following: ' + out.hops);
    assert.deepEqual(out.hops.slice(0, 3), [1, 2, 3]);
    assert.equal(out.hp, out.max, 'lighting it heals in full');
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('the skittish flame flees loud steps and is caught by creeping', async () => {
  const g = await open();
  try {
    const out = await g.run(() => {
      const l = L('shy'), caught = () => keeper.pale.lit.has('shy') || l.play.fly > 0;
      tp(l.x, l.z); safe(); tp(l.x + (0 - l.x) * .12, l.z + (0 - l.z) * .12); seconds(.5);
      // walking straight at it, over and over
      for (let n = 0; n < 6; n++) { const s = flameAt('shy'); walk(s.x, s.z, 3, () => l.play.i !== l.play.spots.indexOf(s)); seconds(.3); }
      const loud = { caught: caught(), startled: l.play.startled };
      document.getElementById('bSneak').click();
      for (let n = 0; n < 6 && !caught(); n++) { const s = flameAt('shy'); walk(s.x, s.z, 20, caught); seconds(1); }
      seconds(1.5);
      return { loud, lit: keeper.pale.lit.has('shy') };
    });
    assert.ok(!out.loud.caught, 'never caught while walking');
    assert.ok(out.loud.startled >= 2, 'it darted off: ' + out.loud.startled);
    assert.ok(out.lit, 'caught while sneaking');
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('the three bowls light the lantern when touched in the order shown', async () => {
  const g = await open();
  try {
    const out = await g.run(() => {
      const l = L('bowls'), P = l.play;
      const stand = i => { const s = P.spots[i], d = Math.hypot(l.x - s.x, l.z - s.z); tp(s.x + (l.x - s.x) / d * 1.1, s.z + (l.z - s.z) / d * 1.1); safe(); seconds(.2); };
      const touch = i => { stand(i); press(); seconds(.2); };
      stand(0); seconds(5);
      const seq = P.seq.slice(), listening = P.show < 0;
      // one wrong bowl first
      touch((seq[0] + 1) % 3);
      const afterWrong = { got: P.got, showing: P.show >= 0, lit: keeper.pale.lit.has('bowls') };
      seconds(5);
      for (const i of seq) touch(i);
      return { seq, listening, afterWrong, lit: keeper.pale.lit.has('bowls') };
    });
    assert.equal(out.seq.length, 4);
    assert.ok(out.seq.every((v, i) => !i || v !== out.seq[i - 1]), 'no bowl twice running: ' + out.seq);
    assert.ok(out.listening);
    assert.deepEqual(out.afterWrong, { got: 0, showing: true, lit: false });
    assert.ok(out.lit);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('the twin plates need the keeper on one and Rook on the other', async () => {
  const g = await open();
  try {
    const out = await g.run(() => {
      const l = L('plates'), [a, b] = l.play.spots, k = keeper;
      // the lantern stands between the plates, so the keeper goes round it
      const side = { x: l.x - l.x * .04, z: l.z - l.z * .04 }, cross = to => { walk(side.x, side.z, 8); walk(to.x, to.z, 8); };
      tp(a.x, a.z); k.ally.g.position.set(a.x + 2, 0, a.z + 1); safe(); seconds(1);
      // following is not enough, even walking between the two
      cross(b); seconds(2); cross(a); seconds(2);
      const following = k.pale.lit.has('plates');
      k.setOrder('stay'); seconds(4);
      const onPlate = Math.min(...l.play.spots.map(s => Math.hypot(k.ally.g.position.x - s.x, k.ally.g.position.z - s.z)));
      const his = Math.hypot(k.ally.g.position.x - a.x, k.ally.g.position.z - a.z) < 1.4 ? b : a;
      cross(his); seconds(1);
      return { following, onPlate, lit: k.pale.lit.has('plates') };
    });
    assert.ok(!out.following, 'a following Rook does not hold a plate');
    assert.ok(out.onPlate < 1.4, 'Rook steps on to a plate: ' + out.onPlate);
    assert.ok(out.lit);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('each lit lantern makes the keeper mend faster, only out of a fight, and it is saved', async () => {
  const g = await open();
  try {
    const out = await g.run(() => {
      const k = keeper;
      // open meadow, far from camps, villages and lanterns
      const gain = () => { tp(-70, 50); k.combat.heroHp = 20; seconds(10); const d = k.state.hp - 20; return d / k.state.maxHp; };
      const none = gain();
      for (const l of k.pale.list.slice(0, 2)) k.pale.lit.add(l.id);
      const two = gain();
      // a blow stops it for a few seconds
      tp(-70, 50); seconds(5); k.combat.heroHp = 60; k.hurt(5, -69, 50); const low = k.state.hp; seconds(3);
      const justHit = k.state.hp - low; seconds(3);
      const later = k.state.hp - low;
      // standing beside a lit lantern is much quicker
      const l = k.pale.list[0]; tp(l.x + 1.5, l.z); k.combat.heroHp = 20; seconds(3);
      const beside = (k.state.hp - 20) / k.state.maxHp;
      k.saveGame(true);
      return { none, two, justHit, later, beside };
    });
    assert.equal(out.none, 0);
    assert.ok(out.two > .11 && out.two < .125, 'two lanterns give 1.2% a second: ' + out.two);
    assert.equal(out.justHit, 0, 'no mending straight after a blow');
    assert.ok(out.later > 0);
    assert.ok(out.beside > .35, 'quick beside a lit lantern: ' + out.beside);
    await g.reload(); await g.run(HELPERS);
    const kept = await g.run(() => [...keeper.pale.lit]);
    assert.deepEqual(kept, ['ember', 'shy']);
    await g.run(() => keeper.resetSave());
    assert.deepEqual(await g.run(() => [...keeper.pale.lit]), []);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
