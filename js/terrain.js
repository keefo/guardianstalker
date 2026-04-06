/**
 * terrain.js – Terrain types, biome data, and scatter objects (rocks & trees).
 *
 * Depends on: physics.js (Layer), sound.js (Sound) — referenced at runtime only.
 * Particle and Brick are referenced at runtime (defined in world.js).
 */

// ── Terrain tile enum ─────────────────────────────────────────────────────────

const TERRAIN = Object.freeze({
    GRASS:     0,
    DIRT:      1,
    SAND:      2,
    ROCK_WALL: 3,
    WATER:     4,
    TREE:      5   // unused as tile — reserved for future use
});

/** Canvas fill color per terrain type. */
const TERRAIN_COLOR = {
    [TERRAIN.GRASS]:     '#3a7d44',
    [TERRAIN.DIRT]:      '#7a5c3a',
    [TERRAIN.SAND]:      '#c8a56b',
    [TERRAIN.ROCK_WALL]: '#4a4a52',
    [TERRAIN.WATER]:     '#1a6891',
    [TERRAIN.TREE]:      '#1f5e28'
};

/** Lighter variation per terrain type (tile highlight / second pass). */
const TERRAIN_COLOR2 = {
    [TERRAIN.GRASS]:     '#4a9d55',
    [TERRAIN.DIRT]:      '#8a6c4a',
    [TERRAIN.SAND]:      '#d8b57b',
    [TERRAIN.ROCK_WALL]: '#5a5a62',
    [TERRAIN.WATER]:     '#2a78a1',
    [TERRAIN.TREE]:      '#2f6e38'
};

/** Minimap pixel colors per terrain type. */
const MINIMAP_COLOR = {
    [TERRAIN.GRASS]:     '#3a7d44',
    [TERRAIN.DIRT]:      '#7a5c3a',
    [TERRAIN.SAND]:      '#c8a56b',
    [TERRAIN.ROCK_WALL]: '#2a2a2e',
    [TERRAIN.WATER]:     '#1a4a6a',
    [TERRAIN.TREE]:      '#1f5e28'
};

// ── Biome definitions ─────────────────────────────────────────────────────────

const BIOMES = Object.freeze({
    GRASSLAND: { name: 'GRASSLAND', floor: TERRAIN.GRASS, waterP: 0.06, treeDens: 4, rockDens: 2 },
    DESERT:    { name: 'DESERT',    floor: TERRAIN.SAND,  waterP: 0.00, treeDens: 1, rockDens: 4 },
    SWAMP:     { name: 'SWAMP',     floor: TERRAIN.DIRT,  waterP: 0.10, treeDens: 7, rockDens: 1 },
    CAVE:      { name: 'CAVE',      floor: TERRAIN.DIRT,  waterP: 0.04, treeDens: 0, rockDens: 5 }
});

// ── Scatter objects ───────────────────────────────────────────────────────────

/**
 * Base class for scatter objects (rocks, trees).
 * Mirrors the Brick.applyLaserDamage() contract so the laser handler in
 * main.js works without modification — any Layer.WALL hit.entity gets called.
 */
class ScatterObject {
    constructor(x, y) {
        this.x = x;
        this.y = y;
        this.dead        = false;
        this.damage      = 0;
        this.durability  = 0.3;    // seconds of laser to destroy (override in subclass)
        this.cracked     = false;  // persistent visual state
        this.physicsBody = null;
        this._hitThisFrame = false;
    }

    applyLaserDamage(dt, world) {
        if (this.dead) return;
        this.damage += dt;
        this._hitThisFrame = true;

        if (!this.cracked && this.damage >= this.durability * 0.5) {
            this.cracked = true;
            this.onCrack();
        }
        if (this.damage >= this.durability) {
            this.dead = true;
            if (this.physicsBody) this.physicsBody.active = false;
            this.spawnParticles(world);
            this.onBreak();
        }
    }

    /** Override in subclass to play crack sound. */
    onCrack() {}
    /** Override in subclass to play break sound. */
    onBreak() {}
    /** Override in subclass to push particles into world. */
    spawnParticles(world) {}

