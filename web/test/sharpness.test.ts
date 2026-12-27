import assert from 'node:assert/strict';
import test from 'node:test';
import { Sharpness, fineness } from '../src/sharpness.ts';

/** Runs a made-up graphics card for a while: `cost` gives the time one picture takes at a share. */
const run = (s: Sharpness, cost: (share: number) => number, pictures = 3000) => { const seen: number[] = []; for (let i = 0; i < pictures; i++) { s.took(cost(s.scale)); seen.push(s.scale); } return seen; };

test('a fast card ends at the finest picture and stays there', () => { const seen = run(new Sharpness(0.5), (k) => Math.max(12, 8 * k * k)); assert.equal(seen.at(-1), 1); assert.ok(seen.indexOf(1) < 200); });
test('a slow chip settles where it can still move, without hunting', () => {
  const seen = run(new Sharpness(0.67), (k) => 20 + 18 * k * k), late = seen.slice(1500); assert.ok(Math.min(...late) >= 0.67, `${Math.min(...late)}`); assert.equal(new Set(late).size, 1);
  const worse = run(new Sharpness(1), (k) => 15 + 70 * k * k); assert.ok(15 + 70 * worse.at(-1)! ** 2 <= 46 && worse.at(-1)! >= 0.5);
});
test('when fewer points do not help, the picture stays sharp', () => { const s = new Sharpness(1), seen = run(s, () => 80), low = seen.filter((k) => k < 1).length; assert.equal(s.scale, 1); assert.ok(low < seen.length * 0.1, `${low}`); });
test('time out of sight is not taken for slowness', () => { const s = new Sharpness(1); for (let i = 0; i < 500; i++) s.took(1000); assert.equal(s.scale, 1); });
test('4K on a full HD screen is two points for one, and never more than the screen can use', () => { assert.equal(fineness('4k', false, 1920), 2); assert.equal(fineness('4k', false, 3840), 1); assert.equal(fineness('auto', false, 1920), 1); assert.equal(fineness('auto', true, 1920), 2); });
