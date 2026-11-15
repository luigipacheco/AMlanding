// Authored parameters only. DOM, solver caches, playback and hardware sessions are not persisted.
// Node graphs are checked by core/nodes/graph.js, given by the Robot IDE (setGraphParser) so that tutorials,
// which never hold Nodes objects, do not load the node system.
let graphs = null;
export function setGraphParser(g) { graphs = g; }
const parseGraph = source => { if (!graphs) throw new Error('This project has Nodes objects: open it in the Robot IDE'); return graphs.parseGraph(source); };
const defaultGraph = () => graphs?.defaultGraph() ?? { nodes: [{ id: 'n1', kind: 'output', x: 320, y: 40, params: {} }], links: [] };
// Node groups (core/nodes/groups.js) come with the graph checks: the Robot IDE gives both (core/app.js).
const parseNodeGroups = source => { if (!graphs?.parseNodeGroups) throw new Error('This project has node groups: open it in the Robot IDE'); return graphs.parseNodeGroups(source); };
const MAX_IMPORT_FACES = 200000;   // as core/mesh-import.js

export const MAX_PROJECT_BYTES = 32_000_000;   // imported meshes make projects large
const copy = value => structuredClone(value);
const safeKey = key => typeof key === 'string' && key.length <= 200
  && !['__proto__', 'constructor', 'prototype'].includes(key);
const plain = value => value && typeof value === 'object' && !Array.isArray(value);
export const OVERLAY_DEFAULTS = Object.freeze({ frames: false, axes: false, labels: false });

export function parseProject(text, robotIds) {
  if (typeof text !== 'string' || text.length > MAX_PROJECT_BYTES) throw new Error('Project must be smaller than 32 MB');
  const source = JSON.parse(text);
  if (source?.schemaVersion !== 1 || !robotIds.includes(source.activeRobotId) || !plain(source.contexts)) {
    throw new Error('Unsupported project version or robot');
  }
  const entries = Object.entries(source.contexts);
  if (entries.length > 256) throw new Error('Too many project contexts');
  const contexts = {};
  for (const [id, context] of entries) {
    if (!safeKey(id) || !robotIds.includes(context?.robotId) || !plain(context.values)) throw new Error('Invalid project context');
    const values = Object.entries(context.values);
    if (values.length > 256) throw new Error('Too many parameters');
    for (const [key, value] of values) {
      if (!safeKey(key) || !(typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))
        || (typeof value === 'string' && value.length <= 256))) throw new Error(`Invalid parameter: ${key}`);
    }
    contexts[id] = { robotId: context.robotId, values: Object.fromEntries(values) };
  }
  const out = { schemaVersion: 1, activeRobotId: source.activeRobotId, contexts };
  if (source.registry !== undefined && source.registry !== null) out.registry = parseRegistry(source.registry, robotIds);
  if (out.registry) {
    const legacy = contexts[`workspace/${out.registry.active}`]?.values;
    if (source.viewportOverlays !== undefined && !plain(source.viewportOverlays)) throw new Error('Invalid viewport overlays');
    const overlays = { ...OVERLAY_DEFAULTS };
    for (const key of Object.keys(overlays)) {
      const value = source.viewportOverlays?.[key];
      if (value !== undefined && typeof value !== 'boolean') throw new Error(`Invalid viewport overlay: ${key}`);
      overlays[key] = value ?? (!source.viewportOverlays && legacy?.[key] === 'On');
    }
    if (Object.values(overlays).some(Boolean) || source.viewportOverlays) out.viewportOverlays = overlays;
    for (const [id, context] of Object.entries(contexts)) {
      if (/^workspace\/r\d+$/.test(id)) for (const key of Object.keys(overlays)) delete context.values[key];
    }
  }
  if (source.objects !== undefined && source.objects !== null) out.objects = parseObjects(source.objects);
  if (source.assets !== undefined && source.assets !== null) out.assets = parseAssets(source.assets);
  if (source.timeline !== undefined && source.timeline !== null) out.timeline = parseTimeline(source.timeline);
  if (source.nodeGroups !== undefined && source.nodeGroups !== null) {
    out.nodeGroups = parseNodeGroups(source.nodeGroups);
    graphs.syncGroupUsers(out);       // a Group node's sockets are its group's, whatever the file says
  }
  if (source.texts !== undefined && source.texts !== null) out.texts = parseTexts(source.texts);
  if (source.collections !== undefined && source.collections !== null) out.collections = parseCollections(source.collections);
  if (typeof source.playhead === 'number' && Number.isFinite(source.playhead) && source.playhead >= 0) out.playhead = Math.min(source.playhead, out.timeline?.end ?? 3600);
  if (source.ids !== undefined && source.ids !== null) {
    if (!plain(source.ids)) throw new Error('Invalid id counters');
    out.ids = {};
    for (const k of ID_KINDS) {
      const v = source.ids[k];
      if (v === undefined) continue;
      if (!Number.isInteger(v) || v < 0 || v > 999999) throw new Error('Invalid id counters');
      out.ids[k] = v;
    }
  }
  if (source.selected !== undefined && source.selected !== null) {
    if (!out.objects?.some(o => o.uid === source.selected)) throw new Error('Invalid selection');
    out.selected = source.selected;
  }
  return out;
}