    /** Register a physics body with the engine. */
    register(physics) {}

    /** Remove the physics body from the engine. */
    unregister(physics) {
        if (this.physicsBody) {
            physics.removeBody(this.physicsBody);
            this.physicsBody = null;
        }
    }

    render(ctx) {}
}

// ── RockObject ────────────────────────────────────────────────────────────────

class RockObject extends ScatterObject {
    /**
     * @param {number}   x, y   – world position
     * @param {Function} rng    – seeded random from mulberry32()
     */
    constructor(x, y, rng) {
        super(x, y);
        this.durability = 0.25;
        this.radius     = 12 + rng() * 6;

        // Irregular polygon (seeded so same coords always look the same)
        const sides   = 5 + Math.floor(rng() * 4);
        this._shape   = [];
        for (let i = 0; i < sides; i++) {
            const a = (i / sides) * Math.PI * 2 + (rng() * 0.5 - 0.25);
            const r = this.radius * (0.65 + rng() * 0.35);
            this._shape.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
        }

        // Single crack line for when damaged past 50 %
        this._crack = [
            { x: (rng() - 0.5) * this.radius * 0.8, y: -this.radius * 0.9 },
            { x: (rng() - 0.5) * this.radius * 0.4, y:  0 },
            { x: (rng() - 0.5) * this.radius * 0.8, y:  this.radius * 0.9 }
        ];
    }

    onCrack() { if (typeof Sound !== 'undefined') Sound.playRockCrack && Sound.playRockCrack(); }
    onBreak() { if (typeof Sound !== 'undefined') Sound.playRockBreak && Sound.playRockBreak(); }

    spawnParticles(world) {
        const colors = ['#888', '#666', '#999', '#aaa', '#555', '#777'];
        for (let i = 0; i < 10; i++) {
            world.particles.push(new Particle(this.x, this.y, colors[i % colors.length]));
        }
    }

    register(physics) {
        if (this.dead || this.physicsBody) return;
        const sx = this.x, sr = this.radius;
        const sy = this.y;
        this.physicsBody = physics.addCircle(
            this,
            () => ({ x: sx, y: sy }),
            () => sr,
            Layer.WALL
        );
    }

    render(ctx) {
        if (this.dead) return;
        const t  = this.durability > 0 ? Math.min(this.damage / this.durability, 1) : 0;
        const gv = Math.round(110 - t * 40);
        ctx.save();
        ctx.translate(this.x, this.y);

        // Body
        ctx.beginPath();
        const sh = this._shape;
        ctx.moveTo(sh[0].x, sh[0].y);
        for (let i = 1; i < sh.length; i++) ctx.lineTo(sh[i].x, sh[i].y);
        ctx.closePath();
        ctx.fillStyle = `rgb(${gv},${gv - 8},${gv - 12})`;
        ctx.fill();
        ctx.strokeStyle = '#333';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Crack
        if (this.cracked) {
            ctx.strokeStyle = 'rgba(0,0,0,0.65)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(this._crack[0].x, this._crack[0].y);
            for (let i = 1; i < this._crack.length; i++) ctx.lineTo(this._crack[i].x, this._crack[i].y);
            ctx.stroke();
        }

        // Hit flash
        if (t > 0) {
            ctx.beginPath();
            ctx.moveTo(sh[0].x, sh[0].y);
            for (let i = 1; i < sh.length; i++) ctx.lineTo(sh[i].x, sh[i].y);
            ctx.closePath();
            ctx.fillStyle = `rgba(255,100,0,${t * 0.4})`;
            ctx.fill();
        }
        ctx.restore();
    }
}

// ── CampfireObject ───────────────────────────────────────────────────────────

class CampfireObject extends ScatterObject {
    constructor(x, y, rng) {
        super(x, y);
        this.dead       = false;
        this.durability = 99999; // indestructible
        this.radius     = 18;
        // Randomise log angles slightly per instance
        this._logAngle  = rng() * Math.PI;
        this._seed      = rng() * 1000;
        this._scale     = 2.0;  // uniform scale multiplier
    }

