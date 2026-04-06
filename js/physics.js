/**
 * physics.js - Generic 2D Physics Engine
 *
 * Provides weapon-agnostic collision queries and push-out resolution.
 * The engine has zero knowledge of game rules — it only knows shapes and layers.
 * All query methods are PURE (read-only). Callers decide what effects to apply.
 *
 * Usage:
 *   const physics = new PhysicsWorld();
 *
 *   // Register bodies
 *   const body = physics.addCircle(entity, () => entity.position, () => entity.bodyRadius, Layer.ENEMY);
 *   physics.removeBody(body);  // or body.active = false to soft-deactivate
 *
 *   // Query
 *   const hits = physics.castRay(ox, oy, dx, dy, maxDist, Layer.WALL | Layer.ENEMY, [shooterBody]);
 *   if (hits[0]) hits[0].entity.hp -= damage;
 */

// ── Collision layer bitmask ──────────────────────────────────────────────────
const Layer = {
    WALL:   0b00001,   // static brick geometry
    PLAYER: 0b00010,   // player guardian
    ENEMY:  0b00100,   // enemy guardian(s)
    // Reserve: SHIELD: 0b01000, PICKUP: 0b10000, HAZARD: 0b100000, ...
};

// ── Shape types ──────────────────────────────────────────────────────────────
const ShapeType = {
    CIRCLE: 'circle',
    AABB:   'aabb',
};

// ── PhysicsBody base ─────────────────────────────────────────────────────────
class PhysicsBody {
    constructor(type, entity, layer) {
        this.type   = type;    // ShapeType constant
        this.entity = entity;  // reference back to the game object
        this.layer  = layer;   // single Layer bit this body lives on
        this.active = true;    // set false to deactivate without removing
    }
}

class CircleBody extends PhysicsBody {
    /**
     * @param {object}   entity     - game object that owns this body
     * @param {number}   layer      - Layer bit
     * @param {function} getPos     - () => {x, y}  (live getter — always current)
     * @param {function} getRadius  - () => number
     */
    constructor(entity, layer, getPos, getRadius) {
        super(ShapeType.CIRCLE, entity, layer);
        this._getPos    = getPos;
        this._getRadius = getRadius;
    }
    get pos()    { return this._getPos(); }
    get radius() { return this._getRadius(); }
}

class AABBBody extends PhysicsBody {
    /**
     * @param {object}   entity  - game object that owns this body
     * @param {number}   layer   - Layer bit
     * @param {function} getRect - () => {x, y, w, h}  (live getter)
     */
    constructor(entity, layer, getRect) {
        super(ShapeType.AABB, entity, layer);
        this._getRect = getRect;
    }
    get rect() { return this._getRect(); }
}

// ── PhysicsWorld ─────────────────────────────────────────────────────────────
class PhysicsWorld {
    constructor() {
        this._bodies = [];
    }

    // ── Body lifecycle ────────────────────────────────────────────────────────

    /**
     * Register a dynamic circle (guardian, enemy, etc.).
     * getPos and getRadius are live getters — always reflect the current state.
     * Returns the PhysicsBody handle (keep it to removeBody or toggle active).
     */
    addCircle(entity, getPos, getRadius, layer) {
        const body = new CircleBody(entity, layer, getPos, getRadius);
        this._bodies.push(body);
        return body;
    }

    /**
     * Register a static AABB (brick).
     * getRect is a live getter returning {x, y, w, h}.
     */
    addAABB(entity, getRect, layer) {
        const body = new AABBBody(entity, layer, getRect);
        this._bodies.push(body);
        return body;
    }

    /** Permanently remove a body. Use body.active = false for temporary removal. */
    removeBody(body) {
        const idx = this._bodies.indexOf(body);
        if (idx !== -1) this._bodies.splice(idx, 1);
    }