/**
 * A new id ('o12', 'r3', 't7') that this project never used before. The highest number handed out is kept in
 * data.ids, so the id of something deleted is not given to the next thing made: references to the deleted one
 * (path chains, timeline tasks, Object Info) stay broken instead of quietly pointing at the newcomer.
 */
const ID_KINDS = ['o', 'r', 't', 'x', 'c', 'g'];
export function nextId(data, kind, used) {
  const ids = data.ids ||= {};
  const n = Math.max(ids[kind] || 0, ...used.map(id => +id.slice(1))) + 1;
  ids[kind] = n;
  return kind + n;
}

/** Limits of what a project may hold. The editor keeps to them, so anything it saves opens again. */
export const MAX_POSITION = 100000;   // mm
export const MAX_ROTATION = 3600;     // degrees
export const MAX_SIZE = 100000;       // mm
export const MAX_SECONDS = 3600;      // timeline length, and a task's start and duration

/**
 * Scene objects (Shift+A): simple shapes placed in the scene, in world coordinates.
 * [{ uid, type, name, pos: [x, y, z mm], rot: [rx, ry, rz deg, X-Y-Z], size: [x, y, z mm], verts?: [x, y] (grid) }]
 * A grid is flat: its size z is 0. Projects from before the grid used 'plane', read as a grid.
 * A geometry object has no size: it holds a node graph (core/nodes/graph.js) that makes its geometry.
 * An empty has only a place (position and rotation): a reference that nodes read with Object Info.
 */
