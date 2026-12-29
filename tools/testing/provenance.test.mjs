import assert from 'node:assert/strict';
import test from 'node:test';
import { generateProvenance, validateProvenance } from '../release/generate-provenance.mjs';

test('generateProvenance emits deterministic in-toto v1 statement covering all 25 workspace packages honestly', () => {
  const first = generateProvenance({ includeTimestamp: false });
  const second = generateProvenance({ includeTimestamp: false });

  assert.deepEqual(first.provenance, second.provenance);
  assert.equal(first.provenance._type, 'https://in-toto.io/Statement/v1');
  assert.equal(first.provenance.predicateType, 'https://valdevra.dev/provenance/v1');
  assert.equal(first.stats.workspaceCount, 25);
  assert.equal(first.stats.workspaceHashedCount, 25);
  assert.equal(first.stats.signingStatus, 'unsigned-local');
  assert.equal(first.provenance.predicate.runDetails.metadata.sigstoreVerified, false);

  const issues = validateProvenance(first.provenance);
  assert.deepEqual(issues, []);
});

test('validateProvenance rejects forged signatures, bad revisions, and workspace: leaks', () => {
  const { provenance } = generateProvenance({ includeTimestamp: false });
  const bad = structuredClone(provenance);
  bad.predicate.runDetails.metadata.sourceRevision = 'not-a-sha';
  bad.predicate.runDetails.metadata.sigstoreVerified = true;
  bad.subject[0].artifact = 'workspace:*';

  const issues = validateProvenance(bad);
  assert.ok(issues.some((i) => i.includes('sourceRevision')));
  assert.ok(issues.some((i) => i.includes('sigstoreVerified')));
  assert.ok(issues.some((i) => i.includes('workspace:')));
});