    // ── Query 1: Ray cast ─────────────────────────────────────────────────────
    /**
     * Cast a ray from (ox, oy) in direction (dx, dy) up to maxDist.
     * Returns all hits whose body.layer matches layerMask, sorted nearest-first.
     * PURE — no side effects.
     *
     * Use for: sustained lasers, instant-hit shots, LOS checks, foot placement.
     *
     * @param {number}         ox, oy      - ray origin
     * @param {number}         dx, dy      - normalized direction
     * @param {number}         maxDist     - maximum distance
     * @param {number}         layerMask   - bitwise OR of Layer bits to test
     * @param {PhysicsBody[]}  exclude     - bodies to skip (e.g. the shooter)
     * @returns {{ body, entity, dist, point }[]}  sorted nearest-first
     */
    castRay(ox, oy, dx, dy, maxDist, layerMask, exclude = []) {
        const hits = [];
        for (const body of this._bodies) {
            if (!body.active) continue;
            if (!(body.layer & layerMask)) continue;
            if (exclude.includes(body)) continue;

            let t = null;
            if (body.type === ShapeType.CIRCLE) {
                t = this._rayCircle(ox, oy, dx, dy, body.pos, body.radius);
            } else {
                t = this._rayAABB(ox, oy, dx, dy, body.rect);
            }

            if (t !== null && t > 0 && t < maxDist) {
                hits.push({
                    body,
                    entity: body.entity,
                    dist:   t,
                    point:  { x: ox + dx * t, y: oy + dy * t },
                });
            }
        }
        hits.sort((a, b) => a.dist - b.dist);
        return hits;
    }

    /**
     * Convenience: ray from point A to point B.
     * Returns the first hit or null if the path is clear.
     * Use for LOS checks: castSegment(ax, ay, bx, by, Layer.WALL) === null → clear
     */
    castSegment(ax, ay, bx, by, layerMask, exclude = []) {
        const dx  = bx - ax;
        const dy  = by - ay;
        const len = Math.sqrt(dx * dx + dy * dy);
        if (len < 0.001) return null;
        const hits = this.castRay(ax, ay, dx / len, dy / len, len, layerMask, exclude);
        return hits.length > 0 ? hits[0] : null;
    }

    // ── Query 2: Radius overlap ───────────────────────────────────────────────
    /**
     * Return all bodies whose shapes overlap a circle at (cx, cy, radius).
     * Sorted nearest center-to-center first.
     * PURE — no side effects.
     *
     * Use for: explosions, area-of-effect damage, proximity triggers.
     */
    queryRadius(cx, cy, radius, layerMask, exclude = []) {
        const hits = [];
        for (const body of this._bodies) {
            if (!body.active) continue;
            if (!(body.layer & layerMask)) continue;
            if (exclude.includes(body)) continue;

            if (body.type === ShapeType.CIRCLE) {
                const p    = body.pos;
                const dist = Math.sqrt((p.x - cx) ** 2 + (p.y - cy) ** 2);
                if (dist < radius + body.radius) {
                    hits.push({ body, entity: body.entity, dist });
                }
            } else {
                // AABB: use distance to closest point on box
                const r = body.rect;
                const closestX = Math.max(r.x, Math.min(cx, r.x + r.w));
                const closestY = Math.max(r.y, Math.min(cy, r.y + r.h));
                const dist = Math.sqrt((cx - closestX) ** 2 + (cy - closestY) ** 2);
                if (dist < radius) {
                    hits.push({ body, entity: body.entity, dist });
                }
            }
        }
        hits.sort((a, b) => a.dist - b.dist);
        return hits;
    }