export const MAX_OBJECTS = 64;
export const OBJECT_TYPES = ['grid', 'cube', 'cylinder', 'sphere', 'geometry', 'empty'];
/** How an empty is drawn (Blender's empty display types; Arrows is the red / green / blue frame, like the TCP). */
export const EMPTY_DISPLAYS = ['Plain Axes', 'Arrows', 'Circle', 'Cube', 'Sphere'];
export function parseObjects(source) {
  if (!Array.isArray(source) || source.length > MAX_OBJECTS) throw new Error('Invalid scene objects');
  const seen = new Set();
  const nums = (a, n, max) => Array.isArray(a) && a.length === n && a.every(v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max);
  return source.map(o => {
    if (!plain(o) || typeof o.uid !== 'string' || !/^o\d{1,6}$/.test(o.uid) || seen.has(o.uid)) throw new Error('Invalid object id');
    const type = o.type === 'plane' ? 'grid' : o.type;
    if (!OBJECT_TYPES.includes(type)) throw new Error(`Unknown object type: ${o.type}`);
    if (typeof o.name !== 'string' || o.name.length > 64) throw new Error('Invalid object name');
    if (type === 'geometry' || type === 'empty') {
      if (!nums(o.pos, 3, MAX_POSITION) || !nums(o.rot, 3, MAX_ROTATION)) throw new Error('Invalid object transform');
      seen.add(o.uid);
      const out = { uid: o.uid, type, name: o.name, pos: o.pos.slice(), rot: o.rot.slice() };
      if (type === 'geometry') {
        out.graph = parseGraph(o.graph ?? defaultGraph());
        if (o.showEmpty !== undefined && typeof o.showEmpty !== 'boolean') throw new Error('Invalid Nodes empty visibility');
        out.showEmpty = o.showEmpty ?? true;
      }
      if (type === 'empty') {
        out.display = o.display ?? 'Plain Axes'; out.dsize = o.dsize ?? 200;
        if (!EMPTY_DISPLAYS.includes(out.display) || !(typeof out.dsize === 'number' && out.dsize >= 1 && out.dsize <= 10000)) throw new Error('Invalid empty display');
      }
      return out;
    }
    if (!nums(o.pos, 3, MAX_POSITION) || !nums(o.rot, 3, MAX_ROTATION) || !nums(o.size, 3, MAX_SIZE) || o.size.some(v => v < 0)
      || o.size[0] === 0 || o.size[1] === 0 || (type !== 'grid' && o.size[2] === 0)) throw new Error('Invalid object transform');
    seen.add(o.uid);
    const out = { uid: o.uid, type, name: o.name, pos: o.pos.slice(), rot: o.rot.slice(), size: o.size.slice() };
    if (type === 'grid') {
      const verts = o.verts ?? [11, 11];
      if (!nums(verts, 2, 200) || verts.some(v => !Number.isInteger(v) || v < 2)) throw new Error('Invalid grid vertices');
      out.verts = verts.slice();
      if (o.type === 'plane') out.size[2] = 0;
    }
    return out;
  });
}

/**
 * The timeline (core/timeline.js): { end (s), tasks: [{ id, robot, name, start (s), duration (s), paths: [object uids] }] }.
 * A task whose robot or objects are gone stays in the file and shows as broken; it is not an error.
 */
export const MAX_TASKS = 64;
/** A missing orientation in an older task means the home TCP with no local offset. */
/**
 * A task's tool orientation, as the add-on has it:
 *   source 'fixed'      one rotation for every target: offset, XYZ Euler degrees in the robot base (Path > Tool
 *                       Orientation > Set from Current copies the TCP's, like the add-on's Set Orientation from Current)
 *   source 'attribute'  one rotation per target: the Point Vector `orientation` (XYZ Euler degrees, robot base)
 *   object (boolean)    the desired rotation also turns with the path object's rotation (the add-on's Apply Object
 *                       Transform). An object that is not rotated changes nothing.
 * Both rotations describe the target: its Z points up, off the surface, and the tool points down onto it
 * (core/timeline.js tcpForTarget). 0, 0, 0 on an object that is not rotated is the tool straight down.
 * Older tasks may hold 'object', 'custom', 'home' or 'above' (earlier versions of this panel); they still bake as before.
 */
export const ORIENTATION_SOURCES = ['fixed', 'attribute', 'object', 'custom', 'home', 'above'];
export function parseTaskOrientation(value) {
  if (!plain(value) || !ORIENTATION_SOURCES.includes(value.source) || !Array.isArray(value.offset)
    || value.offset.length !== 3 || !value.offset.every(v => Number.isFinite(v) && Math.abs(v) <= 180)
    || (value.object !== undefined && typeof value.object !== 'boolean')) {
    throw new Error('Invalid task orientation');
  }
  const out = { source: value.source, offset: value.offset.slice() };
  if (value.object) out.object = true;
  return out;
}
export function parseTimeline(source) {
  if (!plain(source) || !Array.isArray(source.tasks) || source.tasks.length > MAX_TASKS) throw new Error('Invalid timeline');
  const end = source.end;
  if (typeof end !== 'number' || !(end >= 1 && end <= MAX_SECONDS)) throw new Error('Invalid timeline length');
  const seen = new Set();
  const tasks = source.tasks.map(k => {
    if (!plain(k) || typeof k.id !== 'string' || !/^t\d{1,6}$/.test(k.id) || seen.has(k.id)) throw new Error('Invalid task id');
    if (typeof k.robot !== 'string' || !/^r\d{1,6}$/.test(k.robot)) throw new Error('Invalid task robot');
    if (typeof k.name !== 'string' || k.name.length > 64) throw new Error('Invalid task name');
    if (![k.start, k.duration].every(v => typeof v === 'number' && Number.isFinite(v)) || k.start < 0 || k.start > MAX_SECONDS || !(k.duration >= 0.1 && k.duration <= MAX_SECONDS)) throw new Error('Invalid task timing');
    if (!Array.isArray(k.paths) || k.paths.length > MAX_CHAIN || !k.paths.every(p => typeof p === 'string' && /^o\d{1,6}$/.test(p))) throw new Error('Invalid task paths');
    seen.add(k.id);
    const task = { id: k.id, robot: k.robot, name: k.name, start: k.start, duration: k.duration, paths: k.paths.slice() };
    if (k.orientation !== undefined) task.orientation = parseTaskOrientation(k.orientation);
    return task;
  });
  return { end, tasks };
}

