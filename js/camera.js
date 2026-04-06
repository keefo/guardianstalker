/**
 * camera.js – smooth-follow viewport camera.
 *
 * Usage:
 *   camera.follow(playerPos, dt);   // call in update() every frame
 *   camera.update(dt);              // advance shake timer
 *   camera.apply(ctx);              // push world-space transform
 *   ... draw world objects ...
 *   camera.restore(ctx);            // pop transform (back to screen-space)
 */
class Camera {
    constructor(canvasW, canvasH) {
        this.x = 0;          // world-space x of viewport centre
        this.y = 0;          // world-space y of viewport centre
        this.width  = canvasW;
        this.height = canvasH;

        this._shakeX   = 0;
        this._shakeY   = 0;
        this._shakeDur = 0;
        this._shakeStr = 0;
    }

    /**
     * Smoothly track `target` ({x, y} in world space).
     * Uses an exponential decay so the camera accelerates toward the player
     * and eases in when close.  A 40-px dead zone prevents micro-jitter.
     */
    follow(target, dt) {
        const lerpK = Math.min(8 * dt, 1);
        const dx = target.x - this.x;
        const dy = target.y - this.y;
        if (Math.abs(dx) > 40 || Math.abs(dy) > 40) {
            this.x += dx * lerpK;
            this.y += dy * lerpK;
        }
    }

    /** Advance per-frame effects. Call once per game tick. */
    update(dt) {
        if (this._shakeDur > 0) {
            this._shakeDur -= dt;
            this._shakeX = (Math.random() * 2 - 1) * this._shakeStr;
            this._shakeY = (Math.random() * 2 - 1) * this._shakeStr;
        } else {
            this._shakeX = 0;
            this._shakeY = 0;
        }
    }

    /** Trigger a screen shake (duration in seconds, strength in pixels). */
    shake(duration, strength) {
        this._shakeDur = duration;
        this._shakeStr = strength;
    }

    /** Push the world-space canvas transform. */
    apply(ctx) {
        ctx.save();
        ctx.translate(
            Math.round(this.width  / 2 - this.x + this._shakeX),
            Math.round(this.height / 2 - this.y + this._shakeY)
        );
    }

    /** Pop the world-space canvas transform. */
    restore(ctx) {
        ctx.restore();
    }

    /** Convert world coordinates → screen coordinates. */
    worldToScreen(wx, wy) {
        return {
            x: wx - this.x + this.width  / 2 + this._shakeX,
            y: wy - this.y + this.height / 2 + this._shakeY
        };
    }

    /** Convert screen coordinates → world coordinates. */
    screenToWorld(sx, sy) {
        return {
            x: sx + this.x - this.width  / 2 - this._shakeX,
            y: sy + this.y - this.height / 2 - this._shakeY
        };
    }

    /** AABB of the currently visible world region. */
    get viewBounds() {
        const hw = this.width  / 2;
        const hh = this.height / 2;
        return {
            left:   this.x - hw,
            right:  this.x + hw,
            top:    this.y - hh,
            bottom: this.y + hh
        };
    }

    /**
     * Return an array of {cx, cy} chunk coords that overlap the current view.
     * @param {number} chunkSize  world pixels per chunk side
     */
    visibleChunks(chunkSize) {
        const b  = this.viewBounds;
        const cx0 = Math.floor(b.left   / chunkSize);
        const cx1 = Math.floor(b.right  / chunkSize);
        const cy0 = Math.floor(b.top    / chunkSize);
        const cy1 = Math.floor(b.bottom / chunkSize);
        const result = [];
        for (let cy = cy0; cy <= cy1; cy++) {
            for (let cx = cx0; cx <= cx1; cx++) {
                result.push({ cx, cy });
            }
        }
        return result;
    }

    /** Update canvas dimensions after a window resize. */
    resize(w, h) {
        this.width  = w;
        this.height = h;
    }
}
