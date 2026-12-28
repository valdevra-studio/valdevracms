import assert from 'node:assert/strict';
import test from 'node:test';
import { generateSbom, validateSbom } from '../release/generate-sbom.mjs';

test('generateSbom emits valid deterministic CycloneDX 1.5 inventory covering all 25 workspace packages', () => {
  const first = generateSbom({ includeTimestamp: false });
  const second = generateSbom({ includeTimestamp: false });

  assert.equal(first.bom.bomFormat, 'CycloneDX');
  assert.equal(first.bom.specVersion, '1.5');
  assert.equal(first.bom.serialNumber, second.bom.serialNumber);
  assert.equal(first.stats.workspaceCount, 25);
  assert.ok(first.stats.totalComponents >= 25);

  const issues = validateSbom(first.bom);
  assert.deepEqual(issues, []);

  // Verify every workspace package includes a valid 64-hex SHA-256 hash of dist/index.js
  const workspaceComps = first.bom.components.filter((c) =>
    c.properties?.some((p) => p.name === 'valdevra:workspace-group' && (p.value === 'framework' || p.value === 'cms'))
  );
  assert.equal(workspaceComps.length, 25);
  for (const comp of workspaceComps) {
    assert.ok(comp.purl.startsWith('pkg:npm/%40valdevra'), `Unexpected purl: ${comp.purl}`);
    const sha256 = comp.hashes?.find((h) => h.alg === 'SHA-256')?.content;
    assert.match(sha256 ?? '', /^[0-9a-f]{64}$/, `Missing SHA-256 hash for ${comp.name}`);
  }
});

test('validateSbom rejects malformed SBOM payloads and workspace: leaks', () => {
  const { bom } = generateSbom({ includeTimestamp: false });
  const bad = structuredClone(bom);
  bad.specVersion = '1.4';
  bad.components[0].properties.push({ name: 'leak', value: 'workspace:*' });
  const issues = validateSbom(bad);
  assert.ok(issues.some((i) => i.includes('specVersion')));
  assert.ok(issues.some((i) => i.includes('workspace:')));
});