    register(physics) {
        if (this.physicsBody) return;
        const sx = this.x, sy = this.y, sr = this.radius;
        this.physicsBody = physics.addCircle(
            this, () => ({ x: sx, y: sy }), () => sr, Layer.WALL
        );
    }

    render(ctx) {
        if (this.dead) return;
        const t = (performance.now() * 0.001 + this._seed);

        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.scale(this._scale, this._scale);

        // ── Stone ring ────────────────────────────────────────────────────────
        const stoneCount = 15;
        for (let i = 0; i < stoneCount; i++) {
            const a = (i / stoneCount) * Math.PI * 2;
            const sx2 = Math.cos(a) * this.radius;
            const sy2 = Math.sin(a) * this.radius;
            ctx.save();
            ctx.translate(sx2, sy2);
            ctx.rotate(a);
            // Elongated oval stone — wider along the ring tangent
            ctx.beginPath();
            ctx.ellipse(0, 0, 8, 5.5, 0, 0, Math.PI * 2);
            ctx.fillStyle = '#8a8a8a';
            ctx.fill();
            ctx.strokeStyle = '#4a4a4a';
            ctx.lineWidth = 1;
            ctx.stroke();
            // Small highlight
            ctx.beginPath();
            ctx.ellipse(-1.5, -1.5, 2.8, 1.6, 0.5, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255,255,255,0.18)';
            ctx.fill();
            ctx.restore();
        }

        // ── Logs (4 logs radiating from centre) ──────────────────────────────
        ctx.save();
        ctx.rotate(this._logAngle);
        for (let li = 0; li < 4; li++) {
            ctx.save();
            ctx.rotate(li * Math.PI * 0.5);
            // Log body
            ctx.beginPath();
            ctx.roundRect(-12, -3, 22, 6, 2.5);
            ctx.fillStyle = '#5a3010';
            ctx.fill();
            ctx.strokeStyle = '#3a1a05';
            ctx.lineWidth = 1;
            ctx.stroke();
            // Log grain lines
            ctx.strokeStyle = 'rgba(0,0,0,0.18)';
            ctx.lineWidth = 0.8;
            for (let g = -8; g <= 8; g += 5) {
                ctx.beginPath();
                ctx.moveTo(g, -3);
                ctx.lineTo(g + 1, 3);
                ctx.stroke();
            }
            // End cap highlight
            ctx.beginPath();
            ctx.arc(10, 0, 3, 0, Math.PI * 2);
            ctx.fillStyle = '#7a4820';
            ctx.fill();
            ctx.restore();
        }
        ctx.restore();

        // ── Embers (charcoal glow at base) ────────────────────────────────────
        ctx.beginPath();
        ctx.arc(0, 0, 7, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,80,0,0.7)`;
        ctx.fill();
        // Charcoal dots
        for (let ci = 0; ci < 6; ci++) {
            const ca = (ci / 6) * Math.PI * 2;
            ctx.beginPath();
            ctx.arc(Math.cos(ca) * 3.5, Math.sin(ca) * 3.5, 1.5, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(255,${120 + ci * 15},0,0.9)`;
            ctx.fill();
        }

        // ── Flame layers (5 flickering layers) ───────────────────────────────
        const flames = [
            { h: 22, w: 13, r: 255, g: 100, b: 0,   phase: 0    },
            { h: 18, w: 10, r: 255, g: 140, b: 0,   phase: 0.8  },
            { h: 14, w:  8, r: 255, g: 190, b: 10,  phase: 1.6  },
            { h: 10, w:  5, r: 255, g: 220, b: 60,  phase: 2.4  },
            { h:  6, w:  3, r: 255, g: 255, b: 180, phase: 3.2  },
        ];
        for (const f of flames) {
            const flicker = 0.8 + 0.2 * Math.sin(t * 7 + f.phase);
            const h = f.h * flicker;
            const w = f.w * (0.85 + 0.15 * Math.sin(t * 9 + f.phase));
            const wobble = Math.sin(t * 5 + f.phase) * 2.5;

            ctx.save();
            ctx.translate(wobble, 0);
            ctx.beginPath();
            ctx.moveTo(0, -h);
            ctx.bezierCurveTo( w,  -h * 0.5,  w,  0,  0,  3);
            ctx.bezierCurveTo(-w,  0,         -w, -h * 0.5,  0, -h);
            ctx.closePath();
            ctx.fillStyle = `rgba(${f.r},${f.g},${f.b},0.85)`;
            ctx.fill();
            ctx.restore();
        }

