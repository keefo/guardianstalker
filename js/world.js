/**
 * world.js - Brick walls and particles
 *
 * Brick and Particle are pure game-object / rendering classes.
 * All collision geometry is delegated to PhysicsWorld (physics.js).
 *
 * World registers every brick with PhysicsWorld on construction.
 * When a brick is destroyed, its physicsBody is deactivated so the
 * engine stops testing it automatically.
 */

/** Set to true to render world-tile coordinates (wtx,wty) on every tile. */
const TILE_DEBUG = false;

/** Darken or lighten a CSS hex colour by `amount` (negative = darker). */
function shadeColor(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amount));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 0xFF) + amount));
  const b = Math.max(0, Math.min(255, (n & 0xFF) + amount));
  return `rgb(${r},${g},${b})`;
}

class Brick {
  constructor(x, y, w, h) {
    this.x = x;
    this.y = y;
    this.w = w;
    this.h = h;
    this.alive = true;
    this.durability = 0.15;  // seconds of laser to destroy
    this.damage = 0;         // accumulated laser damage
    this.cracked = false;    // persistent — once cracked, stays cracked
    // Random shade of brown/red for variety
    const baseR = 140 + Math.floor(Math.random() * 60);
    const baseG = 60 + Math.floor(Math.random() * 40);
    const baseB = 30 + Math.floor(Math.random() * 30);
    this._baseColor = [baseR, baseG, baseB];
    this.color = `rgb(${baseR},${baseG},${baseB})`;
    // Random crack pattern (generated once, drawn when damaged past 50%)
    this._crack = this._generateCrack();
    // Set by World after registration with PhysicsWorld
    this.physicsBody = null;
  }

  _generateCrack() {
    // Build a jagged crack path in normalized [0,1] coords
    const points = [{ x: 0.3 + Math.random() * 0.4, y: 0 }];
    const steps = 3 + Math.floor(Math.random() * 3);
    for (let i = 1; i <= steps; i++) {
      points.push({
        x: 0.15 + Math.random() * 0.7,
        y: i / (steps + 1)
      });
    }
    points.push({ x: 0.2 + Math.random() * 0.6, y: 1 });
    return points;
  }

  /**
   * Apply one frame of laser damage. Spawns particles into `world` if destroyed.
   * Called by the game layer — keeps effect logic close to the entity.
   */
  applyLaserDamage(dt, world) {
    this.damage += dt;
    this._hitThisFrame = true;

    if (this.damage >= this.durability) {
      this.alive = false;
      // Deactivate physics body so engine stops testing it
      if (this.physicsBody) this.physicsBody.active = false;
      Sound.playBrickBreak();
      const cx = this.x + this.w / 2;
      const cy = this.y + this.h / 2;
      const colors = [this.color, '#ff6633', '#ffaa33', '#ffdd66', '#555'];
      for (let i = 0; i < 12; i++) {
        world.particles.push(new Particle(cx, cy, colors[i % colors.length]));
      }
    }
  }