/**
 * Texts (the Text Editor's text blocks, as Blender's): [{ id 'x1', name, body }]. One kind, as in Blender: what a
 * text holds (a robot program, a script, a note) shows only in its name's extension (.script, .src, .py, .txt).
 * Projects saved while texts had a kind and a language still open; those fields are dropped.
 */
export const MAX_TEXTS = 64;
export const MAX_TEXT_CHARS = 1_000_000;
export function parseTexts(source) {
  if (!Array.isArray(source) || source.length > MAX_TEXTS) throw new Error('Invalid texts');
  const seen = new Set();
  return source.map(t => {
    if (!plain(t) || typeof t.id !== 'string' || !/^x\d{1,6}$/.test(t.id) || seen.has(t.id)) throw new Error('Invalid text id');
    if (typeof t.name !== 'string' || !t.name || t.name.length > 64) throw new Error('Invalid text name');
    if (typeof t.body !== 'string' || t.body.length > MAX_TEXT_CHARS) throw new Error(`Text ${t.name} is too long`);
    seen.add(t.id);
    return { id: t.id, name: t.name, body: t.body };
  });
}

/**
 * Collections (Blender's): named groups of scene objects, [{ id 'c1', name, objects: [object uids] }]. An object may
 * be in several. RMPflow (Move > Follow Target) keeps the robot away from the objects of one collection, by default
 * the one named Obstacles, as the add-on's Puppet Mode takes an obstacle collection. A deleted object's uid may stay
 * in a list (it is skipped), as a deleted path object stays in a task.
 */
export const MAX_COLLECTIONS = 32;
export function parseCollections(source) {
  if (!Array.isArray(source) || source.length > MAX_COLLECTIONS) throw new Error('Invalid collections');
  const seen = new Set();
  return source.map(c => {
    if (!plain(c) || typeof c.id !== 'string' || !/^c\d{1,6}$/.test(c.id) || seen.has(c.id)) throw new Error('Invalid collection id');
    if (typeof c.name !== 'string' || !c.name || c.name.length > 64) throw new Error('Invalid collection name');
    if (!Array.isArray(c.objects) || c.objects.length > MAX_OBJECTS || new Set(c.objects).size !== c.objects.length
      || !c.objects.every(u => typeof u === 'string' && /^o\d{1,6}$/.test(u))) throw new Error(`Invalid objects in collection ${c.name}`);
    seen.add(c.id);
    return { id: c.id, name: c.name, objects: c.objects.slice() };
  });
}

/**
 * Imported mesh files, by id: { name, positions: [x, y, z, ...] (file units), faces: [[i, ...]] }.
 * Kept outside the undo history (ProjectStore.assets); saved with the project.
 */
