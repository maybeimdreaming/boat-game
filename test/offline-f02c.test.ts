// Unit tests for F-02c (Loading & offline service worker precache discipline and bounded concurrency).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

test('F-02c: vite.config.ts offline plugin defers basis_transcoder/models/textures/data to on-demand cache with bounded concurrency', () => {
  const cfg = fs.readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8');
  assert.match(cfg, /!f\.startsWith\('compare\/'\)/, 'compare/ gallery must stay excluded from service worker');
  assert.match(cfg, /basis_transcoder/, 'basis_transcoder wasm/js must be deferred out of mandatory install precache F');
  assert.match(cfg, /CONCURRENCY=4/, 'offline caching must cap concurrent fetches to avoid mobile memory spikes');
  assert.match(cfg, /keepBatch/, 'service worker must use bounded batch queue for keep messages');
  assert.match(cfg, /offline-progress/, 'service worker supports optional progress reporting');
});

test('F-02c: built dist/sw.js (when present) keeps mandatory precache F lean and excludes heavy on-demand assets', () => {
  const swUrl = new URL('../dist/sw.js', import.meta.url);
  if (!fs.existsSync(swUrl)) return;
  const sw = fs.readFileSync(swUrl, 'utf8');
  const fMatch = sw.match(/const V="[^"]+",F=(\[[^\]]*\]),D=(\{[^}]*\})/);
  assert.ok(fMatch, 'dist/sw.js must emit V, F, and D manifests');
  const F = JSON.parse(fMatch[1]) as string[];
  const D = JSON.parse(fMatch[2]) as Record<string, string>;

  for (const file of F) {
    assert.ok(!file.startsWith('compare/'), `compare/ leaked into F: ${file}`);
    assert.ok(!/^title\/.*\.(webm|mp4)$/.test(file), `title video leaked into F: ${file}`);
    assert.ok(!file.includes('basis_transcoder'), `basis_transcoder must be in D, not mandatory install F: ${file}`);
    assert.ok(!file.includes('model-loaders-'), `model-loaders must be in D, not F: ${file}`);
    assert.ok(!file.startsWith('data/'), `map data must be in D, not F: ${file}`);
    assert.ok(!file.startsWith('textures/'), `textures must be in D, not F: ${file}`);
    assert.ok(!file.startsWith('sounds/'), `sounds must be in D, not F: ${file}`);
    assert.ok(!file.startsWith('models/'), `models must be in D, not F: ${file}`);
  }

  const dKeys = Object.keys(D);
  assert.ok(dKeys.some((k) => k.includes('basis_transcoder')), 'basis_transcoder must remain cached on demand in D');
  assert.ok(dKeys.some((k) => k.startsWith('data/')), 'map data must be tracked in D');
  assert.ok(dKeys.some((k) => k.startsWith('textures/')), 'textures must be tracked in D');
});
