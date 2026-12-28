import { expect, it } from 'vitest';
import { buildCultivator, dispose } from '@/client/components/inner-world/stage/cultivator';
import { beginAction, buildRealm } from '@/client/components/inner-world/stage/cosmos';
import { effects } from '@/client/components/inner-world/stage/scene';
import { REALM_STAGE_RECIPES } from '@/client/components/inner-world/stage/recipes';

it('builds finite, countable geometry within the desktop triangle budget', async () => {
  const { Scene, InstancedMesh, Mesh } = await import('three');
  const scene = new Scene();
  const figure = buildCultivator(scene);
  const pool = effects(scene);
  const counts: Record<number, Record<string, number>> = {
    1: { 'inner-world': 0 }, 5: { 'rebirth-ring': 9 },
    19: { 'central-universe': 1, 'satellite-universe': 9 },
    20: { 'central-universe': 3, 'satellite-universe': 27 },
    23: { 'spectral-tail': 8 }, 32: { 'immortal-thread': 1 },
    33: { 'potential-segment': 9 }, 36: { 'law-throne': 1 },
  };
  // Sky sphere, floor plane, eight shafts and four decorative dial rings.
  const background = 24 * 15 * 2 + 2 + 8 * 28 * 2 + 4 * 56 * 3 * 2;
  for (const { rank } of REALM_STAGE_RECIPES) {
    const state = { rank, level: 8, potential: 9, scope: 'total' as const, storm: true, aura: 1 };
    const realm = buildRealm(figure, state);
    figure.update(0, rank);
    realm.update(0);
    pool.equip(state.aura, rank);
    for (const [name, n] of Object.entries(counts[rank] ?? {})) {
      expect(realm.root.getObjectsByProperty('name', name)).toHaveLength(n);
    }
    const action = beginAction({ key: rank, kind: 'breakthrough', atMs: 0 }, 0);
    for (const active of [null, action]) {
      pool.update(0, state, active, 1);
      scene.updateMatrixWorld();
      let triangles = background;
      let finite = true;
      scene.traverseVisible(obj => {
        if (!(obj instanceof Mesh)) return;
        const geo = obj.geometry;
        const vertices = geo.getAttribute('position');
        finite &&= obj.matrixWorld.elements.every(Number.isFinite) && vertices.array.every(Number.isFinite);
        triangles += ((geo.index?.count ?? vertices.count) / 3) * (obj instanceof InstancedMesh ? obj.count : 1);
      });
      expect(finite, 'rank ' + rank).toBe(true);
      expect(triangles, 'rank ' + rank).toBeLessThanOrEqual(45000);
    }
    dispose(realm.root);
  }
  dispose(scene);
}, 15000);
