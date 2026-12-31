/**
 * Modular Studio Core Kernel (Domain A — Valdevra Studio Pro ESDP).
 *
 * Strictly independent of individual Project runtimes and CMS rendering.
 * Provides:
 * - Explicit module registration with dependency cycle detection and lifecycle state
 * - Scoped service registry (dependency injection without hidden globals)
 * - Typed immutable event bus carrying scope/actor/projectId metadata
 * - Health aggregation across registered Studio Core modules
 */
import crypto from 'node:crypto';
import type {
  StudioEvent,
  StudioEventScope,
  StudioModuleHealth,
  StudioModuleLifecycleState,
  StudioModuleSnapshot,
} from '../core/esdpTypes.ts';

export interface StudioModuleDefinition {
  id: string;
  name: string;
  domain: 'studio' | 'projects' | 'catalog';
  version: string;
  owner: string;
  description: string;
  dependencies?: string[];
  requiredRole: 'authenticated' | 'project-member' | 'superadmin';
  onInit?: (ctx: StudioCoreModuleContext) => Promise<void> | void;
  onStart?: (ctx: StudioCoreModuleContext) => Promise<void> | void;
  onStop?: () => Promise<void> | void;
  checkHealth?: () => StudioModuleHealth;
}

export interface StudioCoreModuleContext {
  getService: <T>(key: string) => T | undefined;
  registerService: <T>(key: string, service: T) => void;
  emitEvent: <TPayload extends Record<string, unknown>>(event: {
    type: string;
    scope: StudioEventScope;
    projectId?: string;
    actorId: string;
    payload: TPayload;
  }) => StudioEvent<TPayload>;
}

interface InternalModuleRecord {
  definition: StudioModuleDefinition;
  state: StudioModuleLifecycleState;
  lastError?: string;
}

export type StudioEventListener = (event: Readonly<StudioEvent>) => void;

const MAX_RECENT_EVENTS = 250;

