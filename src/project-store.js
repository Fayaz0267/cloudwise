export const PROJECT_STORE_KEY = 'cloudwise.project-library.v1';
export const PROJECT_STORE_BACKUP_KEY = `${PROJECT_STORE_KEY}.corrupt-backup`;
export const MAX_SAVED_PROJECTS = 30;
export const MAX_VERSIONS_PER_PROJECT = 12;

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function safeProject(project) {
  if (!project || typeof project !== 'object' || !Array.isArray(project.versions)) return null;
  const versions = project.versions
    .filter(version => version && typeof version === 'object' && version.id && version.architecture)
    .slice(-MAX_VERSIONS_PER_PROJECT)
    .map(version => ({ ...version, architecture: clone(version.architecture), pricing: version.pricing ? clone(version.pricing) : null }));
  if (!versions.length) return null;
  const activeVersionId = versions.some(version => version.id === project.activeVersionId)
    ? project.activeVersionId
    : versions.at(-1).id;
  return {
    id: String(project.id || ''),
    name: String(project.name || project.architecture?.appName || 'Untitled project').slice(0, 80),
    idea: String(project.idea || '').slice(0, 1200),
    createdAt: String(project.createdAt || versions[0].createdAt || new Date().toISOString()),
    updatedAt: String(project.updatedAt || versions.at(-1).createdAt || new Date().toISOString()),
    activeVersionId,
    versions
  };
}

export function readProjectStore(storage = undefined) {
  let targetStorage;
  let raw;
  try {
    targetStorage = storage ?? globalThis.localStorage;
    raw = targetStorage?.getItem(PROJECT_STORE_KEY);
  } catch {
    return { projects: [], activeProjectId: null, warning: 'Browser storage is unavailable. Saved projects could not be loaded in this session.' };
  }
  if (!raw) return { projects: [], activeProjectId: null };

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      projects: [], activeProjectId: null,
      warning: 'The saved project library contains unreadable data. CloudWise has not overwritten it; the original browser data is preserved.'
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || (parsed.projects !== undefined && !Array.isArray(parsed.projects))) {
    return {
      projects: [], activeProjectId: null,
      warning: 'The saved project library has an unexpected format. CloudWise has not overwritten it; the original browser data is preserved.'
    };
  }

  const sourceProjects = Array.isArray(parsed.projects) ? parsed.projects : [];
  const projects = sourceProjects.map(safeProject).filter(project => project?.id).slice(0, MAX_SAVED_PROJECTS);
  if (projects.length !== sourceProjects.length) {
    return {
      projects: [], activeProjectId: null,
      warning: 'Some saved project records could not be restored. CloudWise has preserved the original browser data instead of silently dropping those projects.'
    };
  }
  const activeProjectId = projects.some(project => project.id === parsed.activeProjectId)
    ? parsed.activeProjectId
    : null;
  return { projects, activeProjectId };
}

export function writeProjectStore(store, storage = undefined) {
  try {
    const targetStorage = storage ?? globalThis.localStorage;
    if (!targetStorage?.setItem) return { ok: false, error: 'Browser storage is not available.' };

    // Do not overwrite data that can no longer be decoded. Keep one copy of
    // the unreadable original before refusing the write so later saves cannot
    // destroy the user's only recovery source.
    const existingRaw = targetStorage.getItem(PROJECT_STORE_KEY);
    if (existingRaw) {
      let existing;
      try { existing = JSON.parse(existingRaw); } catch {
        if (!targetStorage.getItem(PROJECT_STORE_BACKUP_KEY)) {
          try { targetStorage.setItem(PROJECT_STORE_BACKUP_KEY, existingRaw); } catch {}
        }
        return { ok: false, error: 'The saved project library is unreadable. CloudWise preserved the original data and did not overwrite it.' };
      }
      if (!existing || typeof existing !== 'object' || Array.isArray(existing) || (existing.projects !== undefined && !Array.isArray(existing.projects))) {
        if (!targetStorage.getItem(PROJECT_STORE_BACKUP_KEY)) {
          try { targetStorage.setItem(PROJECT_STORE_BACKUP_KEY, existingRaw); } catch {}
        }
        return { ok: false, error: 'The saved project library has an unexpected format. CloudWise preserved the original data and did not overwrite it.' };
      }
      const oldProjects = Array.isArray(existing.projects) ? existing.projects : [];
      if (oldProjects.some(project => !safeProject(project))) {
        if (!targetStorage.getItem(PROJECT_STORE_BACKUP_KEY)) {
          try { targetStorage.setItem(PROJECT_STORE_BACKUP_KEY, existingRaw); } catch {}
        }
        return { ok: false, error: 'Some saved project records are unreadable. CloudWise preserved the original data and did not overwrite it.' };
      }
    }

    const projects = (Array.isArray(store?.projects) ? store.projects : [])
      .map(safeProject)
      .filter(Boolean)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, MAX_SAVED_PROJECTS);
    const activeProjectId = projects.some(project => project.id === store?.activeProjectId)
      ? store.activeProjectId
      : null;
    targetStorage.setItem(PROJECT_STORE_KEY, JSON.stringify({ projects, activeProjectId }));
    return { ok: true };
  } catch (error) {
    const quota = error?.name === 'QuotaExceededError';
    return { ok: false, error: quota ? 'Browser storage is full. Remove older saved projects or export them.' : 'Could not save to this browser. Check its storage permissions.' };
  }
}

