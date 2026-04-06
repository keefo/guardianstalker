/**
 * Vector and Math Utilities
 * 2D vector operations and mathematical helpers
 */

// ── Seedable RNG helpers (used by mapgen) ─────────────────────────────────────

/**
 * Mix two signed integers into a 32-bit unsigned hash.
 * Deterministic: same (cx, cy, seed) always returns the same value.
 */
function hashCoords(cx, cy, seed) {
    let h = (seed ^ Math.imul(cx, 0x9e3779b1) ^ Math.imul(cy, 0x85ebca6b)) >>> 0;
    h ^= h >>> 16;
    h  = Math.imul(h, 0x45d9f3b) >>> 0;
    h ^= h >>> 16;
    return h >>> 0;
}

/**
 * Return a closure that generates uniform [0, 1) pseudo-random numbers.
 * Based on the mulberry32 algorithm — fast and good enough for world gen.
 * @param {number} seed  – 32-bit unsigned integer
 */
function mulberry32(seed) {
    let s = seed >>> 0;
    return function () {
        s += 0x6D2B79F5;
        let t = Math.imul(s ^ s >>> 15, 1 | s);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 0xFFFFFFFF;
    };
}

/**
 * Seeded 2-D Perlin noise.
 * Returns a closure  noise(x, y) → [0, 1]  using a shuffled permutation table
 * derived from `seed`.  Sample with world-space tile coordinates divided by a
 * scale factor to control feature size (e.g. noise(tx/12, ty/12)).
 *
 * @param {number} seed  – 32-bit unsigned integer
 */
function makePerlin(seed) {
    const rng = mulberry32(seed);
    const p   = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const t = p[i]; p[i] = p[j]; p[j] = t;
    }
    const perm = new Uint8Array(512);
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];

    function fade(t) { return t * t * t * (t * (t * 6 - 15) + 10); }
    function lerp(a, b, t) { return a + (b - a) * t; }
    function grad(h, x, y) {
        switch (h & 3) {
            case 0: return  x + y;
            case 1: return -x + y;
            case 2: return  x - y;
            default: return -x - y;
        }
    }

    return function noise(x, y) {
        const xi = Math.floor(x) & 255;
        const yi = Math.floor(y) & 255;
        const xf = x - Math.floor(x);
        const yf = y - Math.floor(y);
        const u  = fade(xf);
        const v  = fade(yf);
        const aa = perm[perm[xi    ] + yi    ];
        const ab = perm[perm[xi    ] + yi + 1];
        const ba = perm[perm[xi + 1] + yi    ];
        const bb = perm[perm[xi + 1] + yi + 1];
        const n = lerp(
            lerp(grad(aa, xf,     yf    ), grad(ba, xf - 1, yf    ), u),
            lerp(grad(ab, xf,     yf - 1), grad(bb, xf - 1, yf - 1), u),
            v
        );
        return n * 0.5 + 0.5;   // remap [-1,1] → [0,1]
    };
}

/**
 * Poisson-disk sampling — returns an array of {x, y} points in [0,width)×[0,height)
 * such that no two points are closer than `minDist`.
 *
 * @param {Function} rng        – seeded rng from mulberry32()
 * @param {number}   width
 * @param {number}   height
 * @param {number}   minDist    – minimum separation between points
 * @param {number}   maxTries   – attempts per active point (default 30)
 */