        // ── Warm glow halo (very subtle) ──────────────────────────────────────
        const glowR = 38 + 6 * Math.sin(t * 3);
        const grd = ctx.createRadialGradient(0, 0, 4, 0, 0, glowR);
        grd.addColorStop(0,   'rgba(255,120,0,0.22)');
        grd.addColorStop(1,   'rgba(255,80,0,0)');
        ctx.beginPath();
        ctx.arc(0, 0, glowR, 0, Math.PI * 2);
        ctx.fillStyle = grd;
        ctx.fill();

        ctx.restore();
    }
}


class TreeObject extends ScatterObject {
    /**
     * @param {number}   x, y   – world position (canopy centre)
     * @param {Function} rng    – seeded random from mulberry32()
     */
    constructor(x, y, rng) {
        super(x, y);
        this.durability = 0.4;
        this.trunkH     = 18 + rng() * 10;
        this.trunkW     = 6  + rng() * 4;
        this.canopyR    = 20 + rng() * 12;
        this._greenVal  = 60 + Math.floor(rng() * 40);
        this._lean      = (rng() - 0.5) * 4;  // slight horizontal lean
    }

    onCrack() { if (typeof Sound !== 'undefined') Sound.playTreeBurn  && Sound.playTreeBurn();  }
    onBreak() { if (typeof Sound !== 'undefined') Sound.playTreeBreak && Sound.playTreeBreak(); }

    spawnParticles(world) {
        const colors = ['#2d4a1e', '#5a8a3a', '#8BC34A', '#6D4C41', '#3E2723'];
        for (let i = 0; i < 14; i++) {
            world.particles.push(new Particle(this.x, this.y, colors[i % colors.length]));
        }
    }

    register(physics) {
        if (this.dead || this.physicsBody) return;
        const sx = this.x, sy = this.y, sr = this.trunkW * 0.6;
        this.physicsBody = physics.addCircle(
            this,
            () => ({ x: sx, y: sy }),
            () => sr,
            Layer.WALL
        );
    }

    render(ctx) {
        if (this.dead) return;
        const t  = this.durability > 0 ? Math.min(this.damage / this.durability, 1) : 0;
        ctx.save();
        ctx.translate(this.x + this._lean, this.y);

        // Trunk — reddens as health drops
        const trunkR = Math.round(92 + t * 120);
        ctx.fillStyle = `rgb(${trunkR},40,15)`;
        ctx.beginPath();
        ctx.roundRect(-this.trunkW / 2, 0, this.trunkW, this.trunkH, 2);
        ctx.fill();

        // Canopy — fades from green to fire-orange
        const gG = Math.round(MathUtils.lerp(this._greenVal, 18, t));
        const gR = Math.round(MathUtils.lerp(18, 210, t));
        ctx.fillStyle = `rgb(${gR},${gG},10)`;
        ctx.beginPath();
        ctx.arc(0, 0, this.canopyR, 0, Math.PI * 2);
        ctx.fill();

        // Fire tint when burning
        if (t > 0.3) {
            ctx.fillStyle = `rgba(255,80,0,${(t - 0.3) * 0.8})`;
            ctx.beginPath();
            ctx.arc(0, 0, this.canopyR, 0, Math.PI * 2);
            ctx.fill();
        }

        // Canopy outline
        ctx.strokeStyle = 'rgba(0,0,0,0.2)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, this.canopyR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.restore();
    }
}
