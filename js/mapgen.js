/**
 * mapgen.js – Perlin-noise open-world terrain generator.
 *
 * Generates one ChunkData per (cx, cy) chunk coordinate using 2-D Perlin noise
 * sampled in world-tile space, so terrain transitions are smooth across chunk
 * boundaries.  Tile distribution matches TERRAIN_MIX percentages exactly via
 * quantile assignment (sort tiles by noise value, slice proportionally).
 *
 * No brick / ROCK_WALL tiles are produced — rocks and trees are scatter objects.
 *
 * Depends on: utils.js (hashCoords, mulberry32, makePerlin)
 *             terrain.js (TERRAIN, RockObject, TreeObject)
 */

const CHUNK_SIZE       = 1024;
const TILE_SIZE        = 32;
const TILES_PER_CHUNK  = CHUNK_SIZE / TILE_SIZE;    // 32
const WORLD_SEED       = 0xDEADBEEF;

/**
 * Terrain mix — edit these fractions to change how much of each type appears.
 * grassFrac + dirtFrac + waterFrac + sandFrac must sum to ≤ 1.
 * rockFrac and treeFrac are fractions of WALKABLE tiles that receive a
 * scatter object on top (independent of the tile fractions above).
 */
const TERRAIN_MIX = Object.freeze({
    grassFrac: 1.00,
    dirtFrac:  0.00,
    waterFrac: 0.00,
    sandFrac:  0.00,
    rockFrac:  0.00,   // fraction of walkable tiles → RockObject
    treeFrac:  0.00,   // fraction of walkable tiles → TreeObject
});

/** Noise frequency: smaller = larger, smoother terrain features. */
const NOISE_SCALE = 1 / 14;   // ~14 tiles per noise period
/** Separate noise scale for mountain/rocky-terrain clustering. Larger features. */
const MOUNTAIN_SCALE = 1 / 28;  // ~28-tile blobs → mountain-range clusters

// ── ChunkData ─────────────────────────────────────────────────────────────────

class ChunkData {
    constructor(cx, cy) {
        this.cx             = cx;
        this.cy             = cy;
        /** Flat tile grid; index = ty * TILES_PER_CHUNK + tx. Value = TERRAIN.* */
        this.tiles          = new Uint8Array(TILES_PER_CHUNK * TILES_PER_CHUNK).fill(TERRAIN.GRASS);
        this.bricks         = [];   // always empty — no ROCK_WALL tiles generated
        this.scatterObjects = [];   // RockObject / TreeObject
    }

    getTile(tx, ty) {
        if (tx < 0 || ty < 0 || tx >= TILES_PER_CHUNK || ty >= TILES_PER_CHUNK) return TERRAIN.ROCK_WALL;
        return this.tiles[ty * TILES_PER_CHUNK + tx];
    }

    setTile(tx, ty, type) {
        if (tx < 0 || ty < 0 || tx >= TILES_PER_CHUNK || ty >= TILES_PER_CHUNK) return;
        this.tiles[ty * TILES_PER_CHUNK + tx] = type;
    }
}

// ── ChunkGenerator ────────────────────────────────────────────────────────────

class ChunkGenerator {
    constructor(worldSeed = WORLD_SEED) {
        this._worldSeed = worldSeed >>> 0;
        // Noise functions are created ONCE from the world seed and reused for
        // every chunk.  All chunks therefore share the same permutation tables
        // and — because sampling uses world-tile coordinates — terrain
        // transitions are seamless across every chunk boundary.
        this._n0 = makePerlin(this._worldSeed);
        this._n1 = makePerlin(this._worldSeed ^ 0xABCDEF01);
        this._nm = makePerlin(this._worldSeed ^ 0x7E3F9A12);  // mountain layer
    }

