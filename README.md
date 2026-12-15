
# Recycler

A lightweight, class-agnostic object pooling and recycling helper that separates pooling mechanics from your domain classes and loop logic.

- **Low boilerplate by default:** Pass a class, a plain sample object, or use `sharedRecycler` with automatic field clearing and re-initialization.
- **Custom hooks when needed:** Add `cleanup`, `reset`, or `maxPoolSize` only when an object owns special state or resources.
- **Loop-agnostic:** Works with any update loop, batch sweep, or storage routine without coupling to external state.

---

## The Easy Way (Zero-Config Defaults)

You don't need to write `create`, `reset`, or `cleanup` unless you want custom behavior. You can pass a class directly, pass a sample shape object, or import `sharedRecycler` for ad-hoc pooled objects.

### Sample Text & Usage

Suppose you are recycling small text/log entries across a processing pass:

```js
import { Recycler, sharedRecycler } from "./recycler.js";

// Option A: Pass a class directly
class LogEntry {
  constructor(tag = "", message = "", count = 0) {
    this.tag = tag;
    this.message = message;
    this.count = count;
  }
}

const logPool = new Recycler(LogEntry);

const sampleLines = [
  "boot: init subsystem alpha",
  "parse: read 128 records",
  "flush: write snapshot block"
];

const activeLogs = [];

for (const line of sampleLines) {
  const [tag, message] = line.split(": ");
  const entry = logPool.acquire({ tag, message, count: 1 });
  activeLogs.push(entry);
}

// Recycle all entries when done with the pass (auto-resets strings to "" and numbers to 0)
logPool.recycleBatch(activeLogs);
activeLogs.length = 0;

// Option B: Pass a plain sample object as a template
const scratchPool = new Recycler({ section: "", items: [], ready: false });
const draft = scratchPool.acquire({ section: "notes", ready: true });
draft.items.push("sample item A", "sample item B");
scratchPool.recycle(draft);

// Option C: Quick one-off object using sharedRecycler
const tempNode = sharedRecycler.acquire({ label: "sample text block", index: 0 });
sharedRecycler.recycle(tempNode);

```

What happens automatically with defaults:

* `acquire(...args)` / `get(...args)` pulls a pooled item if available and applies `reset(item, ...args)` (calling `item.reset(...args)` if defined, or assigning matching keys from a plain object argument), otherwise creates a fresh instance.
* `recycle(item)` calls `item.clear()` if defined, or resets enumerable fields (`0`, `false`, `""`, `null`, and empties arrays/`Map`s/`Set`s) before returning the item to the pool.

---

## The More Complex Way (Custom Cleanup, Reset & Pool Caps)

When an object manages external handles, timers, DOM elements, typed buffers, or specific default values that shouldn't just be blanked out to `0` or `""`, pass a configuration object with explicit `create`, `reset`, `cleanup`, and `maxPoolSize` hooks.

### Sample Text & Custom Cleanup

```js
import { Recycler } from "./recycler.js";

class TextSegment {
  constructor(id, text, meta = {}) {
    this.id = id;
    this.text = text;
    this.meta = meta;
    this.tokens = [];
    this.disposed = false;
  }

  tokenize() {
    this.tokens = this.text.trim().split(/\s+/).filter(Boolean);
    return this.tokens;
  }
}

const segmentRecycler = new Recycler({
  // 1. Explicit constructor/factory
  create: (id = "", text = "", meta = {}) => new TextSegment(id, text, meta),

  // 2. Custom cleanup before returning to the pool
  cleanup: (seg) => {
    seg.tokens.length = 0;
    seg.text = "";
    seg.id = "";
    // Clear nested metadata keys while keeping the object reference intact if desired
    for (const key of Object.keys(seg.meta)) {
      delete seg.meta[key];
    }
    seg.disposed = true;
  },

  // 3. Custom re-initialization when pulled back out of the pool
  reset: (seg, id, text, meta = {}) => {
    seg.id = id;
    seg.text = text;
    seg.tokens.length = 0;
    seg.disposed = false;
    if (meta && typeof meta === "object") {
      Object.assign(seg.meta, meta);
    }
    seg.tokenize();
    return seg;
  },

  // 4. Cap retained pool size so memory cannot grow unbounded after spikes
  maxPoolSize: 256
});

// Example loop with sample text blocks
const sampleCorpus = [
  { id: "doc-1", text: "First sample paragraph with several words.", meta: { source: "stdin" } },
  { id: "doc-2", text: "Second sample line for recycling test.", meta: { source: "buffer" } }
];

const workingSet = [];

for (const sample of sampleCorpus) {
  const seg = segmentRecycler.acquire(sample.id, sample.text, sample.meta);
  workingSet.push(seg);
}

// Per-call cleanup override if a specific item needs extra teardown
const special = workingSet.pop();
segmentRecycler.recycle(special, (item) => {
  item.tokens.length = 0;
  item.text = "";
  item.id = "";
  item.meta = {};
  item.disposed = true;
});

// Standard batch cleanup for the remaining items
segmentRecycler.recycleBatch(workingSet);
workingSet.length = 0;

```

---

## API Reference

* `new Recycler(templateOrSpec?)`: Creates a recycler from a class, factory function, plain sample object, or `{ create, reset, cleanup, maxPoolSize }` spec.
* `acquire(...args)` / `get(...args)`: Reuses a pooled item with `reset(item, ...args)` or creates a new one with `create(...args)`.
* `recycle(item, customCleanup?)`: Runs `customCleanup` (or `cleanup` / default cleanup) and pushes `item` onto the pool if below `maxPoolSize`. Returns `true` if pooled, `false` otherwise.
* `recycleBatch(items, shouldRecycle?, customCleanup?)`: Recycles matching items across an array.
* `clear()`: Empties the internal pool.
* `size`: Getter returning the current number of items waiting in the pool.

```