function poissonDisk(rng, width, height, minDist, maxTries = 30) {
    const cellSize = minDist / Math.SQRT2;
    const gridW    = Math.ceil(width  / cellSize);
    const gridH    = Math.ceil(height / cellSize);
    const grid     = new Int32Array(gridW * gridH).fill(-1);
    const samples  = [];
    const active   = [];

    const addSample = (x, y) => {
        const gx = Math.floor(x / cellSize);
        const gy = Math.floor(y / cellSize);
        grid[gy * gridW + gx] = samples.length;
        active.push(samples.length);
        samples.push({ x, y });
    };

    addSample(width * rng(), height * rng());

    while (active.length > 0) {
        const idx  = Math.floor(rng() * active.length);
        const base = samples[active[idx]];
        let   found = false;

        for (let attempt = 0; attempt < maxTries; attempt++) {
            const angle  = rng() * Math.PI * 2;
            const radius = minDist * (1 + rng());
            const nx     = base.x + Math.cos(angle) * radius;
            const ny     = base.y + Math.sin(angle) * radius;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;

            const ngx = Math.floor(nx / cellSize);
            const ngy = Math.floor(ny / cellSize);
            let ok = true;
            outer: for (let dy = -2; dy <= 2; dy++) {
                for (let dx = -2; dx <= 2; dx++) {
                    const gcx = ngx + dx;
                    const gcy = ngy + dy;
                    if (gcx < 0 || gcy < 0 || gcx >= gridW || gcy >= gridH) continue;
                    const si = grid[gcy * gridW + gcx];
                    if (si !== -1) {
                        const s = samples[si];
                        if ((nx - s.x) * (nx - s.x) + (ny - s.y) * (ny - s.y) < minDist * minDist) {
                            ok = false;
                            break outer;
                        }
                    }
                }
            }
            if (ok) {
                addSample(nx, ny);
                found = true;
                break;
            }
        }
        if (!found) active.splice(idx, 1);
    }
    return samples;
}

const Vector2D = {
  /**
   * Add two vectors
   */
  add(a, b) {
    return { x: a.x + b.x, y: a.y + b.y };
  },
  
  /**
   * Subtract vector b from a
   */
  subtract(a, b) {
    return { x: a.x - b.x, y: a.y - b.y };
  },
  
  /**
   * Multiply vector by scalar
   */
  multiply(v, scalar) {
    return { x: v.x * scalar, y: v.y * scalar };
  },
  
  /**
   * Calculate vector length (magnitude)
   */
  length(v) {
    return Math.sqrt(v.x * v.x + v.y * v.y);
  },
  
  /**
   * Calculate squared length (faster, no sqrt)
   */
  lengthSquared(v) {
    return v.x * v.x + v.y * v.y;
  },
  
  /**
   * Normalize vector to unit length
   */
  normalize(v) {
    const len = this.length(v);
    return len > 0 ? { x: v.x / len, y: v.y / len } : { x: 0, y: 0 };
  },
  
  /**
   * Calculate distance between two points
   */
  distance(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    return Math.sqrt(dx * dx + dy * dy);
  },
  
  /**
   * Calculate squared distance (faster, no sqrt)
   */
  distanceSquared(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    return dx * dx + dy * dy;
  },
  
  /**
   * Get angle of vector in radians
   */
  angle(v) {
    return Math.atan2(v.y, v.x);
  },
  
  /**
   * Rotate vector by angle (radians)
   */
  rotate(v, angle) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return {
      x: v.x * cos - v.y * sin,
      y: v.x * sin + v.y * cos
    };
  },
  
  /**
   * Linear interpolation between two vectors
   */
  lerp(a, b, t) {
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t
    };
  },
  
  /**
   * Dot product of two vectors
   */
  dot(a, b) {
    return a.x * b.x + a.y * b.y;
  },
  
  /**
   * Create vector from angle and length
   */
  fromAngle(angle, length = 1) {
    return {
      x: Math.cos(angle) * length,
      y: Math.sin(angle) * length
    };
  }
};

const MathUtils = {
  /**
   * Clamp value between min and max
   */
  clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  },
  
  /**
   * Linear interpolation
   */
  lerp(a, b, t) {
    return a + (b - a) * t;
  },
  
  /**
   * Smooth interpolation (ease in/out)
   */
  smoothStep(t) {
    return t * t * (3 - 2 * t);
  },
  
  /**
   * Smoother interpolation
   */
  smootherStep(t) {
    return t * t * t * (t * (t * 6 - 15) + 10);
  },
  
  /**
   * Convert degrees to radians
   */
  degToRad(degrees) {
    return degrees * Math.PI / 180;
  },
  
  /**
   * Convert radians to degrees
   */
  radToDeg(radians) {
    return radians * 180 / Math.PI;
  },
  
  /**
   * Map value from one range to another
   */
  map(value, inMin, inMax, outMin, outMax) {
    return outMin + (outMax - outMin) * ((value - inMin) / (inMax - inMin));
  },
  
  /**
   * Normalize angle to [-PI, PI]
   */
  normalizeAngle(angle) {
    while (angle > Math.PI) angle -= Math.PI * 2;
    while (angle < -Math.PI) angle += Math.PI * 2;
    return angle;
  }
};
