/**
 * Default field-scrubbing & re-hydration helper so custom classes work out of the box
 * without writing `cleanup` or `reset` functions unless you want custom logic.
 */
function defaultCleanup(item) {
  if (item == null || typeof item !== "object") return;

  if (typeof item.clear === "function") {
    item.clear();
    return;
  }

  for (const key of Object.keys(item)) {
    const val = item[key];
    if (Array.isArray(val)) {
      val.length = 0;
    } else if (val instanceof Map || val instanceof Set) {
      val.clear();
    } else if (typeof val === "number") {
      item[key] = 0;
    } else if (typeof val === "boolean") {
      item[key] = false;
    } else if (typeof val === "string") {
      item[key] = "";
    } else if (typeof val === "object") {
      item[key] = null;
    }
  }
}

function defaultReset(item, ...args) {
  if (item == null || typeof item !== "object") return item;

  if (typeof item.reset === "function") {
    item.reset(...args);
    return item;
  }

  // If caller passes a plain patch/props object on acquire({ x: 10, y: 20 }), apply matching keys
  if (args.length === 1 && args[0] && typeof args[0] === "object" && !Array.isArray(args[0])) {
    Object.assign(item, args[0]);
  }
  return item;
}

function normalizeSpec(templateOrSpec) {
  // Allow passing a Class or factory function directly: `new Recycler(MyClass)` or `new Recycler(() => ({}))`
  if (typeof templateOrSpec === "function") {
    const fn = templateOrSpec;
    const isConstructor = Boolean(fn.prototype) && fn.prototype.constructor === fn;
    return {
      create: isConstructor ? (...args) => new fn(...args) : (...args) => fn(...args),
      reset: defaultReset,
      cleanup: defaultCleanup,
      maxPoolSize: Infinity
    };
  }

  // Allow passing a plain template object as a schema: `new Recycler({ x: 0, y: 0, tags: [] })`
  if (templateOrSpec && typeof templateOrSpec === "object" && typeof templateOrSpec.create !== "function") {
    const schema = templateOrSpec;
    return {
      create: () => structuredCloneSafe(schema),
      reset: defaultReset,
      cleanup: defaultCleanup,
      maxPoolSize: Infinity
    };
  }

  const spec = templateOrSpec || {};
  if (typeof spec.create !== "function") {
    throw new TypeError("Recycler expects a Class, factory function, template object, or `{ create }` spec.");
  }

  const isConstructor =
    Boolean(spec.create.prototype) && spec.create.prototype.constructor === spec.create;

  return {
    create: isConstructor ? (...args) => new spec.create(...args) : (...args) => spec.create(...args),
    reset: typeof spec.reset === "function" ? spec.reset : defaultReset,
    cleanup: typeof spec.cleanup === "function" ? spec.cleanup : defaultCleanup,
    maxPoolSize: Number.isFinite(spec.maxPoolSize) ? spec.maxPoolSize : Infinity
  };
}

function structuredCloneSafe(obj) {
  if (typeof structuredClone === "function") {
    try {
      return structuredClone(obj);
    } catch {
      // Fallback for non-cloneable properties
    }
  }
  const copy = Array.isArray(obj) ? [] : {};
  for (const [k, v] of Object.entries(obj)) {
    copy[k] = v && typeof v === "object" ? structuredCloneSafe(v) : v;
  }
  return copy;
}

class Recycler {
  constructor(templateOrSpec = () => ({})) {
    const cfg = normalizeSpec(templateOrSpec);
    this._create = cfg.create;
    this._reset = cfg.reset;
    this._cleanup = cfg.cleanup;
    this._maxPoolSize = cfg.maxPoolSize;
    this._pool = [];
  }

  get size() {
    return this._pool.length;
  }

  acquire(...args) {
    if (this._pool.length > 0) {
      const item = this._pool.pop();
      const updated = this._reset(item, ...args);
      return updated !== undefined ? updated : item;
    }
    return this._create(...args);
  }

  get(...args) {
    return this.acquire(...args);
  }

  recycle(item, customCleanup) {
    if (item == null) return false;

    if (typeof customCleanup === "function") {
      customCleanup(item);
    } else if (this._cleanup) {
      this._cleanup(item);
    }

    if (this._pool.length >= this._maxPoolSize) {
      return false;
    }

    this._pool.push(item);
    return true;
  }

  recycleBatch(items, shouldRecycle = () => true, customCleanup) {
    for (let i = 0; i < items.length; i++) {
      const candidate = items[i];
      if (shouldRecycle(candidate)) {
        this.recycle(candidate, customCleanup);
      }
    }
  }

  clear() {
    this._pool.length = 0;
  }
}

/**
 * Shared default recycler for quick one-off or ad-hoc objects without
 * declaring a dedicated pool variable upfront.
 */
const sharedRecycler = new Recycler();

export { Recycler, sharedRecycler };