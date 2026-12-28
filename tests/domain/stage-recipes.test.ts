import { expect, it } from 'vitest';
import { FLEDGLING_SPECTRUM } from '@/domain/inner-world';
import { REALM_STAGE_RECIPES as recipes, getRealmStageRecipe, SPECTRUM_HEX } from '@/client/components/inner-world/stage/recipes';

it('keeps 39 distinct, ordered, immutable realm signatures and notes', () => {
  expect(recipes.map(r => r.rank)).toEqual(Array.from({ length: 39 }, (_, i) => i + 1));
  expect(new Set(recipes.map(r => r.signature)).size).toBe(39);
  expect(new Set(recipes.map(r => r.noteAr)).size).toBe(39);
  for (const recipe of recipes) {
    expect(Object.isFrozen(recipe) && Object.isFrozen(recipe.objects)).toBe(true);
    expect(recipe.noteAr).toMatch(/[ء-ي]/);
    expect(recipe.noteAr).not.toMatch(/خلق|يخلق|مخلوق|خالق/);
  }
});
it('opens the Dantian only after rank one and records the 1+9 structure', () => {
  expect(recipes.filter(r => r.abdomen === 'absent').map(r => r.rank)).toEqual([1]);
  expect(getRealmStageRecipe(19).objects).toEqual({ centralUniverse: 1, satelliteUniverses: 9 });
});
it('preserves all eight ordered Fledgling colors', () => {
  expect(SPECTRUM_HEX).toEqual(FLEDGLING_SPECTRUM.map(s => s.hex));
  expect(SPECTRUM_HEX).toEqual(['#D94343','#E07A38','#DDB945','#38A86C','#3B8CD9','#4F5BD5','#8A5AD8','#C41E2A']);
});
