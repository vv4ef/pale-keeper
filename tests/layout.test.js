const { test } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./harness');

const SIZES = [[320, 640, 1], [390, 760, 1], [667, 375, 1], [844, 390, 1], [701, 420, 0], [750, 420, 0], [863, 420, 0], [1280, 800, 0]];

test('panels fit, hidden things stay hidden and touch targets are big enough', async () => {
  for (const [width, height, touch] of SIZES) {
    const g = await start({ width, height, touch: !!touch });
    const at = width + 'x' + height;
    try {
      const r = await g.run(() => {
        const shown = e => getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0;
        const isTouch = document.body.classList.contains('touch');
        const leaks = [...document.querySelectorAll('[hidden]')].filter(e => getComputedStyle(e).display !== 'none').map(e => e.id);
        const box = id => document.getElementById(id).getBoundingClientRect();
        document.getElementById('bossUI').hidden = false; document.body.classList.add('bossfight');
        const a = box('bossUI'), b = box('allyCard');
        const clash = shown(document.getElementById('allyCard')) && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        document.getElementById('bossUI').hidden = true; document.body.classList.remove('bossfight');
        const touch = document.body.classList.contains('touch'), small = [], panels = {};
        const measure = () => { if (touch) for (const e of document.querySelectorAll('button, input[type=range]')) if (shown(e)) { const h = e.getBoundingClientRect().height; if (h < 43.5) small.push((e.id || e.textContent) + ' ' + h); } };
        measure();
        for (const [name, open] of [['settings', () => keeper.settings.open()], ['quests', () => keeper.quests.open('journal')], ['bag', () => keeper.toggleInventory()]]) {
          open(); __step(3);
          const panel = document.querySelector('.sheet:not([hidden]) > .panel'), r = panel.getBoundingClientRect();
          panels[name] = r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
          measure();
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        }
        return { isTouch, leaks, clash, small: [...new Set(small)], panels };
      });
      assert.equal(r.isTouch, !!touch, at + ' touch layout');
      assert.deepEqual(r.leaks, [], at + ' hidden elements showing');
      assert.equal(r.clash, false, at + ' boss bar over Rook');
      assert.deepEqual(r.panels, { settings: true, quests: true, bag: true }, at);
      assert.deepEqual(r.small, [], at + ' small touch targets');
      assert.deepEqual(g.errors, []);
    } finally { await g.close(); }
  }
});