    // ── Query 3: Swept circle ─────────────────────────────────────────────────
    /**
     * Move a circle of sweepRadius from A to B, return all hits sorted nearest-first.
     * PURE — no side effects.
     *
     * Use for: physical projectiles with size, melee arc swings.
     * Technique: Minkowski sum — expand each obstacle by sweepRadius, then cast a ray.
     */
    sweepCircle(ax, ay, bx, by, sweepRadius, layerMask, exclude = []) {
        const ddx = bx - ax;
        const ddy = by - ay;
        const len = Math.sqrt(ddx * ddx + ddy * ddy);
        if (len < 0.001) return [];
        const ndx = ddx / len;
        const ndy = ddy / len;

        const hits = [];
        for (const body of this._bodies) {
            if (!body.active) continue;
            if (!(body.layer & layerMask)) continue;
            if (exclude.includes(body)) continue;

            let t = null;
            if (body.type === ShapeType.CIRCLE) {
                // Expand static circle radius by sweepRadius
                t = this._rayCircle(ax, ay, ndx, ndy, body.pos, body.radius + sweepRadius);
            } else {
                // Expand AABB by sweepRadius on all sides (Minkowski sum)
                const r = body.rect;
                const expanded = {
                    x: r.x - sweepRadius,
                    y: r.y - sweepRadius,
                    w: r.w + sweepRadius * 2,
                    h: r.h + sweepRadius * 2,
                };
                t = this._rayAABB(ax, ay, ndx, ndy, expanded);
            }

            if (t !== null && t > 0 && t < len) {
                hits.push({
                    body,
                    entity: body.entity,
                    dist:   t,
                    point:  { x: ax + ndx * t, y: ay + ndy * t },
                });
            }
        }
        hits.sort((a, b) => a.dist - b.dist);
        return hits;
    }

    // ── Collision resolution ──────────────────────────────────────────────────
    /**
     * Push a circle (cx, cy, radius) out of all active AABB bodies in layerMask.
     * Returns corrected {x, y}. Does NOT modify any body positions.
     * Multiple passes handle thick walls and corner cases.
     */
    resolveCircle(cx, cy, radius, layerMask, maxPasses = 4) {
        let x = cx;
        let y = cy;
        for (let pass = 0; pass < maxPasses; pass++) {
            let pushed = false;
            for (const body of this._bodies) {
                if (!body.active) continue;
                if (!(body.layer & layerMask)) continue;
                if (body.type !== ShapeType.AABB) continue;
                const push = this._circleVsAABB(x, y, radius, body.rect);
                if (push) {
                    x += push.x;
                    y += push.y;
                    pushed = true;
                }
            }
            if (!pushed) break;
        }
        return { x, y };
    }

    /**
     * Push all pairs of active circle bodies in layerMask apart from each other.
     * Directly mutates entity.position — call once per frame after movement.
     */
    resolveDynamicOverlaps(layerMask) {
        const dynamic = this._bodies.filter(
            b => b.active && (b.layer & layerMask) && b.type === ShapeType.CIRCLE
        );
        for (let i = 0; i < dynamic.length; i++) {
            for (let j = i + 1; j < dynamic.length; j++) {
                const a  = dynamic[i];
                const b  = dynamic[j];
                const pa = a.pos;
                const pb = b.pos;
                const dx = pb.x - pa.x;
                const dy = pb.y - pa.y;
                const dist    = Math.sqrt(dx * dx + dy * dy);
                const minDist = a.radius + b.radius;
                if (dist < minDist && dist > 0) {
                    const overlap = (minDist - dist) / 2;
                    const nx = dx / dist;
                    const ny = dy / dist;
                    a.entity.position.x -= nx * overlap;
                    a.entity.position.y -= ny * overlap;
                    b.entity.position.x += nx * overlap;
                    b.entity.position.y += ny * overlap;
                }
            }
        }
    }

    // ── Point queries ─────────────────────────────────────────────────────────
    /**
     * Returns true if a circle at (px, py, radius) overlaps any AABB in layerMask.
     */
    isOccupied(px, py, radius, layerMask) {
        for (const body of this._bodies) {
            if (!body.active) continue;
            if (!(body.layer & layerMask)) continue;
            if (body.type !== ShapeType.AABB) continue;
            if (this._circleVsAABB(px, py, radius, body.rect)) return true;
        }
        return false;
    }