export const MAX_ASSETS = 16;
export function parseAssets(source) {
  if (!plain(source) || Object.keys(source).length > MAX_ASSETS) throw new Error('Invalid imported files');
  const out = new Map();
  let faces = 0;
  for (const [id, a] of Object.entries(source)) {
    if (!/^a[0-9a-z]{1,16}$/.test(id) || !plain(a) || typeof a.name !== 'string' || a.name.length > 128) throw new Error('Invalid imported file');
    if (!Array.isArray(a.positions) || a.positions.length % 3 || !a.positions.every(v => typeof v === 'number' && Number.isFinite(v))) throw new Error(`Invalid points in ${a.name}`);
    const n = a.positions.length / 3;
    if (!Array.isArray(a.faces) || (faces += a.faces.length) > MAX_IMPORT_FACES * 2) throw new Error('Too many imported faces');
    for (const f of a.faces) if (!Array.isArray(f) || f.length < 3 || f.length > 64 || !f.every(i => Number.isInteger(i) && i >= 0 && i < n)) throw new Error(`Invalid faces in ${a.name}`);
    out.set(id, { name: a.name, positions: Float64Array.from(a.positions), faces: a.faces.map(f => f.slice()) });
  }
  return out;
}

/**
 * The robot registry (Animaquina's robot slots): every robot in the scene, each with its own base.
 * { robots: [{ uid, model, name, base: [x, y, z (mm), yaw (deg)], paths?: [object uid, ...], target?: object uid }], active: uid }
 * paths: the robot's path chain, curve or mesh objects followed in order (a missing object is skipped).
 * target: the robot's TCP target, an empty in the scene (as the add-on's slot.target_object), in world coordinates.
 */
export const MAX_ROBOTS = 8;
export const MAX_CHAIN = 16;
export function parseRegistry(source, robotIds) {
  if (!plain(source) || !Array.isArray(source.robots) || !source.robots.length || source.robots.length > MAX_ROBOTS) {
    throw new Error('Invalid robot registry');
  }
  const seen = new Set();
  const robots = source.robots.map(r => {
    if (!plain(r) || typeof r.uid !== 'string' || !/^r\d{1,6}$/.test(r.uid) || seen.has(r.uid)) throw new Error('Invalid robot id');
    if (!robotIds.includes(r.model)) throw new Error(`Unknown robot model: ${r.model}`);
    if (typeof r.name !== 'string' || r.name.length > 64) throw new Error('Invalid robot name');
    if (!Array.isArray(r.base) || r.base.length !== 4 || !r.base.every(v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 100000)) {
      throw new Error('Invalid robot base');
    }
    seen.add(r.uid);
    const out = { uid: r.uid, model: r.model, name: r.name, base: r.base.slice() };
    if (r.paths !== undefined) {
      if (!Array.isArray(r.paths) || r.paths.length > MAX_CHAIN || !r.paths.every(p => typeof p === 'string' && /^o\d{1,6}$/.test(p))) throw new Error('Invalid path chain');
      out.paths = r.paths.slice();
    }
    if (r.target !== undefined) {           // the robot's target: an empty among the scene objects (a missing one is made again)
      if (typeof r.target !== 'string' || !/^o\d{1,6}$/.test(r.target)) throw new Error('Invalid robot target');
      out.target = r.target;
    }
    return out;
  });
  if (!seen.has(source.active)) throw new Error('Invalid active robot');
  return { robots, active: source.active };
}

/** A small, UI-independent document owner. Transactions group a drag or modal edit into one undo step. */
export class ProjectStore {
  constructor(robotIds, { limit = 100 } = {}) {
    this.robotIds = robotIds;
    this.limit = limit;
    this.data = { schemaVersion: 1, activeRobotId: robotIds[0], contexts: {} };
    this.overlays = { ...OVERLAY_DEFAULTS }; // viewport state stays outside robot edits and undo history
    this.past = []; this.future = []; this.pending = null; this.revision = 0;
    this.assets = new Map();   // imported meshes: big and unchanging, so outside the undo snapshots
  }

  /** Ids of the imported files some Import Mesh node still uses. */
  usedAssets() {
    const used = new Set();
    const graphsOf = [...(this.data.objects || []).map(o => o.graph), ...(this.data.nodeGroups || []).map(g => g.graph)];
    for (const graph of graphsOf) for (const n of graph?.nodes || []) if (n.kind === 'import_mesh' && n.params.asset) used.add(n.params.asset);
    return used;
  }

