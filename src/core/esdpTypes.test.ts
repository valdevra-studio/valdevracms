import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALLOWED_LIFECYCLE_TRANSITIONS,
  PROJECT_LIFECYCLE_STATES,
  containsForbiddenSecretField,
  detectTechnologyClassification,
  evaluateGovernanceRule,
  isValidLifecycleState,
  validateAiOperationScope,
  validateEndpointHost,
  validateLifecycleTransition,
  type EsdpGovernancePolicy,
} from './esdpTypes.ts';
import { createStudioCoreKernel } from '../server/studioCoreKernel.ts';

test('12-state project lifecycle rejects unknown, no-op, and invalid transitions', () => {
  assert.equal(PROJECT_LIFECYCLE_STATES.length, 12);
  assert.equal(isValidLifecycleState('ready_for_release'), true);
  assert.equal(isValidLifecycleState('production'), false);

  const noop = validateLifecycleTransition('development', 'development');
  assert.equal(noop.ok, false);
  if (!noop.ok) assert.equal(noop.code, 'NO_OP_TRANSITION');

  const invalid = validateLifecycleTransition('created', 'released');
  assert.equal(invalid.ok, false);
  if (!invalid.ok) assert.equal(invalid.code, 'INVALID_TRANSITION');

  const valid = validateLifecycleTransition('ready_for_release', 'released');
  assert.equal(valid.ok, true);

  for (const state of PROJECT_LIFECYCLE_STATES) {
    assert.ok(Array.isArray(ALLOWED_LIFECYCLE_TRANSITIONS[state]));
  }
});

test('detectTechnologyClassification identifies stacks honestly from manifests', () => {
  const cms = detectTechnologyClassification(['package.json'], {
    dependencies: { '@cmsvaldevra/sdk': '1.0.0', react: '^19.0.0' },
  });
  assert.equal(cms.category, 'valdevra-cms');

  const py = detectTechnologyClassification(['requirements.txt', 'app.py']);
  assert.equal(py.category, 'python');

  const go = detectTechnologyClassification(['go.mod', 'main.go']);
  assert.equal(go.category, 'go');

  const generic = detectTechnologyClassification(['README.md']);
  assert.equal(generic.category, 'generic');
});

test('containsForbiddenSecretField catches top-level and nested credential keys', () => {
  assert.equal(containsForbiddenSecretField({ name: 'GitHub', secretEnvVarRef: 'GITHUB_TOKEN' }), null);
  assert.equal(containsForbiddenSecretField({ apiKey: 'sk-123' }), 'apiKey');
  assert.equal(containsForbiddenSecretField({ meta: { nested: [{ private_key: 'PEM' }] } }), 'private_key');
  assert.equal(containsForbiddenSecretField({ token: 'abc' }), 'token');
});

test('validateEndpointHost accepts http/https hostnames and rejects invalid protocols', () => {
  const ok = validateEndpointHost('https://api.github.com/repos');
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.host, 'api.github.com');

  const badProto = validateEndpointHost('ftp://example.com');
  assert.equal(badProto.ok, false);

  const badSpace = validateEndpointHost('bad host.local');
  assert.equal(badSpace.ok, false);
});

test('validateAiOperationScope blocks traversal, absolute paths, and empty scopes', () => {
  assert.equal(
    validateAiOperationScope({
      projectId: 'proj-1',
      taskTitle: 'Refactor router',
      readScope: ['src/'],
      writeScope: ['src/router.ts'],
    }).ok,
    true
  );

  assert.equal(
    validateAiOperationScope({
      projectId: 'proj-1',
      taskTitle: 'Escape workspace',
      readScope: ['../other-project/secret.env'],
      writeScope: [],
    }).ok,
    false
  );

  assert.equal(
    validateAiOperationScope({
      projectId: 'proj-1',
      taskTitle: 'Absolute root',
      readScope: ['/etc/passwd'],
      writeScope: [],
    }).ok,
    false
  );

  assert.equal(
    validateAiOperationScope({
      projectId: 'proj-1',
      taskTitle: 'Empty scope',
      readScope: [],
      writeScope: [],
    }).ok,
    false
  );
});

test('evaluateGovernanceRule respects scope, enabled flag, and enforcement mode', () => {
  const policies: EsdpGovernancePolicy[] = [
    {
      id: 'p1',
      name: 'Org Audit',
      description: '',
      scope: 'organization',
      ruleType: 'require_release_approval',
      enabled: true,
      enforcement: 'audit',
      updatedBy: 'admin',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'p2',
      name: 'Project Alpha Enforce',
      description: '',
      scope: 'project',
      projectId: 'proj-alpha',
      ruleType: 'require_release_approval',
      enabled: true,
      enforcement: 'enforce',
      updatedBy: 'admin',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ];
  assert.equal(evaluateGovernanceRule(policies, 'require_release_approval', 'proj-beta').enforced, false);
  assert.equal(evaluateGovernanceRule(policies, 'require_release_approval', 'proj-alpha').enforced, true);
});

test('createStudioCoreKernel orders dependencies, detects cycles, and freezes scoped events', async () => {
  const bootOrder: string[] = [];
  const kernel = createStudioCoreKernel();
  kernel.registerModule({
    id: 'mod-b',
    name: 'Module B',
    domain: 'studio',
    version: '1.0.0',
    owner: 'studio',
    description: 'Depends on A',
    dependencies: ['mod-a'],
    requiredRole: 'authenticated',
    onStart: () => {
      bootOrder.push('mod-b');
    },
  });
  kernel.registerModule({
    id: 'mod-a',
    name: 'Module A',
    domain: 'studio',
    version: '1.0.0',
    owner: 'studio',
    description: 'Base module',
    requiredRole: 'authenticated',
    onStart: () => {
      bootOrder.push('mod-a');
    },
  });

  await kernel.bootstrap();
  assert.deepEqual(bootOrder, ['mod-a', 'mod-b']);

  const received: Array<{ id: string; scope: string; frozen: boolean }> = [];
  kernel.subscribe('test.event', (ev) => {
    received.push({ id: ev.id, scope: ev.scope, frozen: Object.isFrozen(ev) && Object.isFrozen(ev.payload) });
  });
  kernel.emitEvent({
    type: 'test.event',
    scope: 'project',
    projectId: 'proj-1',
    actorId: 'admin',
    payload: { hello: 'world' },
  });
  assert.equal(received.length, 1);
  assert.equal(received[0].scope, 'project');
  assert.equal(received[0].frozen, true);

  await kernel.shutdown();

  const cyclic = createStudioCoreKernel();
  cyclic.registerModule({
    id: 'c1',
    name: 'C1',
    domain: 'studio',
    version: '1.0.0',
    owner: 'studio',
    description: '',
    dependencies: ['c2'],
    requiredRole: 'authenticated',
  });
  cyclic.registerModule({
    id: 'c2',
    name: 'C2',
    domain: 'studio',
    version: '1.0.0',
    owner: 'studio',
    description: '',
    dependencies: ['c1'],
    requiredRole: 'authenticated',
  });
  await assert.rejects(() => cyclic.bootstrap(), /circular/i);
});