    /**
     * Generate and return a fully populated ChunkData for (cx, cy).
     *
     * Algorithm:
     *  1. Sample 2-D Perlin noise (FBM, 3 octaves) for every tile in
     *     world-tile space so transitions are seamless across chunk edges.
     *  2. Sort tiles by noise value.  Slice the sorted list by the TERRAIN_MIX
     *     fractions — this guarantees exact percentages regardless of the noise
     *     distribution shape.
     *  3. Scatter RockObjects and TreeObjects on randomly-selected walkable tiles
     *     at the fractions given in TERRAIN_MIX.
     */
    generate(cx, cy) {
        const data   = new ChunkData(cx, cy);
        const seed   = hashCoords(cx, cy, this._worldSeed);
        const rng    = mulberry32(seed);
        const worldX = cx * CHUNK_SIZE;
        const worldY = cy * CHUNK_SIZE;

        // ── 1. Perlin FBM noise sample per tile ───────────────────────────────
        const { _n0: n0, _n1: n1, _nm: nm } = this;
        const N   = TILES_PER_CHUNK * TILES_PER_CHUNK;
        const nv  = new Float32Array(N);
        const mv  = new Float32Array(N);  // mountain noise

        for (let ty = 0; ty < TILES_PER_CHUNK; ty++) {
            for (let tx = 0; tx < TILES_PER_CHUNK; tx++) {
                // World-tile coords ensure seamless borders between chunks
                const wtx = cx * TILES_PER_CHUNK + tx;
                const wty = cy * TILES_PER_CHUNK + ty;
                const x   = wtx * NOISE_SCALE;
                const y   = wty * NOISE_SCALE;
                // FBM: base + half-amplitude octave at 2× frequency
                const v   = n0(x, y) * 0.67 + n1(x * 2, y * 2) * 0.33;
                nv[ty * TILES_PER_CHUNK + tx] = v;
                // Mountain noise: larger features, two octaves
                const mx  = wtx * MOUNTAIN_SCALE;
                const my  = wty * MOUNTAIN_SCALE;
                mv[ty * TILES_PER_CHUNK + tx] = nm(mx, my) * 0.6 + nm(mx * 2, my * 2) * 0.4;
            }
        }

        // ── 2. Quantile-based tile assignment ─────────────────────────────────
        // Sort flat indices by noise value so we can slice exact percentages.
        const sorted = Array.from({ length: N }, (_, i) => i)
            .sort((a, b) => nv[a] - nv[b]);

        const { waterFrac, sandFrac, dirtFrac } = TERRAIN_MIX;
        const wEnd = Math.floor(N * waterFrac);
        const sEnd = Math.floor(N * (waterFrac + sandFrac));
        const dEnd = Math.floor(N * (waterFrac + sandFrac + dirtFrac));
        // Everything above dEnd → GRASS (already the default fill)

        for (let i = 0; i < N; i++) {
            const idx = sorted[i];
            if      (i < wEnd) data.tiles[idx] = TERRAIN.WATER;
            else if (i < sEnd) data.tiles[idx] = TERRAIN.SAND;
            else if (i < dEnd) data.tiles[idx] = TERRAIN.DIRT;
            // else GRASS — already set (ChunkData fills with TERRAIN.GRASS)
        }

        // ── 3. Scatter objects on walkable tiles ──────────────────────────────
        this._scatter(data, rng, worldX, worldY, mv);

        return data;
    }

    // ── Scatter ───────────────────────────────────────────────────────────────

    /**
     * Place RockObjects and TreeObjects on walkable (non-water) tiles.
     * Counts are fractions of the walkable tile pool from TERRAIN_MIX,
     * so density automatically scales with the actual walkable area.
     */
    _scatter(data, rng, originX, originY, mv) {
        // Collect walkable tile indices (everything except water)
        const walkable = [];
        for (let ty = 0; ty < TILES_PER_CHUNK; ty++) {
            for (let tx = 0; tx < TILES_PER_CHUNK; tx++) {
                if (data.getTile(tx, ty) !== TERRAIN.WATER) {
                    walkable.push(ty * TILES_PER_CHUNK + tx);
                }
            }
        }
        if (walkable.length === 0) return;

        // Fisher-Yates shuffle
        for (let i = walkable.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            const t = walkable[i]; walkable[i] = walkable[j]; walkable[j] = t;
        }

        const treeCount    = Math.floor(walkable.length * TERRAIN_MIX.treeFrac);
        const rockCount    = Math.floor(walkable.length * TERRAIN_MIX.rockFrac);
        const campfireCount = (data.cx === 0 && data.cy === 0) ? 1 : 0;  // one camp, at origin chunk only
        let   fi = 0;

        // ── Trees (min spacing of ~2 tiles enforced) ──────────────────────────
        const treePlaced = [];
        const minSq = (TILE_SIZE * 2.5) * (TILE_SIZE * 2.5);
        let   tc = 0;
        while (tc < treeCount && fi < walkable.length) {
            const idx = walkable[fi++];
            const tx  = idx % TILES_PER_CHUNK;
            const ty  = (idx / TILES_PER_CHUNK) | 0;
            const wx  = originX + tx * TILE_SIZE + TILE_SIZE / 2;
            const wy  = originY + ty * TILE_SIZE + TILE_SIZE / 2;
            let ok = true;
            for (const p of treePlaced) {
                if ((wx - p.x) * (wx - p.x) + (wy - p.y) * (wy - p.y) < minSq) { ok = false; break; }
            }
            if (ok) {
                treePlaced.push({ x: wx, y: wy });
                data.scatterObjects.push(new TreeObject(wx, wy, rng));
                tc++;
            }
        }

        // ── Rocks: cluster by mountain noise (high noise = rocky terrain) ──────
        // Sort a copy of walkable tiles by mountain noise descending so rocks
        // congregate in the same high-noise zones across chunks, forming
        // continuous mountain-like rocky areas.
        const rockByMountain = walkable.slice().sort((a, b) => mv[b] - mv[a]);
        const rockCount2 = Math.min(rockCount, rockByMountain.length);
        for (let rc = 0; rc < rockCount2; rc++) {
            const idx = rockByMountain[rc];
            const tx  = idx % TILES_PER_CHUNK;
            const ty  = (idx / TILES_PER_CHUNK) | 0;
            const wx  = originX + tx * TILE_SIZE + 8 + Math.floor(rng() * 16);
            const wy  = originY + ty * TILE_SIZE + 8 + Math.floor(rng() * 16);
            data.scatterObjects.push(new RockObject(wx, wy, rng));
        }
        // ── Campfire (1 per chunk, random walkable tile) ─────────────────────
        if (campfireCount > 0 && fi < walkable.length) {
            const idx = walkable[fi++];
            const tx  = idx % TILES_PER_CHUNK;
            const ty  = (idx / TILES_PER_CHUNK) | 0;
            const wx  = originX + tx * TILE_SIZE + TILE_SIZE / 2;
            const wy  = originY + ty * TILE_SIZE + TILE_SIZE / 2;
            data.scatterObjects.push(new CampfireObject(wx, wy, rng));
        }
    }

