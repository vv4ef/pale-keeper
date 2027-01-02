const { test } = require('node:test');
const assert = require('node:assert/strict');
const { start, PLAYER_KIT } = require('./harness');

test('the sky and lake follow the hour, draw cleanly, and zooming in looks toward the horizon', async () => {
  const g = await start();
  try {
    await g.run(PLAYER_KIT);
    const draw = () => g.run(() => { __draw(__t.scene, __t.camera); return __t.renderer.getContext().getError(); });
    const hour = i => g.run(i => { keeper.clock.on = false; keeper.setTimeOfDay(i, true); const u = keeper.painted; return { top: u.uTop.value.getHex(), lake: u.uMid.value.getHex(), stars: u.uStars.value, sunUp: u.uSun.value.y > 0 }; }, i);
    await g.run(() => { tp(-34, -2); safe(); __step(30); });
    const seen = [];
    for (const i of [0, 1, 2]) { seen.push(await hour(i)); assert.equal(await draw(), 0); }
    assert.equal(new Set(seen.map(s => s.top)).size, 3);
    assert.equal(new Set(seen.map(s => s.lake)).size, 3);
    assert.deepEqual(seen.map(s => [s.stars, s.sunUp]), [[0, true], [0, true], [1, false]]);

    // how far below level the camera is looking, in degrees
    const tilt = dist => g.run(dist => { keeper.cam.dist = keeper.cam.goal = dist; tp(0, 36); safe(); __step(40); const d = __t.camera.getWorldDirection(__t.camera.position.clone()); return -Math.asin(d.y) * 180 / Math.PI; }, dist);
    const usual = await tilt(12), far = await tilt(21), near = await tilt(7);
    assert.ok(Math.abs(usual - 18.4) < .6, 'the usual view is unchanged: ' + usual);
    assert.ok(Math.abs(far - usual) < 1.5, 'zoomed out as before: ' + far);
    assert.ok(near < usual - 4, 'zoomed in looks further out: ' + near);

    await g.run(() => keeper.setGraphics('low'));
    assert.equal(await g.run(() => keeper.painted.uDetail.value), 0);
    assert.equal(await draw(), 0);
    await g.run(() => keeper.setGraphics('balanced'));
    assert.equal(await g.run(() => keeper.painted.uDetail.value), 1);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