export function createStudioCoreKernel(options?: {
  logger?: {
    info: (msg: string, meta?: Record<string, unknown>) => void;
    warn: (msg: string, meta?: Record<string, unknown>) => void;
  };
}) {
  const startedAtMs = Date.now();
  const modules = new Map<string, InternalModuleRecord>();
  const services = new Map<string, unknown>();
  const listeners = new Map<string, Set<StudioEventListener>>();
  const globalListeners = new Set<StudioEventListener>();
  const recentEvents: StudioEvent[] = [];

  const emitEvent = <TPayload extends Record<string, unknown>>(input: {
    type: string;
    scope: StudioEventScope;
    projectId?: string;
    actorId: string;
    payload: TPayload;
  }): StudioEvent<TPayload> => {
    const frozenPayload = Object.freeze({ ...input.payload });
    const event: StudioEvent<TPayload> = Object.freeze({
      id: `evt-${crypto.randomBytes(8).toString('hex')}`,
      type: input.type,
      scope: input.scope,
      ...(input.projectId ? { projectId: input.projectId } : {}),
      actorId: input.actorId,
      timestamp: new Date().toISOString(),
      payload: frozenPayload,
    });
    recentEvents.unshift(event);
    if (recentEvents.length > MAX_RECENT_EVENTS) {
      recentEvents.length = MAX_RECENT_EVENTS;
    }

    const typeListeners = listeners.get(event.type);
    if (typeListeners) {
      for (const fn of typeListeners) {
        try {
          fn(event);
        } catch (err) {
          options?.logger?.warn('Studio Core event listener failed', {
            type: event.type,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }
    for (const fn of globalListeners) {
      try {
        fn(event);
      } catch (err) {
        options?.logger?.warn('Studio Core global event listener failed', {
          type: event.type,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return event;
  };

  const registerService = <T>(key: string, service: T): void => {
    if (!key.trim()) {
      throw new Error('Service key must be non-empty.');
    }
    services.set(key.trim(), service);
  };

  const getService = <T>(key: string): T | undefined => {
    return services.get(key.trim()) as T | undefined;
  };

  const createContext = (): StudioCoreModuleContext => ({
    getService,
    registerService,
    emitEvent,
  });

  const registerModule = (definition: StudioModuleDefinition): void => {
    if (!definition.id.trim()) {
      throw new Error('Studio Core module id must be non-empty.');
    }
    if (modules.has(definition.id)) {
      throw new Error(`Duplicate Studio Core module "${definition.id}".`);
    }
    modules.set(definition.id, {
      definition: {
        ...definition,
        dependencies: [...(definition.dependencies ?? [])],
      },
      state: 'registered',
    });
  };

  const resolveBootOrder = (): StudioModuleDefinition[] => {
    const visited = new Set<string>();
    const visiting = new Set<string>();
    const ordered: StudioModuleDefinition[] = [];

    const visit = (id: string, stack: string[]) => {
      if (visited.has(id)) return;
      const rec = modules.get(id);
      if (!rec) {
        throw new Error(
          `Missing Studio Core module dependency "${id}" (required by ${stack.join(' -> ')}).`
        );
      }
      if (visiting.has(id)) {
        throw new Error(
          `Circular Studio Core module dependency detected: ${[...stack, id].join(' -> ')}.`
        );
      }
      visiting.add(id);
      for (const dep of rec.definition.dependencies ?? []) {
        visit(dep, [...stack, id]);
      }
      visiting.delete(id);
      visited.add(id);
      ordered.push(rec.definition);
    };

    for (const id of modules.keys()) {
      visit(id, []);
    }
    return ordered;
  };

  const bootstrap = async (): Promise<{ order: string[] }> => {
    const ordered = resolveBootOrder();
    const ctx = createContext();
    for (const def of ordered) {
      const rec = modules.get(def.id)!;
      try {
        if (def.onInit) await def.onInit(ctx);
        rec.state = 'initialized';
        if (def.onStart) await def.onStart(ctx);
        rec.state = 'running';
        rec.lastError = undefined;
      } catch (err) {
        rec.state = 'failed';
        rec.lastError = err instanceof Error ? err.message : String(err);
        options?.logger?.warn(`Studio Core module "${def.id}" failed to start`, {
          error: rec.lastError,
        });
      }
    }
    return { order: ordered.map((d) => d.id) };
  };

  const shutdown = async (): Promise<void> => {
    const ordered = [...modules.values()].reverse();
    for (const rec of ordered) {
      if (rec.state === 'stopped') continue;
      try {
        if (rec.definition.onStop) await rec.definition.onStop();
        rec.state = 'stopped';
      } catch (err) {
        rec.state = 'failed';
        rec.lastError = err instanceof Error ? err.message : String(err);
      }
    }
  };

  const subscribe = (type: string, listener: StudioEventListener): (() => void) => {
    if (type === '*') {
      globalListeners.add(listener);
      return () => {
        globalListeners.delete(listener);
      };
    }
    let bucket = listeners.get(type);
    if (!bucket) {
      bucket = new Set();
      listeners.set(type, bucket);
    }
    bucket.add(listener);
    return () => {
      bucket?.delete(listener);
      if (bucket && bucket.size === 0) listeners.delete(type);
    };
  };

  const getModuleSnapshots = (): StudioModuleSnapshot[] => {
    const nowIso = new Date().toISOString();
    return [...modules.values()].map((rec) => {
      let health: StudioModuleHealth;
      if (rec.state === 'failed') {
        health = { status: 'failed', detail: rec.lastError, checkedAt: nowIso };
      } else if (rec.state === 'stopped') {
        health = { status: 'stopped', checkedAt: nowIso };
      } else if (rec.definition.checkHealth) {
        try {
          health = rec.definition.checkHealth();
        } catch (err) {
          health = {
            status: 'degraded',
            detail: err instanceof Error ? err.message : String(err),
            checkedAt: nowIso,
          };
        }
      } else {
        health = { status: 'healthy', checkedAt: nowIso };
      }
      return {
        id: rec.definition.id,
        name: rec.definition.name,
        domain: rec.definition.domain,
        version: rec.definition.version,
        owner: rec.definition.owner,
        description: rec.definition.description,
        dependencies: [...(rec.definition.dependencies ?? [])],
        requiredRole: rec.definition.requiredRole,
        state: rec.state,
        health,
      };
    });
  };

  const getUptimeSec = (): number => Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000));

  const getRecentEvents = (filter?: { projectId?: string; limit?: number }): StudioEvent[] => {
    const limit = Math.min(Math.max(1, filter?.limit ?? 50), MAX_RECENT_EVENTS);
    const items = filter?.projectId
      ? recentEvents.filter((e) => e.projectId === filter.projectId)
      : recentEvents;
    return items.slice(0, limit);
  };

  return {
    registerModule,
    registerService,
    getService,
    resolveBootOrder,
    bootstrap,
    shutdown,
    emitEvent,
    subscribe,
    getModuleSnapshots,
    getRecentEvents,
    getUptimeSec,
  };
}

export type StudioCoreKernel = ReturnType<typeof createStudioCoreKernel>;