export function createProjectVersion(snapshot, kind = 'generated', { id, createdAt } = {}) {
  return {
    id: id || cryptoId(),
    kind,
    label: versionLabel(kind),
    createdAt: createdAt || new Date().toISOString(),
    architecture: clone(snapshot.architecture),
    pricing: snapshot.pricing ? clone(snapshot.pricing) : null,
    scenario: snapshot.scenario || 'low',
    snsTopicType: snapshot.snsTopicType || '',
    snsEndpoint: snapshot.snsEndpoint || '',
    sesPricingPlan: snapshot.sesPricingPlan || '',
    selected: snapshot.selected || null,
    selectedEdge: snapshot.selectedEdge || null,
    lastRepair: snapshot.lastRepair ? clone(snapshot.lastRepair) : null,
    requirementsSpec: snapshot.requirementsSpec ? clone(snapshot.requirementsSpec) : null,
    discoveryMessages: Array.isArray(snapshot.discoveryMessages) ? clone(snapshot.discoveryMessages) : []
  };
}

export function createProjectRecord({ id, idea, name, snapshot, createdAt } = {}) {
  const timestamp = createdAt || new Date().toISOString();
  const firstVersion = createProjectVersion(snapshot, snapshot?.kind || 'generated', { createdAt: timestamp });
  return {
    id: id || cryptoId(),
    name: String(name || snapshot?.architecture?.appName || 'Untitled project').slice(0, 80),
    idea: String(idea || '').slice(0, 1200),
    createdAt: timestamp,
    updatedAt: timestamp,
    activeVersionId: firstVersion.id,
    versions: [firstVersion]
  };
}

export function appendProjectVersion(project, snapshot, kind = 'regenerated', { createdAt } = {}) {
  if (!project || !Array.isArray(project.versions)) throw new Error('A saved project is required to add a version.');
  const timestamp = createdAt || new Date().toISOString();
  const version = createProjectVersion(snapshot, kind, { createdAt: timestamp });
  const versions = [...project.versions, version].slice(-MAX_VERSIONS_PER_PROJECT);
  return { ...project, name: String(snapshot.architecture?.appName || project.name).slice(0, 80), updatedAt: timestamp, activeVersionId: version.id, versions };
}

export function updateActiveProjectVersion(project, snapshot, { updatedAt } = {}) {
  if (!project || !Array.isArray(project.versions)) throw new Error('A saved project is required to update.');
  const timestamp = updatedAt || new Date().toISOString();
  const current = project.versions.find(version => version.id === project.activeVersionId) || project.versions.at(-1);
  if (!current) throw new Error('The project has no saved versions.');
  const updated = createProjectVersion(snapshot, current.kind, { id: current.id, createdAt: current.createdAt });
  return {
    ...project,
    name: String(snapshot.architecture?.appName || project.name).slice(0, 80),
    updatedAt: timestamp,
    activeVersionId: updated.id,
    versions: project.versions.map(version => version.id === updated.id ? updated : version)
  };
}

export function versionLabel(kind) {
  return ({
    generated: 'Initial architecture',
    regenerated: 'Regenerated alternative',
    improved: 'AI-improved architecture',
    repaired: 'Rule-based repair',
    manual: 'Saved snapshot'
  })[kind] || 'Architecture version';
}

function cryptoId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `cw-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
