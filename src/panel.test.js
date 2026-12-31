import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diaCorto, hace, nombreArea, pct, usd } from './panel.js';

test('panel: formatos', () => {
  assert.equal(diaCorto('2026-12-31'), '31/12');
  assert.equal(diaCorto(null), '—');
  assert.equal(pct(1, 4), '25%');
  assert.equal(pct(1, 0), '—');
  assert.equal(hace(95), '1 h 35 min');
  assert.equal(hace(3000), '2 días');
  assert.equal(usd(0.0008), 'US$ 0,0008');
  assert.equal(usd(19.5), 'US$ 19,50');
  assert.equal(nombreArea('asistente'), '🐒 Mona');
  assert.equal(nombreArea('raro'), 'raro');
});