    /**
     * Escape point (px, py, radius) out of all AABBs in layerMask, escaping
     * toward (anchorX, anchorY) when provided (so feet always stay on the
     * body's side of a wall). Falls back to shortest cardinal axis escape.
     */
    clampPoint(px, py, radius, layerMask, anchorX, anchorY) {
        if (!this.isOccupied(px, py, radius, layerMask)) return { x: px, y: py };

        // Preferred: escape toward anchor
        if (anchorX !== undefined && anchorY !== undefined) {
            const adx  = anchorX - px;
            const ady  = anchorY - py;
            const alen = Math.sqrt(adx * adx + ady * ady);
            if (alen > 0.001) {
                const ndx = adx / alen;
                const ndy = ady / alen;
                for (let d = 1; d <= 150; d++) {
                    const tx = px + ndx * d;
                    const ty = py + ndy * d;
                    if (!this.isOccupied(tx, ty, radius, layerMask)) return { x: tx, y: ty };
                }
            }
        }

        // Fallback: shortest cardinal escape
        const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
        let bestPos  = null;
        let bestDist = Infinity;
        for (const [ddx, ddy] of dirs) {
            for (let d = 1; d <= 120; d++) {
                const tx = px + ddx * d;
                const ty = py + ddy * d;
                if (!this.isOccupied(tx, ty, radius, layerMask)) {
                    if (d < bestDist) { bestDist = d; bestPos = { x: tx, y: ty }; }
                    break;
                }
            }
        }
        return bestPos || { x: px, y: py };
    }

    // ── Private geometry primitives ───────────────────────────────────────────

    /** Ray vs circle. Returns distance t (> 0) or null. */
    _rayCircle(ox, oy, dx, dy, center, radius) {
        const fx   = ox - center.x;
        const fy   = oy - center.y;
        const a    = dx * dx + dy * dy;
        const b    = 2 * (fx * dx + fy * dy);
        const c    = fx * fx + fy * fy - radius * radius;
        let   disc = b * b - 4 * a * c;
        if (disc < 0) return null;
        disc       = Math.sqrt(disc);
        const t    = (-b - disc) / (2 * a);
        return t > 0 ? t : null;
    }

    /** Ray vs AABB {x,y,w,h}. Returns distance t or null. */
    _rayAABB(ox, oy, dx, dy, rect) {
        let tmin = -Infinity;
        let tmax =  Infinity;

        if (dx !== 0) {
            let t1 = (rect.x - ox) / dx;
            let t2 = (rect.x + rect.w - ox) / dx;
            if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
            tmin = Math.max(tmin, t1);
            tmax = Math.min(tmax, t2);
        } else {
            if (ox < rect.x || ox > rect.x + rect.w) return null;
        }

        if (dy !== 0) {
            let t1 = (rect.y - oy) / dy;
            let t2 = (rect.y + rect.h - oy) / dy;
            if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
            tmin = Math.max(tmin, t1);
            tmax = Math.min(tmax, t2);
        } else {
            if (oy < rect.y || oy > rect.y + rect.h) return null;
        }

        if (tmin > tmax || tmax < 0) return null;
        return tmin >= 0 ? tmin : tmax;
    }

    /** Circle vs AABB push-out. Returns push vector {x,y} or null. */
    _circleVsAABB(cx, cy, r, rect) {
        const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
        const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
        const dx       = cx - closestX;
        const dy       = cy - closestY;
        const distSq   = dx * dx + dy * dy;

        if (distSq > 0 && distSq < r * r) {
            const dist    = Math.sqrt(distSq);
            const overlap = r - dist;
            return { x: (dx / dist) * overlap, y: (dy / dist) * overlap };
        }

        if (distSq === 0) {
            // Center is inside the box — push to nearest edge
            const left   = cx - rect.x;
            const right  = (rect.x + rect.w) - cx;
            const top    = cy - rect.y;
            const bottom = (rect.y + rect.h) - cy;
            const min    = Math.min(left, right, top, bottom);
            if (min === left)   return { x: -(left   + r), y: 0 };
            if (min === right)  return { x:  (right  + r), y: 0 };
            if (min === top)    return { x: 0, y: -(top    + r) };
            return                     { x: 0, y:  (bottom + r) };
        }

        return null;
    }
}