  /** Add an imported mesh; returns its id. Throws when the project could not be saved and opened with it. */
  addAsset(name, positions, faces) {
    const used = [...this.usedAssets()].map(id => this.assets.get(id)).filter(Boolean);
    if (used.length >= MAX_ASSETS) throw new Error(`a project holds up to ${MAX_ASSETS} imported files`);
    if (used.reduce((n, a) => n + a.faces.length, faces.length) > MAX_IMPORT_FACES * 2) throw new Error(`a project holds up to ${MAX_IMPORT_FACES * 2} imported faces`);
    const id = `a${Date.now().toString(36)}${(this.assets.size + 1).toString(36)}`;
    this.assets.set(id, { name: String(name).slice(0, 128), positions: Float64Array.from(positions), faces });
    return id;
  }

  values(id, robotId, specs) {
    const context = this.data.contexts[id] ||= { robotId, values: {} };
    const values = context.values;
    // Whitelist parameters against the active editor's schema. Missing/new inputs use their defaults.
    const keys = new Set();
    for (const s of specs) {
      if (!s.key || !Object.hasOwn(s, 'value')) continue;
      keys.add(s.key);
      if (s.transient) { values[s.key] = s.value; continue; }   // mirrors data held elsewhere (registry, objects)
      const v = values[s.key];
      const options = s.options?.map(o => typeof o === 'object' ? o.value : o);
      // A number a hair outside its range (a joint parked on its limit, after rad <-> deg) is that limit, not "home".
      const slack = s.type === 'slider' && !s.softRange ? 1e-9 * Math.max(1, Math.abs(s.max - s.min)) : 0;
      if (slack && Number.isFinite(v) && v >= s.min - slack && v <= s.max + slack) { values[s.key] = Math.min(s.max, Math.max(s.min, v)); continue; }
      const valid = s.type === 'slider' ? Number.isFinite(v) && (s.softRange || (v >= s.min && v <= s.max))
        : options ? options.includes(v) : typeof v === typeof s.value;
      if (!valid) values[s.key] = s.value;
    }
    for (const key of Object.keys(values)) if (!keys.has(key)) delete values[key];
    return values;
  }

  begin(label = 'Edit') { if (!this.pending) this.pending = { label, data: copy(this.data) }; }
  commit() {
    const previous = this.pending; this.pending = null;
    if (!previous || JSON.stringify(previous.data) === JSON.stringify(this.data)) return false;
    this.past.push(previous); if (this.past.length > this.limit) this.past.shift();
    this.future = []; this.revision++; return true;
  }
  cancel() { if (!this.pending) return false; this.data = this.pending.data; this.pending = null; this.revision++; return true; }
  undo() {
    if (this.pending) this.commit();
    const entry = this.past.pop(); if (!entry) return false;
    this.future.push({ label: entry.label, data: copy(this.data) });
    this.data = entry.data; this.revision++; return true;
  }
  redo() {
    if (this.pending) this.commit();
    const entry = this.future.pop(); if (!entry) return false;
    this.past.push({ label: entry.label, data: copy(this.data) });
    this.data = entry.data; this.revision++; return true;
  }
  serialize() {
    const used = this.usedAssets();   // only the imported files some node still uses
    const assets = {};
    for (const id of used) {
      const a = this.assets.get(id);
      if (a) assets[id] = { name: a.name, positions: Array.from(a.positions, v => Math.round(v * 1e6) / 1e6), faces: a.faces };
    }
    const doc = { ...this.data };
    if (used.size) doc.assets = assets;
    if (doc.registry && Object.values(this.overlays).some(Boolean)) doc.viewportOverlays = { ...this.overlays };
    return used.size ? JSON.stringify(doc) : JSON.stringify(doc, null, 2);
  }
  load(text) {
    const data = parseProject(text, this.robotIds); // validation must finish before mutating the existing document
    const assets = data.assets || new Map(); delete data.assets;
    this.overlays = data.viewportOverlays || { ...OVERLAY_DEFAULTS }; delete data.viewportOverlays;
    this.data = data; this.assets = assets; this.past = []; this.future = []; this.pending = null; this.revision++;
  }
}
