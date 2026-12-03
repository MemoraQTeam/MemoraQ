/**
 * MemoraQ API client. Talks straight to Firebase with an API key (no servers
 * of our own): the key opens an anonymous session that the Firestore rules tie
 * to the account that owns the key and to its permissions.
 */
import {
  deleteApp,
  getApps,
  initializeApp,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
  inMemoryPersistence,
  signInAnonymously,
  deleteDoc,
  doc,
  getDoc,
  getFirestore,
  initializeFirestore,
  serverTimestamp,
  setDoc,
  setLogLevel,
  updateDoc,
} from '../../libs/firebase-lite.js';
import { zodToJsonSchema } from '../../libs/zod.js';
import { API_KEY_RE, API_RESOURCES, paths } from '../core/index.js';
import { FIREBASE_CONFIG } from '../config.js';
import { ACTIONS, findAction } from './actions.js';
import { Brain } from './brain.js';
import { forbidden, MemoraQError, parse, toMemoraQError, unauthorized } from './errors.js';
import { iso } from './normalize.js';

export const SDK_VERSION = '1.1.0';

/**
 * @typedef {object} ConnectOptions
 * @property {object} [firebaseConfig]  another Firebase project (defaults to MemoraQ's)
 * @property {boolean} [persistSession] remember the session in the browser (IndexedDB) so each
 *   page load does not create a new one. Default: yes in browsers, no elsewhere.
 *
 * @typedef {object} KeyInfo
 * @property {string} uid
 * @property {string} name
 * @property {string} key       partial view of the key, e.g. `mq_AbCd…wXyZ`
 * @property {boolean} active
 * @property {Record<string, string[]>} perms
 * @property {string|null} createdAt
 * @property {string|null} lastUsedAt
 * @property {string|null} expiresAt
 */

const RESOURCE_LABELS = { projects: 'projects', tasks: 'tasks', tags: 'tags', agenda: 'agenda', content: 'pages', settings: 'settings' };
const ACTION_LABELS = { read: 'read', create: 'create', update: 'edit', delete: 'delete' };

const toolNameOf = (name) => name.replace(/\./g, '_');

const permLabel = (p) => {
  const [r, a] = p.split(':');
  return `${ACTION_LABELS[a] ?? a} ${RESOURCE_LABELS[r] ?? r}`;
};

const schemaCache = new Map();
function jsonSchemaOf(def) {
  let s = schemaCache.get(def.name);
  if (!s) {
    s = zodToJsonSchema(def.params, { target: 'jsonSchema7', $refStrategy: 'none', effectStrategy: 'input' });
    delete s.$schema;
    if (!s.type) s.type = 'object';
    schemaCache.set(def.name, s);
  }
  return s;
}

/** Action catalog with JSON Schema parameters (no key needed). */
export function describe() {
  return ACTIONS.map((a) => ({
    name: a.name,
    toolName: toolNameOf(a.name),
    group: a.group,
    description: a.description,
    needs: a.needs,
    mayNeed: a.mayNeed ?? [],
    params: jsonSchemaOf(a),
    example: a.example,
  }));
}

function shortHash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

const isBrowser = typeof window !== 'undefined' && typeof indexedDB !== 'undefined';

// Errors are returned as MemoraQError; Firestore does not need to print them.
setLogLevel('silent');

/**
 * Connects to MemoraQ with an API key.
 *
 * ```js
 * const mq = await MemoraQ.connect('mq_…');
 * const today = await mq.agenda.today();
 * await mq.tasks.create({ title: 'Call Ana', schedule: '2026-12-03' });
 * ```
 * @param {string} apiKey
 * @param {ConnectOptions} [options]
 * @returns {Promise<MemoraQClient>}
 */
