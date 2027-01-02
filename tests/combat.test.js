const { test } = require('node:test');
const assert = require('node:assert/strict');
const { start, PLAYER_KIT } = require('./harness');

// a camp cut down to the members a check needs, with Rook wherever the check puts him
const HELPERS = () => {
  const k = keeper;
  window.camp = name => k.CAMPS.find(c => c.name === name).members;
  window.warden = name => camp(name).find(f => f.kind === 'warden');
  window.only = list => { for (const f of k.CAMPS.flatMap(c => c.members)) { f.on = false; f.g.visible = false; f.wardBy = null; } list.forEach(revive); };
  window.bench = () => { k.setOrder('stay'); k.ally.post.set(0, 0, 46); k.ally.g.position.set(0, 0, 46); k.setStance('passive'); };
  window.until = (frames, done) => { for (let i = 0; i < frames; i++) { safe(); __step(1); if (done()) return true; } return false; };
  window.hit = (f, n) => { f.invuln = 0; const before = f.hp; __t.damage(f, n, false, k.combat.hero.root.position, 0); return before - f.hp; };
  // stand off from the camp until the warden has shielded its friend
  window.shielded = () => {
    const w = warden('East meadow camp'), friend = camp('East meadow camp').find(f => !f.kind);
    only([w, friend]); bench(); tp(w.home.x, w.home.z + 7.5);
    return { w, friend, ok: until(900, () => w.ward === friend) };
  };
};