    /** Chunk centre is always walkable grass — safe spawn point. */
    getSpawnPoint(cx, cy) {
        return {
            x: cx * CHUNK_SIZE + CHUNK_SIZE / 2,
            y: cy * CHUNK_SIZE + CHUNK_SIZE / 2
        };
    }

    /**
     * Return the world {x,y} where the campfire in chunk (cx,cy) is placed.
     * Replays the identical RNG + tile-assignment sequence used by generate()
     * so the result always matches the actual scatter position.
     */
    getCampfirePosition(cx, cy) {
        const seed   = hashCoords(cx, cy, this._worldSeed);
        const rng    = mulberry32(seed);
        const worldX = cx * CHUNK_SIZE;
        const worldY = cy * CHUNK_SIZE;

        // Reproduce tile assignment (deterministic, no rng)
        const { _n0: n0, _n1: n1 } = this;
        const N  = TILES_PER_CHUNK * TILES_PER_CHUNK;
        const nv = new Float32Array(N);
        for (let ty = 0; ty < TILES_PER_CHUNK; ty++) {
            for (let tx = 0; tx < TILES_PER_CHUNK; tx++) {
                const wtx = cx * TILES_PER_CHUNK + tx;
                const wty = cy * TILES_PER_CHUNK + ty;
                const x   = wtx * NOISE_SCALE;
                const y   = wty * NOISE_SCALE;
                nv[ty * TILES_PER_CHUNK + tx] = n0(x, y) * 0.67 + n1(x * 2, y * 2) * 0.33;
            }
        }
        const sorted   = Array.from({ length: N }, (_, i) => i).sort((a, b) => nv[a] - nv[b]);
        const wEnd     = Math.floor(N * TERRAIN_MIX.waterFrac);
        const waterSet = new Set();
        for (let i = 0; i < wEnd; i++) waterSet.add(sorted[i]);

        // Walkable tiles in same iteration order as _scatter()
        const walkable = [];
        for (let ty = 0; ty < TILES_PER_CHUNK; ty++) {
            for (let tx = 0; tx < TILES_PER_CHUNK; tx++) {
                if (!waterSet.has(ty * TILES_PER_CHUNK + tx))
                    walkable.push(ty * TILES_PER_CHUNK + tx);
            }
        }

        // Fisher-Yates with the same rng (no prior rng calls made in generate())
        for (let i = walkable.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            const t = walkable[i]; walkable[i] = walkable[j]; walkable[j] = t;
        }

        // treeFrac=0, rockFrac=0 → fi stays 0 → campfire is placed at walkable[0]
        const idx = walkable[0];
        const ftx = idx % TILES_PER_CHUNK;
        const fty = (idx / TILES_PER_CHUNK) | 0;
        return {
            x: worldX + ftx * TILE_SIZE + TILE_SIZE / 2,
            y: worldY + fty * TILE_SIZE + TILE_SIZE / 2,
        };
    }
}
