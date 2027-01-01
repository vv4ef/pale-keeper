// Builds the game from src/, opens it in a headless browser and steps frames by hand.
// Drawing is switched off, so a minute of game time runs in a few seconds of test time.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');

// internals the tests need, added to the test copy only
const HOOK = 'window.__t={outline,renderer,camera,scene,damage,fishPress,restAtCamp,inWoods,blockedAt,walkable,NEIGHBOURS,get fish(){return fishing;},get menu(){return menu;}};window.keeper={';

let built = null;
function build() {
  if (built) return built;
  const out = path.join(os.tmpdir(), 'pale-keeper-test-' + process.pid + '.html');
  execFileSync('python3', ['-I', path.join(ROOT, 'src/build.py'), '--out', out]);
  const page = fs.readFileSync(out, 'utf8');
  assert.equal(page.split('window.keeper={').length, 2, 'one place to add the test hook');
  fs.writeFileSync(out, page.replace('window.keeper={', () => HOOK));
  return (built = out);
}

async function start({ width = 1280, height = 800, touch = false, storage = {} } = {}) {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const context = await browser.newContext({ viewport: { width, height }, ...(touch ? { hasTouch: true, isMobile: true } : {}) });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_/.test(m.text())) errors.push(m.text()); });
  await page.route(/^https?:/, r => { errors.push('network request: ' + r.request().url()); r.abort(); });
  await context.addInitScript(seed => {
    // seed storage once, so that a reload keeps what the game wrote
    if (!sessionStorage.getItem('seeded')) { for (const k in seed) localStorage.setItem(k, seed[k]); sessionStorage.setItem('seeded', '1'); }
    let queue = [], now = 0;
    const clock = performance.now.bind(performance);
    window.requestAnimationFrame = cb => { queue.push(cb); return 1; };
    window.__step = n => { now = now || clock(); for (let i = 0; i < n; i++) { now += 1000 / 60; const run = queue; queue = []; run.forEach(f => f(now)); } };
    window.__boot = setInterval(() => { if (!window.keeper) window.__step(1); }, 50);
  }, storage);
  const ready = async () => {
    await page.waitForFunction(() => window.keeper || !document.getElementById('err').hidden, null, { timeout: 180000, polling: 200 });
    if (!await page.evaluate(() => !!window.keeper)) throw new Error('the game did not start: ' + errors.join('; '));
    await page.evaluate(() => { clearInterval(window.__boot); window.__draw = __t.outline.render.bind(__t.outline); __t.outline.render = () => {}; __step(20); });
  };
  try { await page.goto('file://' + build()); await ready(); }
  catch (e) { await browser.close(); throw e; }
  return {
    page, errors,
    run: (fn, arg) => page.evaluate(fn, arg),
    reload: async () => { await page.reload(); await ready(); },
    close: () => browser.close(),
  };
}

// helpers installed in the page by the gameplay tests
const PLAYER_KIT = () => {
  const k = keeper;
  const hero = () => k.combat.hero.root;
  window.tp = (x, z) => hero().position.set(x, 0, z);
  window.safe = () => { k.combat.heroHp = 99999; };
  window.kill = f => { for (let i = 0; i < 40 && !f.dead; i++) { tp(f.g.position.x, f.g.position.z + 2); safe(); f.invuln = 0; __t.damage(f, 99999, false, hero().position, 0); __step(1); } return !!f.dead; };
  window.revive = f => { if (!f.on || f.dead) { f.on = true; f.dead = false; f.hp = f.max; f.state = 'idle'; f.g.visible = true; } return f; };
  window.clearCamp = name => k.CAMPS.find(c => c.name === name).members.forEach(f => kill(revive(f)));
};

module.exports = { start, PLAYER_KIT, ROOT };
