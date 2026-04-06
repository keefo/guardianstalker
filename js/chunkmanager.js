/**
 * chunkmanager.js – Loads and unloads chunks around the player.
 *
 * Keeps a bounded LRU cache so chunk data (including partial scatter-object
 * destruction) survives brief exits before eviction.
 *
 * Depends on: mapgen.js (ChunkGenerator, CHUNK_SIZE).
 */

const LOAD_RADIUS   = 2;     // chunks loaded around the player tile
const UNLOAD_RADIUS = 3;     // chunks unloaded when more than this far from player
const MAX_CACHE     = 200;   // maximum cached chunks before LRU eviction

class ChunkManager {
    /**
     * @param {World}        world    – World instance (loadChunk / unloadChunk)
     * @param {PhysicsWorld} physics  – used only to pass through to World methods
     * @param {number}       [seed]   – world seed forwarded to ChunkGenerator
     */
    constructor(world, physics, seed = WORLD_SEED) {
        this._world   = world;
        this._physics = physics;
        this._gen     = new ChunkGenerator(seed);

        /** key → ChunkData   (the LRU value store) */
        this._cache   = new Map();
        /** Set of keys currently registered with the World / physics engine */
        this._loaded  = new Set();
        /** Insertion-order list of cache keys for LRU eviction */
        this._order   = [];

        /** Keys of every chunk the player has ever seen — used for fog-of-war. */
        this.exploredKeys = new Set();
    }

    // ── Public API ────────────────────────────────────────────────────────────

    /**
     * Call once per frame with the player's world-space position.
     * Loads nearby chunks and unloads distant ones automatically.
     */
    update(playerPos) {
        const pcx = Math.floor(playerPos.x / CHUNK_SIZE);
        const pcy = Math.floor(playerPos.y / CHUNK_SIZE);

        // Load within LOAD_RADIUS
        for (let dy = -LOAD_RADIUS; dy <= LOAD_RADIUS; dy++) {
            for (let dx = -LOAD_RADIUS; dx <= LOAD_RADIUS; dx++) {
                const key = this._key(pcx + dx, pcy + dy);
                if (!this._loaded.has(key)) {
                    this._loadChunk(pcx + dx, pcy + dy);
                }
                this.exploredKeys.add(key);
            }
        }

        // Unload beyond UNLOAD_RADIUS
        for (const key of [...this._loaded]) {
            const [cx, cy] = key.split(',').map(Number);
            if (Math.abs(cx - pcx) > UNLOAD_RADIUS || Math.abs(cy - pcy) > UNLOAD_RADIUS) {
                this._unloadChunk(key);
            }
        }
    }

    /** Return cached ChunkData for (cx, cy), or null if not cached. */
    getChunk(cx, cy) {
        return this._cache.get(this._key(cx, cy)) || null;
    }

    // ── Private helpers ───────────────────────────────────────────────────────

    _key(cx, cy) { return `${cx},${cy}`; }

    _loadChunk(cx, cy) {
        const key  = this._key(cx, cy);
        let   data = this._cache.get(key);
        if (!data) {
            data = this._gen.generate(cx, cy);
            this._cacheInsert(key, data);
        }
        this._world.loadChunk(data);
        this._loaded.add(key);
    }

    _unloadChunk(key) {
        const data = this._cache.get(key);
        if (data) this._world.unloadChunk(data);
        this._loaded.delete(key);
    }

    _cacheInsert(key, data) {
        if (this._cache.size >= MAX_CACHE) {
            // Evict the oldest entry that is not currently loaded
            for (let i = 0; i < this._order.length; i++) {
                const k = this._order[i];
                if (!this._loaded.has(k)) {
                    this._cache.delete(k);
                    this._order.splice(i, 1);
                    break;
                }
            }
        }
        this._cache.set(key, data);
        this._order.push(key);
    }
}
