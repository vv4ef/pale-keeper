const { test } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./harness');

test('one Settings panel holds sound, graphics, combat comfort, tips and controls', async () => {
  const g = await start();
  try {
    await g.page.click('#bSettings');
    const open = await g.run(() => ({
      menu: __t.menu,
      inside: ['mute', 'volMaster', 'volEffects', 'volAmbience', 'gfx', 'comfort', 'tips', 'tipsAgain'].every(id => document.getElementById('setUI').contains(document.getElementById(id))),
      controls: document.querySelectorAll('#keys dt').length,
    }));
    assert.equal(open.menu, 'settings');
    assert.ok(open.inside);
    assert.ok(open.controls > 8);

    // sliders feed their own part of the mix, and stick after a reload
    const mix = await g.run(async () => {
      for (const [id, v] of [['volMaster', 80], ['volEffects', 40], ['volAmbience', 0]]) {
        const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input'));
      }
      await new Promise(r => setTimeout(r, 600));
      const b = keeper.settings.buses;
      return { vol: { ...keeper.settings.vol }, gains: b && [b.master.gain.value, b.sfx.gain.value, b.ambience.gain.value] };
    });
    assert.deepEqual(mix.vol, { master: 0.8, effects: 0.4, ambience: 0 });
    assert.ok(mix.gains, 'audio started on the click');
    [0.4, 0.4, 0].forEach((want, i) => assert.ok(Math.abs(mix.gains[i] - want) < 0.02, 'gain ' + i + ' is ' + mix.gains[i]));

    // keys do not reach the game while the panel is open
    const before = await g.run(() => [...keeper.combat.buffers, keeper.combat.dashT]);
    for (const key of ['Space', 'Shift', 'q']) await g.page.keyboard.press(key);
    assert.deepEqual(await g.run(() => [...keeper.combat.buffers, keeper.combat.dashT]), before);

    await g.page.keyboard.press('Escape');
    assert.equal(await g.run(() => __t.menu), null);
    await g.page.keyboard.press('o');
    assert.equal(await g.run(() => __t.menu), 'settings');
    await g.page.keyboard.press('h');
    assert.equal(await g.run(() => __t.menu), null);

    await g.reload();
    assert.deepEqual(await g.run(() => ({ ...keeper.settings.vol })), { master: 0.8, effects: 0.4, ambience: 0 });
    await g.run(() => keeper.resetSave());
    assert.deepEqual(await g.run(() => ({ ...keeper.settings.vol })), { master: 0.8, effects: 0.4, ambience: 0 }, 'New Game keeps settings');
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