export async function connect(apiKey, options = {}) {
  const secret = String(apiKey ?? '').trim();
  if (!API_KEY_RE.test(secret))
    throw unauthorized('Invalid key format: it must start with "mq_" (copy it from Settings → API in MemoraQ)');

  const persist = options.persistSession ?? isBrowser;
  const name = persist
    ? `memoraq-${shortHash(secret)}`
    : `memoraq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  let app = getApps().find((a) => a.name === name);
  const fresh = !app;
  app ??= initializeApp(options.firebaseConfig ?? FIREBASE_CONFIG, name);

  let auth;
  let db;
  if (fresh) {
    auth = initializeAuth(app, {
      persistence: persist ? [indexedDBLocalPersistence, inMemoryPersistence] : inMemoryPersistence,
    });
    db = initializeFirestore(app, { ignoreUndefinedProperties: true });
  } else {
    auth = getAuth(app);
    db = getFirestore(app);
  }

  try {
    await auth.authStateReady();
    if (!auth.currentUser) await signInAnonymously(auth);
    const sessionUid = auth.currentUser.uid;
    // The session links this anonymous sign-in to the key; the rules check the key on every operation.
    const sessionRef = doc(db, paths.apiSession(sessionUid));
    const current = await getDoc(sessionRef).catch(() => null);
    if (current?.data()?.key !== secret) await setDoc(sessionRef, { key: secret, createdAt: serverTimestamp() });
    const keySnap = await getDoc(doc(db, paths.apiKey(secret)));
    if (!keySnap.exists()) throw unauthorized('The key does not exist');
    const client = new MemoraQClient(app, auth, db, secret, keySnap.data(), persist);
    client.touch();
    return client;
  } catch (e) {
    if (fresh) await deleteApp(app).catch(() => {});
    const err = toMemoraQError(e);
    if (err.status === 403 || err.status === 404) throw unauthorized('Invalid, turned off or expired API key');
    throw err;
  }
}

/**
 * A connected client. Besides `call`, every action is available as a method:
 * `mq.projects.list()`, `mq.tasks.create({...})`, `mq.agenda.today()`, `mq.summary()`…
 */
export class MemoraQClient {
  #app;
  #auth;
  #db;
  #secret;
  #keyData;
  #persistent;
  #brain;
  #lastTouch = 0;
  #closed = false;

  constructor(app, auth, db, secret, keyData, persistent) {
    this.#app = app;
    this.#auth = auth;
    this.#db = db;
    this.#secret = secret;
    this.#keyData = keyData;
    this.#persistent = persistent;
    this.#brain = new Brain(db, String(keyData.uid));
    for (const def of ACTIONS) {
      const [ns, method] = def.name.includes('.') ? def.name.split('.') : [null, def.name];
      const fn = (a, b) => this.call(def.name, this.#argsToParams(def, a, b));
      if (ns) (this[ns] ??= {})[method] = fn;
      else if (def.name !== 'batch') this[method] = fn;
    }
  }

  /** The connected key (without the full secret). @returns {KeyInfo} */
  get key() {
    const k = this.#keyData;
    return {
      uid: String(k.uid),
      name: String(k.name ?? ''),
      key: `${this.#secret.slice(0, 7)}…${this.#secret.slice(-4)}`,
      active: k.active === true,
      perms: this.#perms,
      createdAt: iso(k.createdAt),
      lastUsedAt: iso(k.lastUsedAt),
      expiresAt: iso(k.expiresAt),
    };
  }

  get #perms() {
    const raw = this.#keyData.perms ?? {};
    return Object.fromEntries(API_RESOURCES.map((r) => [r, Array.isArray(raw[r]) ? raw[r] : []]));
  }

  /** Does the key have this permission? `mq.can('tasks:create')` or `mq.can('tasks', 'create')`. */
  can(permission, act) {
    const [r, a] = act ? [permission, act] : permission.split(':');
    return this.#perms[r]?.includes(a) ?? false;
  }

  /** Can the key run this action? (required permissions) */
  canRun(actionName) {
    const def = findAction(actionName);
    return !!def && def.needs.every((p) => this.can(p));
  }

  /** Reads the key again (permissions, state and expiry) from Firebase. */
  async refresh() {
    const snap = await getDoc(doc(this.#db, paths.apiKey(this.#secret))).catch((e) => {
      throw toMemoraQError(e);
    });
    if (!snap.exists()) throw unauthorized('The key no longer exists');
    this.#keyData = snap.data();
    return this.key;
  }

  /** Records the key's last use (at most once every 5 minutes). */
  touch() {
    if (Date.now() - this.#lastTouch < 5 * 60_000) return;
    this.#lastTouch = Date.now();
    updateDoc(doc(this.#db, paths.apiKey(this.#secret)), { lastUsedAt: serverTimestamp() }).catch(() => {});
  }

  #argsToParams(def, a, b) {
    if (a !== null && typeof a === 'object' && !Array.isArray(a)) return { ...a, ...(b ?? {}) };
    if (a === undefined) return b ?? {};
    const shape = def.params.shape;
    const key = def.positional ?? (shape && 'id' in shape ? 'id' : undefined);
    if (!key) throw new MemoraQError(400, 'bad_request', `"${def.name}" expects a parameters object`);
    return { [key]: a, ...(b ?? {}) };
  }

  /**
   * Runs an action by name (dynamic call).
   * `await mq.call('tasks.list', { status: 'todo' })`
   */
  async call(actionName, params) {
    if (this.#closed) throw new MemoraQError(400, 'closed', 'The client is disconnected');
    const def = findAction(actionName);
    if (!def) {
      const near = ACTIONS.filter((a) => a.name.split('.')[0] === actionName.split(/[._]/)[0]).map((a) => a.name);
      throw new MemoraQError(404, 'unknown_action', `There is no action "${actionName}"`, {
        available: near.length ? near : ACTIONS.map((a) => a.name),
      });
    }
    const input = parse(def.params, params ?? {});
    this.#assertUsable();
    const missing = def.needs.filter((p) => !this.can(p));
    if (missing.length) {
      throw forbidden(
        `The key "${this.#keyData.name}" is not allowed to run "${def.name}". Missing: ${missing.map(permLabel).join(', ')}`,
        { action: def.name, missing },
      );
    }
    this.#brain.clearCache();
    this.touch();
    try {
      return await def.run(input, {
        brain: this.#brain,
        call: (n, p) => this.call(n, p),
        keyInfo: () => ({ ...this.key }),
      });
    } catch (e) {
      const err = toMemoraQError(e);
      if (err.status === 403 && !err.details) {
        await this.refresh().catch(() => {});
        const why =
          this.#keyData.active !== true ? 'The key is turned off' : this.#expired() ? 'The key has expired' : null;
        const maybe = [...def.needs, ...(def.mayNeed ?? [])].filter((p) => !this.can(p));
        throw forbidden(
          why ??
            `Permission denied in "${def.name}".${maybe.length ? ` It may need: ${maybe.map(permLabel).join(', ')}` : ''}`,
          { action: def.name, missing: maybe },
        );
      }
      throw err;
    }
  }

  #expired() {
    const exp = this.#keyData.expiresAt;
    return !!exp?.toMillis && exp.toMillis() <= Date.now();
  }

  #assertUsable() {
    if (this.#keyData.active !== true) throw forbidden('The key is turned off; turn it on in MemoraQ → Settings → API');
    if (this.#expired()) throw forbidden('The key has expired');
  }

  /** Runs several actions in sequence. */
  batch(operations, options = {}) {
    return this.call('batch', { operations, stopOnError: options.stopOnError ?? false });
  }

  /** Available actions (all of them, or only the ones this key can run). */
  actions(options = {}) {
    return describe()
      .map((a) => ({ ...a, allowed: a.needs.every((p) => this.can(p)) }))
      .filter((a) => !options.onlyAllowed || a.allowed);
  }

  /**
   * Tool definitions for AI assistants (only the ones the key can use).
   * Run the one the model picks with `mq.runTool(name, input)`.
   * @param {{ format?: 'anthropic'|'openai'|'mcp', all?: boolean }} [options]
   */
  tools(options = {}) {
    const list = this.actions({ onlyAllowed: !options.all });
    switch (options.format ?? 'anthropic') {
      case 'openai':
        return list.map((a) => ({
          type: 'function',
          function: { name: a.toolName, description: a.description, parameters: a.params },
        }));
      case 'mcp':
        return list.map((a) => ({ name: a.toolName, description: a.description, inputSchema: a.params }));
      default:
        return list.map((a) => ({ name: a.toolName, description: a.description, input_schema: a.params }));
    }
  }

  /** Runs a tool and always returns a serializable object (`{ ok, data }` or `{ ok: false, error }`). */
  async runTool(toolName, input) {
    try {
      return { ok: true, data: await this.call(toolName, input ?? {}) };
    } catch (e) {
      return { ok: false, error: toMemoraQError(e).toJSON() };
    }
  }

  /**
   * Closes the connection. When the session is not remembered it is also
   * removed (deletes the anonymous sign-in created for this key).
   */
  async disconnect() {
    if (this.#closed) return;
    this.#closed = true;
    if (!this.#persistent) {
      const user = this.#auth.currentUser;
      if (user) {
        await deleteDoc(doc(this.#db, paths.apiSession(user.uid))).catch(() => {});
        await user.delete().catch(() => {});
      }
    }
    await deleteApp(this.#app).catch(() => {});
  }
}
