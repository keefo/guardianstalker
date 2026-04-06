/**
 * minimap.js – Overhead mini-map with fog-of-war.
 *
 * Renders all explored chunks as coloured terrain tiles on an off-screen
 * canvas, then blits it to the top-right corner of the main canvas.
 *
 * Toggle visibility with the M key.
 *
 * Depends on: terrain.js (MINIMAP_COLOR, TERRAIN),
 *             mapgen.js  (CHUNK_SIZE, TILE_SIZE, TILES_PER_CHUNK).
 */

class Minimap {
    constructor() {
        this.visible = true;
        this.size    = 200;   // px square on screen
        this.margin  = 16;    // px from canvas corner
        this.scale   = 1 / 16; // world-px → minimap-px  (1 chunk = 64 px on map)

        this._canvas        = document.createElement('canvas');
        this._canvas.width  = this.size;
        this._canvas.height = this.size;
        this._ctx           = this._canvas.getContext('2d');
    }

    toggle() { this.visible = !this.visible; }

    /**
     * Draw the minimap onto the main canvas.
     *
     * @param {CanvasRenderingContext2D} ctx           – main canvas context
     * @param {number}                  screenW
     * @param {number}                  screenH
     * @param {Camera}                  camera
     * @param {ChunkManager}            chunkManager
     * @param {{x:number,y:number}}     playerPos     – world space
     * @param {{x:number,y:number}|null} enemyPos     – world space, or null
     */
    render(ctx, screenW, screenH, camera, chunkManager, playerPos, enemyPos) {
        if (!this.visible) return;

        const mCtx = this._ctx;
        mCtx.fillStyle = 'rgba(0,0,0,0.82)';
        mCtx.fillRect(0, 0, this.size, this.size);

        // Camera world-space centre maps to the middle of the minimap
        const camX = camera.x;
        const camY = camera.y;
        const cx   = this.size / 2;
        const cy   = this.size / 2;

        // Explored chunk terrain tiles
        for (const key of chunkManager.exploredKeys) {
            const [ccx, ccy] = key.split(',').map(Number);
            const data = chunkManager.getChunk(ccx, ccy);
            if (data) this._drawChunk(mCtx, data, camX, camY, cx, cy);
        }

        // Viewport rectangle
        const vbW = screenW * this.scale;
        const vbH = screenH * this.scale;
        mCtx.strokeStyle = 'rgba(255,255,255,0.35)';
        mCtx.lineWidth   = 1;
        mCtx.strokeRect(cx - vbW / 2, cy - vbH / 2, vbW, vbH);

        // Player dot
        const psx = (playerPos.x - camX) * this.scale + cx;
        const psy = (playerPos.y - camY) * this.scale + cy;
        mCtx.fillStyle = '#5dade2';
        mCtx.beginPath();
        mCtx.arc(psx, psy, 3, 0, Math.PI * 2);
        mCtx.fill();

        // Enemy dot (only when alive)
        if (enemyPos) {
            const esx = (enemyPos.x - camX) * this.scale + cx;
            const esy = (enemyPos.y - camY) * this.scale + cy;
            mCtx.fillStyle = '#e74c3c';
            mCtx.beginPath();
            mCtx.arc(esx, esy, 3, 0, Math.PI * 2);
            mCtx.fill();
        }

        // Outer border
        mCtx.strokeStyle = 'rgba(255,255,255,0.25)';
        mCtx.lineWidth   = 1;
        mCtx.strokeRect(0.5, 0.5, this.size - 1, this.size - 1);

        // Blit to main canvas (top-right corner)
        const mmX = screenW - this.margin - this.size;
        const mmY = this.margin;
        ctx.drawImage(this._canvas, mmX, mmY);

        // Label drawn in screen-space over the minimap
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.font = '9px monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText('MAP [M]', mmX + 5, mmY + 5);
    }

    // ── Private ───────────────────────────────────────────────────────────────

    _drawChunk(mCtx, data, camX, camY, cx, cy) {
        const worldX     = data.cx * CHUNK_SIZE;
        const worldY     = data.cy * CHUNK_SIZE;
        const tileMapPx  = TILE_SIZE * this.scale;   // size of one tile on minimap

        // Quick out-of-bounds cull (world-space chunk AABB vs minimap)
        const chunkMinX = (worldX - camX) * this.scale + cx;
        const chunkMinY = (worldY - camY) * this.scale + cy;
        const chunkMaxX = chunkMinX + CHUNK_SIZE * this.scale;
        const chunkMaxY = chunkMinY + CHUNK_SIZE * this.scale;
        if (chunkMaxX < 0 || chunkMinX > this.size ||
            chunkMaxY < 0 || chunkMinY > this.size) return;

        for (let ty = 0; ty < TILES_PER_CHUNK; ty++) {
            for (let tx = 0; tx < TILES_PER_CHUNK; tx++) {
                const t     = data.getTile(tx, ty);
                const color = MINIMAP_COLOR[t];
                if (!color) continue;

                const mx = chunkMinX + tx * tileMapPx;
                const my = chunkMinY + ty * tileMapPx;
                if (mx > this.size || my > this.size || mx + tileMapPx < 0 || my + tileMapPx < 0) continue;

                mCtx.fillStyle = color;
                mCtx.fillRect(Math.round(mx), Math.round(my),
                              Math.ceil(tileMapPx), Math.ceil(tileMapPx));
            }
        }
    }
}