  render(ctx) {
    if (!this.alive) return;
    ctx.fillStyle = this.color;
    ctx.fillRect(this.x, this.y, this.w, this.h);
    // Damage glow overlay
    if (this.damage > 0) {
      const t = this.damage / this.durability;
      ctx.fillStyle = `rgba(255, 100, 20, ${t * 0.6})`;
      ctx.fillRect(this.x, this.y, this.w, this.h);
    }
    // Crack is persistent — once it appears, it stays
    if (!this.cracked && this.damage >= this.durability * 0.5) {
      this.cracked = true;
      Sound.playBrickCrack();
    }
    if (this.cracked) {
      const crack = this._crack;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(this.x + crack[0].x * this.w, this.y + crack[0].y * this.h);
      for (let i = 1; i < crack.length; i++) {
        ctx.lineTo(this.x + crack[i].x * this.w, this.y + crack[i].y * this.h);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 1;
    ctx.strokeRect(this.x, this.y, this.w, this.h);
  }
}

class Particle {
  constructor(x, y, color) {
    this.x = x;
    this.y = y;
    const angle = Math.random() * Math.PI * 2;
    const speed = 80 + Math.random() * 200;
    this.vx = Math.cos(angle) * speed;
    this.vy = Math.sin(angle) * speed;
    this.life = 0.4 + Math.random() * 0.4;
    this.maxLife = this.life;
    this.size = 2 + Math.random() * 4;
    this.color = color;
    this.gravity = 300;
  }

  update(dt) {
    this.vy += this.gravity * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.life -= dt;
  }

  render(ctx) {
    const alpha = Math.max(0, this.life / this.maxLife);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = this.color;
    ctx.fillRect(this.x - this.size / 2, this.y - this.size / 2, this.size, this.size);
    ctx.globalAlpha = 1;
  }
}

class FireParticle {
  constructor(x, y) {
    this.x = x + (Math.random() - 0.5) * 40;
    this.y = y + (Math.random() - 0.5) * 40;
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.4;
    const speed = 80 + Math.random() * 160;
    this.vx = Math.cos(angle) * speed;
    this.vy = Math.sin(angle) * speed;
    this.life = 0.3 + Math.random() * 0.35;
    this.maxLife = this.life;
    this.size = 5 + Math.random() * 8;
    const FIRE_COLORS = ['#ff6600','#ff4400','#ffaa00','#ff2200','#ffdd00','#ff8800'];
    this.color = FIRE_COLORS[Math.floor(Math.random() * FIRE_COLORS.length)];
    this.gravity = -120;
  }
  update(dt) {
    this.vy += this.gravity * dt;
    this.x  += this.vx * dt;
    this.y  += this.vy * dt;
    this.size = Math.max(0, this.size - 10 * dt);
    this.life -= dt;
  }
  render(ctx) {
    const alpha = Math.max(0, this.life / this.maxLife);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.size / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

class SmokeParticle {
  constructor(x, y) {
    this.x = x + (Math.random() - 0.5) * 140;
    this.y = y + (Math.random() - 0.5) * 60;
    this.vx = (Math.random() - 0.5) * 90;
    this.vy = -70 - Math.random() * 110;
    this.life = 0.9 + Math.random() * 1.0;
    this.maxLife = this.life;
    this.size = 28 + Math.random() * 44;
    const g = 90 + Math.floor(Math.random() * 80);
    this.color = `rgb(${g},${g},${g})`;
  }
  update(dt) {
    this.x    += this.vx * dt;
    this.y    += this.vy * dt;
    this.vy   *= (1 - 1.5 * dt);
    this.size += 20 * dt;
    this.life -= dt;
  }
  render(ctx) {
    const alpha = Math.max(0, (this.life / this.maxLife) * 0.45);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.size / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

class World {
  /**
   * @param {PhysicsWorld} physics  - engine to register brick / scatter bodies with
   */
  constructor(physics) {
    this.bricks    = [];   // all currently-loaded Brick instances
    this.particles = [];
    this.physics   = physics;
    /** Map<string, ChunkData> of currently-registered chunks. */
    this._loadedChunks = new Map();
  }

  // ── Chunk management ────────────────────────────────────────────────────────

  /**
   * Register all physics bodies for chunkData and add bricks to render list.
   * Safe to call multiple times — checks for already-loaded key.
   */
  loadChunk(chunkData) {
    const key = `${chunkData.cx},${chunkData.cy}`;
    if (this._loadedChunks.has(key)) return;
    this._loadedChunks.set(key, chunkData);

    // Pre-render floor tiles to an off-screen canvas once, then blit every frame
    if (!chunkData._offscreen) {
      chunkData._offscreen = this._prerenderChunk(chunkData);
    }

    for (const brick of chunkData.bricks) {
      if (!brick.alive) continue;
      if (!brick.physicsBody) {
        const b = brick;
        brick.physicsBody = this.physics.addAABB(
          brick,
          () => ({ x: b.x, y: b.y, w: b.w, h: b.h }),
          Layer.WALL
        );
      } else {
        brick.physicsBody.active = true;
      }
      this.bricks.push(brick);
    }

    for (const obj of chunkData.scatterObjects) {
      if (!obj.dead) obj.register(this.physics);
    }
  }

  /**
   * Deregister physics bodies for chunkData and remove bricks from render list.
   */
  unloadChunk(chunkData) {
    const key = `${chunkData.cx},${chunkData.cy}`;
    if (!this._loadedChunks.has(key)) return;
    this._loadedChunks.delete(key);

    for (const brick of chunkData.bricks) {
      if (brick.physicsBody) {
        brick.physicsBody.active = false;
      }
      const idx = this.bricks.indexOf(brick);
      if (idx !== -1) this.bricks.splice(idx, 1);
    }

    for (const obj of chunkData.scatterObjects) {
      obj.unregister(this.physics);
    }
    // Release the offscreen canvas to free GPU memory
    delete chunkData._offscreen;
  }

  // ── Tile queries ─────────────────────────────────────────────────────────────

  /**
   * Return the TERRAIN tile type at world pixel position (wx, wy).
   * Returns TERRAIN.GRASS when the chunk isn't loaded yet.
   */
  getTileAt(wx, wy) {
    const cx = Math.floor(wx / CHUNK_SIZE);
    const cy = Math.floor(wy / CHUNK_SIZE);
    const key = `${cx},${cy}`;
    const data = this._loadedChunks.get(key);
    if (!data) return TERRAIN.GRASS;
    const tx = Math.floor((wx - cx * CHUNK_SIZE) / TILE_SIZE);
    const ty = Math.floor((wy - cy * CHUNK_SIZE) / TILE_SIZE);
    return data.getTile(tx, ty);
  }

  /**
   * Return true if any point on a circle (x,y,r) overlaps a WATER tile.
   */
  isCircleOnWater(x, y, r) {
    const pts = [[x, y], [x + r, y], [x - r, y], [x, y + r], [x, y - r]];
    return pts.some(([px, py]) => this.getTileAt(px, py) === TERRAIN.WATER);
  }

  // ── Update ──────────────────────────────────────────────────────────────────

  update(dt) {
    // Decay hit-glow on bricks not struck this frame
    for (const brick of this.bricks) {
      if (!brick.alive) continue;
      if (brick._hitThisFrame) {
        brick._hitThisFrame = false;
      } else if (brick.damage > 0) {
        brick.damage = Math.max(0, brick.damage - dt * 0.5);
      }
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      this.particles[i].update(dt);
      if (this.particles[i].life <= 0) {
        this.particles.splice(i, 1);
      }
    }
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  /** Spawn a fire+smoke ground-impact effect at (x, y). */
  spawnGroundImpact(x, y) {
    for (let i = 0; i < 6; i++) this.particles.push(new FireParticle(x, y));
    if (Math.random() < 0.6) this.particles.push(new SmokeParticle(x, y));
  }

  render(ctx) {
    // 1. Blit pre-rendered chunk canvases (single drawImage per chunk)
    for (const [, data] of this._loadedChunks) {
      if (data._offscreen) {
        ctx.drawImage(data._offscreen, data.cx * CHUNK_SIZE, data.cy * CHUNK_SIZE);
      }
    }

    // 2. Scatter objects (rocks, trees) — under bricks
    for (const [, data] of this._loadedChunks) {
      for (const obj of data.scatterObjects) {
        obj.render(ctx);
      }
    }

    // 3. Bricks — render all bricks; Brick.render() skips dead ones.
    //    Offscreen canvas has floor colour at wall positions, so living
    //    bricks paint the wall face; dead bricks reveal the floor beneath.
    for (const brick of this.bricks) {
      brick.render(ctx);
    }

    // 4. Particles (on top)
    for (const p of this.particles) {
      p.render(ctx);
    }
  }

  /**
   * Pre-render all tiles in a chunk to an OffscreenCanvas (or regular canvas).
   * Uses a deterministic per-tile brightness jitter so the ground doesn't look flat.
   * Called once on chunk load; result is cached on chunkData._offscreen.
   */
  _prerenderChunk(data) {
    const canvas        = document.createElement('canvas');
    canvas.width        = CHUNK_SIZE;
    canvas.height       = CHUNK_SIZE;
    const ctx           = canvas.getContext('2d');
    const cx            = data.cx;
    const cy            = data.cy;

    // 1. Background — GRASS is the dominant / default tile colour.
    ctx.fillStyle = TERRAIN_COLOR[TERRAIN.GRASS];
    ctx.fillRect(0, 0, CHUNK_SIZE, CHUNK_SIZE);

    // 2. Tile-by-tile render with per-tile brightness variation
    for (let ty = 0; ty < TILES_PER_CHUNK; ty++) {
      for (let tx = 0; tx < TILES_PER_CHUNK; tx++) {
        const t = data.getTile(tx, ty);
        if (t === TERRAIN.ROCK_WALL) continue;

        const base = TERRAIN_COLOR[t];
        const alt  = TERRAIN_COLOR2[t];
        if (!base) continue;

        // Proper avalanche hash — no linear periodicity, avoids column-stripe artefacts.
        // Mix world-tile coords so adjacent tiles and adjacent chunks all differ.
        const wtx = cx * TILES_PER_CHUNK + tx;
        const wty = cy * TILES_PER_CHUNK + ty;
        let h = Math.imul(wtx, 374761393) + Math.imul(wty, 668265263);
        h ^= h >>> 15;
        h = Math.imul(h >>> 0, 0x85ebca77) >>> 0;
        h ^= h >>> 13;
        h = Math.imul(h, 0xc2b2ae35) >>> 0;
        h ^= h >>> 16;
        h = h & 0xFF;

        // Map hash [0..255] → small shade nudge [-6 .. +8] for subtle variation
        const shade = Math.round((h / 255) * 14 - 6);
        ctx.fillStyle = shade === 0 ? base : shadeColor(base, shade);
        ctx.fillRect(tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE);

        // Debug tile-coordinate label (set TILE_DEBUG = true to enable)
        if (TILE_DEBUG) {
          const TYPE_ABBR = ['G','D','S','R','W','T'];
          const abbr = TYPE_ABBR[t] ?? '?';
          ctx.fillStyle = t === TERRAIN.WATER ? 'rgba(255,255,255,0.9)' : 'rgba(0,0,0,0.6)';
          ctx.font = 'bold 8px monospace';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillText(`${abbr} ${wtx},${wty}`, tx * TILE_SIZE + 2, ty * TILE_SIZE + 2);
        }
      }
    }

    return canvas;
  }
}
