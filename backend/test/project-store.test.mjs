import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROJECT_STORE_KEY,
  PROJECT_STORE_BACKUP_KEY,
  MAX_VERSIONS_PER_PROJECT,
  readProjectStore,
  writeProjectStore,
  createProjectRecord,
  appendProjectVersion,
  updateActiveProjectVersion
} from '../../src/project-store.js';

function memoryStorage(initial = null) {
  const data = new Map(initial ? [[PROJECT_STORE_KEY, initial]] : []);
  return {
    getItem(key) { return data.get(key) ?? null; },
    setItem(key, value) { data.set(key, value); },
    raw(key) { return data.get(key); }
  };
}
const snapshot = (name = 'Task tracker', kind = 'generated') => ({
  kind,
  architecture: { appName: name, nodes: [{ id: 'api', service: 'apigateway' }], edges: [] },
  pricing: null,
  scenario: 'low'
});

test('project store creates and restores a saved architecture without API work', () => {
  const storage = memoryStorage();
  const project = createProjectRecord({ id: 'p1', idea: 'A task tracker app', name: 'Task tracker', snapshot: snapshot(), createdAt: '2026-12-01T00:00:00.000Z' });
  assert.equal(writeProjectStore({ projects: [project], activeProjectId: 'p1' }, storage).ok, true);
  const restored = readProjectStore(storage);
  assert.equal(restored.projects.length, 1);
  assert.equal(restored.projects[0].versions[0].architecture.appName, 'Task tracker');
  assert.equal(restored.activeProjectId, 'p1');
});

test('regeneration appends a version to the same project', () => {
  const project = createProjectRecord({ id: 'p1', idea: 'A task tracker', snapshot: snapshot() });
  const next = appendProjectVersion(project, snapshot('Task tracker alternative'), 'regenerated');
  assert.equal(next.id, project.id);
  assert.equal(next.versions.length, 2);
  assert.equal(next.versions[1].kind, 'regenerated');
  assert.equal(next.activeVersionId, next.versions[1].id);
});

test('improve/repaired snapshots update or append independently', () => {
  const project = createProjectRecord({ id: 'p1', idea: 'A task tracker', snapshot: snapshot() });
  const improved = appendProjectVersion(project, snapshot('Improved task tracker'), 'improved');
  const saved = updateActiveProjectVersion(improved, { ...snapshot('Improved task tracker'), pricing: { total: 0.25 } });
  assert.equal(saved.versions.length, 2);
  assert.equal(saved.versions.at(-1).pricing.total, 0.25);
});

test('project history is capped to the most recent versions', () => {
  let project = createProjectRecord({ id: 'p1', idea: 'A task tracker', snapshot: snapshot() });
  for (let i = 0; i < MAX_VERSIONS_PER_PROJECT + 3; i++) project = appendProjectVersion(project, snapshot(`Version ${i}`), 'regenerated');
  assert.equal(project.versions.length, MAX_VERSIONS_PER_PROJECT);
  assert.equal(project.versions.at(-1).architecture.appName, `Version ${MAX_VERSIONS_PER_PROJECT + 2}`);
});

test('corrupt browser storage safely restores an empty library with a recovery warning', () => {
  const storage = memoryStorage('{not-json');
  const restored = readProjectStore(storage);
  assert.deepEqual(restored.projects, []);
  assert.equal(restored.activeProjectId, null);
  assert.match(restored.warning, /not overwritten|preserved/i);
});

test('saving never overwrites corrupt project data and preserves a backup copy', () => {
  const storage = memoryStorage('{not-json');
  const project = createProjectRecord({ id: 'p1', idea: 'A task tracker', snapshot: snapshot() });
  const result = writeProjectStore({ projects: [project], activeProjectId: 'p1' }, storage);
  assert.equal(result.ok, false);
  assert.match(result.error, /did not overwrite/i);
  assert.equal(storage.raw(PROJECT_STORE_KEY), '{not-json');
  assert.equal(storage.raw(PROJECT_STORE_BACKUP_KEY), '{not-json');
});

test('storage quota errors return a helpful save failure', () => {
  const storage = { getItem: () => null, setItem: () => { const error = new Error('full'); error.name = 'QuotaExceededError'; throw error; } };
  const project = createProjectRecord({ id: 'p1', idea: 'A task tracker', snapshot: snapshot() });
  const result = writeProjectStore({ projects: [project], activeProjectId: 'p1' }, storage);
  assert.equal(result.ok, false);
  assert.match(result.error, /storage is full/i);
});

test('saved versions preserve the confirmed requirement brief and discovery transcript', () => {
  const requirementsSpec = { problem: 'Track student tasks', fieldStatus: { problem: 'confirmed' } };
  const discoveryMessages = [{ role: 'user', content: 'I need a student task tracker.' }];
  const project = createProjectRecord({
    idea: 'Student task tracker',
    snapshot: { architecture: { appName: 'Task tracker', nodes: [], edges: [] }, requirementsSpec, discoveryMessages }
  });
  const restored = project.versions[0];
  assert.deepEqual(restored.requirementsSpec, requirementsSpec);
  assert.deepEqual(restored.discoveryMessages, discoveryMessages);
});
