import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRingDashOffset,
  computeRingTipCoords,
  createDefaultFocusForest,
  sanitizeFocusForest,
  treeSpeciesForDuration,
  treeStageForProgress
} from '../js/focus.js';

test('Pomodoro tree stages progress cleanly from seed to grown and withered', () => {
  assert.equal(treeStageForProgress(0, 'idle').id, 'seed');
  assert.equal(treeStageForProgress(0.1, 'running').id, 'seed');
  assert.equal(treeStageForProgress(0.25, 'running').id, 'sprout');
  assert.equal(treeStageForProgress(0.55, 'running').id, 'sapling');
  assert.equal(treeStageForProgress(0.85, 'running').id, 'young');
  assert.equal(treeStageForProgress(1, 'completed').id, 'grown');
  assert.equal(treeStageForProgress(0.5, 'withered').id, 'withered');
});

test('Pomodoro duration maps to tree species and sanitizes backup forest entries', () => {
  assert.equal(treeSpeciesForDuration(15), 'Sprout');
  assert.equal(treeSpeciesForDuration(25), 'Pine');
  assert.equal(treeSpeciesForDuration(45), 'Cedar');
  assert.equal(treeSpeciesForDuration(60), 'Oak');

  assert.deepEqual(createDefaultFocusForest(), { trees: [], witheredCount: 0 });

  const clean = sanitizeFocusForest({
    witheredCount: -3,
    trees: [
      { id: 't1', date: '2026-12-18', minutes: 25, species: 'Pine', subject: 'Physics', createdAt: 10 },
      { id: 'bad1', date: 'not-a-date', minutes: 25 },
      { id: 'bad2', date: '2026-12-18', minutes: 999 }
    ]
  });
  assert.equal(clean.trees.length, 1);
  assert.equal(clean.trees[0].species, 'Pine');
  assert.equal(clean.trees[0].subject, 'Physics');
  assert.equal(clean.witheredCount, 0);
});

test('Progress ring dashoffset and arc tip coordinates compute accurately and clamp bounds', () => {
  const r = 100;
  const circ = 2 * Math.PI * r;
  assert.equal(computeRingDashOffset(0, r), Number(circ.toFixed(2)));
  assert.equal(computeRingDashOffset(-0.4, r), Number(circ.toFixed(2)));
  assert.equal(computeRingDashOffset(0.5, r), Number((circ * 0.5).toFixed(2)));
  assert.equal(computeRingDashOffset(1, r), 0);
  assert.equal(computeRingDashOffset(1.4, r), 0);

  assert.deepEqual(computeRingTipCoords(0, 110, 110, 98), { cx: 110, cy: 12 });
  assert.deepEqual(computeRingTipCoords(0.25, 110, 110, 98), { cx: 208, cy: 110 });
  assert.deepEqual(computeRingTipCoords(0.5, 110, 110, 98), { cx: 110, cy: 208 });
  assert.deepEqual(computeRingTipCoords(1, 110, 110, 98), { cx: 110, cy: 12 });
});
