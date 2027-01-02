const { test } = require('node:test');
const assert = require('node:assert/strict');
const { start, PLAYER_KIT } = require('./harness');

test('painted surfaces draw cleanly, follow the graphics setting and leave skin plain', async () => {
  const g = await start();
  try {
    await g.run(PLAYER_KIT);
    const mix = () => g.run(() => keeper.surfaces.uniforms.uSurfMix.value);
    assert.ok(await mix() > 1, 'on by default, at the bold strength');
    // draw real frames so that the shaders are compiled
    assert.equal(await g.run(() => { for (const [x, z] of [[-6, 43], [47, 57], [0, -20]]) { tp(x, z); safe(); __step(10); __draw(__t.scene, __t.camera); } return __t.renderer.getContext().getError(); }), 0);
    await g.run(() => keeper.setGraphics('low'));
    assert.equal(await mix(), 0, 'Low leaves the detail off');
    await g.run(() => keeper.setGraphics('balanced'));
    assert.ok(await mix() > 1);
    // every kind of surface has a picture, and faces are never given one
    const seen = await g.run(() => {
      const kinds = Object.values(keeper.surfaces.kinds), used = new Set(), skin = [];
      __t.scene.traverse(o => { if (!o.isMesh) return; for (const m of [].concat(o.material)) { if (m.userData.surf) used.add(m.userData.surf); if (m.color && m.color.getHex() === 0xffdcc8 && m.userData.surf) skin.push(m.userData.surf); } const a = o.geometry.attributes.surf; if (a) for (const v of a.array) if (v) used.add(v); });
      return { count: kinds.length, layers: keeper.surfaces.uniforms.uSurfMap.value.image.depth, strays: [...used].filter(v => !kinds.includes(v)), used: used.size, skin };
    });
    assert.equal(seen.layers, seen.count);
    assert.deepEqual(seen.strays, []);
    assert.ok(seen.used >= 12, 'used across the world: ' + seen.used);
    assert.deepEqual(seen.skin, []);
    assert.deepEqual(g.errors, []);
  } finally { await g.close(); }
});