test('a Bud Warden shields its friend, and a blow on the Warden breaks the hold', async () => {
  const g = await start();
  try {
    await g.run(PLAYER_KIT); await g.run(HELPERS);
    const r = await g.run(() => {
      const k = keeper, out = {};
      let { w, friend, ok } = shielded(); __step(2);
      out.cast = [ok, friend.wardBy === w, w.wardFx.visible, w.beads.visible];
      // the bubble has to sit on the friend, at its own size
      const dome = w.dome; w.wardFx.updateMatrixWorld(); const m = dome.matrixWorld.elements;
      out.onFriend = [Math.hypot(m[12] - friend.g.position.x, m[14] - friend.g.position.z) < .05, m[0] > .9];
      out.shielded = hit(friend, 100);
      hit(w, 1); __step(2);
      out.broken = [w.ward, friend.wardBy, w.state, +w.t.toFixed(1), w.wardFx.visible];
      out.open = hit(friend, 100);
      out.again = until(900, () => w.ward === friend);

      // a spell keeps it quiet far longer than a plain blow
      k.owned.spells.add('frost'); tp(w.g.position.x, w.g.position.z + 2.5); k.castSpell('frost'); until(30, () => false);
      out.frost = [w.state, w.t > 4, w.ward];

      // the Spirit Bolt only hushes it briefly
      ({ w, friend } = shielded()); friend.on = false; friend.g.visible = false;
      w.g.position.set(w.home.x, 0, w.home.z); tp(w.home.x, w.home.z + 6); const hp = w.hp;
      k.shootBolt(w.g.position); until(60, () => w.hp < hp);
      out.bolt = [w.hp < hp, w.state, w.t <= 1.5];

      // it cannot shield from beyond the grave
      ({ w, friend } = shielded()); kill(w); __step(30);
      out.dead = [friend.wardBy, w.wardFx.visible, hit(friend, 50)];

      ({ w, friend } = shielded()); k.resetSave(); __step(10);
      out.reset = [w.ward, friend.wardBy, w.wardFx.visible, w.beads.visible];
      return out;
    });
    assert.deepEqual(r.cast, [true, true, true, true]);
    assert.deepEqual(r.onFriend, [true, true]);
    assert.equal(r.shielded, 25, 'a shielded friend takes a quarter');
    assert.deepEqual(r.broken, [null, null, 'stun', 1.5, false]);
    assert.equal(r.open, 100);
    assert.equal(r.again, true, 'it casts again once it recovers');
    assert.deepEqual(r.frost, ['stun', true, null]);
    assert.deepEqual(r.bolt, [true, 'stun', true]);
    assert.deepEqual(r.dead, [null, false, 50]);
    assert.deepEqual(r.reset, [null, null, false, false]);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('each of Rook\'s stances does its own job', async () => {
  const g = await start();
  try {
    await g.run(PLAYER_KIT); await g.run(HELPERS);
    const r = await g.run(() => {
      const k = keeper, A = k.ally, out = {};
      // Aggressive: goes past the front line to the Warden
      let list = camp('East meadow camp'), w = warden('East meadow camp'); only(list);
      list.forEach(f => { f.max = f.hp = 1e6; });
      k.setOrder('follow'); k.setStance('aggressive'); tp(w.home.x, w.home.z + 9); A.g.position.set(w.home.x + 1, 0, w.home.z + 9);
      const picks = []; until(240, () => { if (A.target) picks.push(A.target === w); return false; });
      out.aggressive = [picks.length > 0, picks.filter(Boolean).length / picks.length];

      // wind-ups broken by Rook's blows, stance by stance
      for (const stance of ['defensive', 'aggressive', 'passive']) {
        k.resetSave(); __step(10);
        list = camp('West meadow camp'); only(list); list.forEach(f => { f.max = f.hp = 1e6; });
        const c = list[0].home; k.setOrder('follow'); k.setStance(stance); tp(c.x - 2, c.z + 1); A.g.position.set(c.x - 1, 0, c.z + 1);
        const was = list.map(f => f.state); let stopped = 0, blows = 0, swing = 0;
        until(60 * 20, () => {
          A.hp = A.stats.hp;
          list.forEach((f, i) => { if (was[i] !== 'stun' && f.state === 'stun') stopped++; was[i] = f.state; });
          if (A.swing > swing) blows++; swing = A.swing; return false;
        });
        out[stance + 'Fight'] = { stopped, blows };
      }

      // Passive: never fights, and mends the keeper
      k.resetSave(); __step(10); only([]); k.setOrder('follow'); k.setStance('passive');
      tp(-30, 30); A.g.position.set(-29, 0, 30); k.combat.heroHp = 50; __step(60 * 7);
      out.mend = k.combat.heroHp;
      k.setStance('defensive'); k.combat.heroHp = 50; __step(60 * 7);
      out.noMend = k.combat.heroHp;
      return out;
    });
    assert.ok(r.aggressive[0] && r.aggressive[1] > .9, 'Aggressive picks the Warden ' + r.aggressive);
    assert.ok(r.defensiveFight.stopped >= 2, 'Defensive breaks wind-ups: ' + r.defensiveFight.stopped);
    assert.equal(r.aggressiveFight.stopped, 0);
    assert.ok(r.aggressiveFight.blows > 5);
    assert.deepEqual(r.passiveFight, { stopped: 0, blows: 0 });
    assert.equal(r.mend, 59);
    assert.equal(r.noMend, 50);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});

test('Rook finds the path round the plaza fence instead of giving up', async () => {
  const g = await start();
  try {
    await g.run(PLAYER_KIT); await g.run(HELPERS);
    const runs = await g.run(() => {
      const k = keeper, out = []; only([]);
      for (const [nx, nz, x, z] of [[8.4, 9.2, 6.6, 32.5], [8.4, 9.2, 10.5, 27.9], [-30, 29.8, -9.5, 36.8], [-30, 29.8, -7.1, 33], [-30, 29.8, -11.4, 28.8]]) {
        const n = k.RESOURCES.find(n => Math.hypot(n.x - nx, n.z - nz) < .2), a = Math.atan2(z - 40, x);
        k.setOrder('follow'); tp(x - Math.cos(a) * 1.6, z - Math.sin(a) * 1.6); k.ally.g.position.set(x, 0, z); n.away = 0; k.setOrder(n.type, n);
        let gaveUp = false; const got = until(60 * 20, () => { if (n.away <= 0 && k.ally.node !== n) gaveUp = true; return gaveUp || n.away > 0; });
        out.push([nx, x, got && !gaveUp]);
      }
      return out;
    });
    for (const [nx, x, ok] of runs) assert.ok(ok, `from x ${x} to the plant at x ${nx}`);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
