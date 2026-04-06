    /**
 * main.js - Game initialization and main loop
 */

class Game {
    constructor() {
        this.canvas = document.getElementById('gameCanvas');
        this.ctx = this.canvas.getContext('2d');
        
        // Game state
        this.isRunning = false;
        this.lastTime = 0;
        this.deltaTime = 0;
        
        // FPS tracking
        this.fps = 60;
        this.frameCount = 0;
        this.fpsUpdateTime = 0;
        
        // Debug options
        this.debugMode = false;
        this.testMode = false;
        this.stepDebugMode = false;
        
        // Game objects
        this.guardian = null;
        this.input = null;
        this.camera  = null;
        this.chunkManager = null;
        this.minimap = null;
        
        // Canvas dimensions
        this.width = 0;
        this.height = 0;

        // Respawn
        this._enemyRespawnTimers = [];
        this._prevFirePressed = false;

        // Low-HP damage pulse
        this._damagePulseTimer = 0;
        
        this.init();
    }
    
    init() {
        console.log('Initializing game...');
        
        // Load saved state from localStorage
        this.loadState();
        
        // Set up canvas size
        this.resize();
        window.addEventListener('resize', () => this.resize());
        
        // Initialize input system
        this.input = new InputHandler(this.canvas);
        
        // Sync input handler state with loaded state
        this.input.setKeyState('debug', this.debugMode);
        this.input.setKeyState('testMode', this.testMode);
        this.input.setKeyState('stepDebug', this.stepDebugMode);
        
        // Listen for debug toggle
        this.input.on('debugToggle', (newState) => {
            this.debugMode = newState;
            this.saveState();
            console.log(`Debug mode: ${this.debugMode ? 'ON' : 'OFF'}`);
        });
        
        // Listen for test mode toggle
        this.input.on('testModeToggle', (newState) => {
            this.testMode = newState;
            this.saveState();
            console.log(`Test mode: ${this.testMode ? 'ON' : 'OFF'}`);
        });
        
        // Listen for step debug toggle
        this.input.on('stepDebugToggle', (newState) => {
            this.stepDebugMode = newState;
            if (!newState && this.guardian) {
                for (const leg of this.guardian.legs) {
                    if (leg.stepping) {
                        leg.stepping = false;
                        leg.isLifted = false;
                        leg.stepLift = 0;
                        leg.plantedPos = { x: leg.stepEnd.x, y: leg.stepEnd.y };
                    }
                }
            }
            this.saveState();
            console.log(`Step debug mode: ${this.stepDebugMode ? 'ON' : 'OFF'}`);
        });
        
        // Listen for step advance (arrow press in step debug mode)
        this.input.on('stepAdvance', (direction) => {
            if (this.stepDebugMode) {
                this.guardian.debugStepAdvance(direction);
            }
        });
        
        // Create camera (world-space viewport)
        this.camera = new Camera(this.width, this.height);

        // Create physics engine
        this.physics = new PhysicsWorld();

        // Create world (chunk-based — no fixed size)
        this.world = new World(this.physics);

        // Determine the spawn point (centre of first BSP room in chunk 0,0)
        // so the player always starts inside an open room, not inside a wall.
        const _tempGen  = new ChunkGenerator();
        const spawnPt   = _tempGen.getSpawnPoint(0, 0);

        this.guardian = new Guardian(spawnPt.x, spawnPt.y);
        this.camera.x = spawnPt.x;
        this.camera.y = spawnPt.y;

        // Register guardian and enemy as circle bodies
        this._guardianBody = this.physics.addCircle(
            this.guardian,
            () => this.guardian.position,
            () => this.guardian.bodyRadius,
            Layer.PLAYER
        );

        // Give guardian references so its subsystems can query physics
        this.guardian.world   = this.world;
        this.guardian.physics = this.physics;

        // Spawn enemy camp at the campfire in chunk (0,0)
        const campPos = _tempGen.getCampfirePosition(0, 0);
        const campConfigs = [
            { role: 'watcher',   dx:  35, dy:  35 },
            { role: 'patroller', dx: 130, dy:   0 },
        ];
        this.enemies = [];
        this._enemyBodies = [];
        for (const cfg of campConfigs) {
            const e = new GuardianEnemy(campPos.x + cfg.dx, campPos.y + cfg.dy);
            e.role    = cfg.role;
            e.campPos = campPos;
            if (cfg.role === 'patroller') e.orbitAngle = Math.atan2(cfg.dy, cfg.dx);
            if (cfg.role === 'watcher') {
                // Store fixed anchor offset so the turret stays locked in place
                e._watchAnchorDx = cfg.dx;
                e._watchAnchorDy = cfg.dy;
            }
            // Face away from the player spawn
            e.rotation = Math.atan2(
                (campPos.y + cfg.dy) - spawnPt.y,
                (campPos.x + cfg.dx) - spawnPt.x
            );
            e.wanderAngle = e.rotation;
            for (const leg of e.legs) leg.initPlantedPos(e.position, e.rotation);
            const body = this.physics.addCircle(e, () => e.position, () => e.bodyRadius, Layer.ENEMY);
            e.world   = this.world;
            e.physics = this.physics;
            this.enemies.push(e);
            this._enemyBodies.push(body);
            this._enemyRespawnTimers.push(0);
        }
        // Wire up squad communication
        if (this.enemies.length === 2) {
            this.enemies[0].squadmates = [this.enemies[1]];
            this.enemies[1].squadmates = [this.enemies[0]];
        }

        // Create chunk manager — generates + loads world chunks around the player
        this.chunkManager = new ChunkManager(this.world, this.physics);

        // Initial chunk load so first frame has terrain
        this.chunkManager.update(this.guardian.position);

        // Minimap overlay
        this.minimap = new Minimap();

        // M key toggles minimap
        window.addEventListener('keydown', (e) => {
            if (e.code === 'KeyM' && !e.repeat) this.minimap.toggle();
        });
        
        console.log('Game initialized successfully!');
        this.start();
    }
    
    loadState() {
        // Load debug and test mode states from localStorage
        const savedDebugMode = localStorage.getItem('guardian_debugMode');
        const savedTestMode = localStorage.getItem('guardian_testMode');
        
        if (savedDebugMode !== null) {
            this.debugMode = savedDebugMode === 'true';
        }
        if (savedTestMode !== null) {
            this.testMode = savedTestMode === 'true';
        }
        
        const savedStepDebugMode = localStorage.getItem('guardian_stepDebugMode');
        if (savedStepDebugMode !== null) {
            this.stepDebugMode = savedStepDebugMode === 'true';
        }
        
        console.log(`Loaded state - Debug: ${this.debugMode}, Test: ${this.testMode}, StepDebug: ${this.stepDebugMode}`);
    }
    
    saveState() {
        localStorage.setItem('guardian_debugMode', this.debugMode.toString());
        localStorage.setItem('guardian_testMode', this.testMode.toString());
        localStorage.setItem('guardian_stepDebugMode', this.stepDebugMode.toString());
    }
    
    resize() {
        const margin = 10;
        const dw = document.documentElement.clientWidth;
        const dh = document.documentElement.clientHeight;
        const w = dw - margin * 2;
        const h = dh - margin * 2;

        this.canvas.width = w;
        this.canvas.height = h;
        this.canvas.style.width = w + 'px';
        this.canvas.style.height = h + 'px';

        this.width = w;
        this.height = h;

        if (this.camera) this.camera.resize(w, h);

        // Post-resize check
        const rect = this.canvas.getBoundingClientRect();
        console.log('resize AFTER:', {
            'viewport': dw + 'x' + dh,
            'canvas CSS': w + 'x' + h,
            'canvas rect': Math.round(rect.left) + ',' + Math.round(rect.top) + ' → ' + Math.round(rect.right) + ',' + Math.round(rect.bottom),
            'right gap': dw - rect.right,
            'bottom gap': dh - rect.bottom,
            'body.scrollW': document.body.scrollWidth,
            'body.scrollH': document.body.scrollHeight,
            'body.offsetW': document.body.offsetWidth,
            'overflowX?': document.body.scrollWidth > dw,
            'overflowY?': document.body.scrollHeight > dh,
            'all children': Array.from(document.body.children).map(el => el.tagName + '#' + el.id + ' offW=' + el.offsetWidth),
        });
    }
    
    start() {
        if (this.isRunning) return;
        
        this.isRunning = true;
        this.lastTime = performance.now();
        this.gameLoop(this.lastTime);
        
        console.log('Game started!');
    }
    
    stop() {
        this.isRunning = false;
        console.log('Game stopped.');
    }
    
    gameLoop(currentTime) {
        if (!this.isRunning) return;
        
        // Calculate delta time in seconds
        this.deltaTime = (currentTime - this.lastTime) / 1000;
        this.lastTime = currentTime;
        
        // Cap delta time to prevent large jumps
        this.deltaTime = Math.min(this.deltaTime, 0.1);
        
        // Update FPS counter
        this.updateFPS(currentTime);
        
        // Update game state
        this.update(this.deltaTime);
        
        // Render frame
        this.render();
        
        // Continue loop
        requestAnimationFrame((time) => this.gameLoop(time));
    }
    
    updateFPS(currentTime) {
        this.frameCount++;
        
        // Update FPS every 500ms
        if (currentTime - this.fpsUpdateTime >= 500) {
            this.fps = Math.round((this.frameCount * 1000) / (currentTime - this.fpsUpdateTime));
            this.frameCount = 0;
            this.fpsUpdateTime = currentTime;
        }
    }
    
    update(dt) {
        // Step debug mode: freeze gait, allow rotation, run IK only
        if (this.stepDebugMode) {
            const moveX = this.input.getAxis('horizontal');
            if (moveX !== 0) {
                this.guardian.rotation += moveX * this.guardian.rotationSpeed * dt;
            }
            this.guardian.updateLegs(dt, false, null);
            return;
        }
        
        // Get input state
        const moveX = this.input.getAxis('horizontal');
        const moveY = this.input.getAxis('vertical');

        // --- Player respawn ---
        const firePressed = this.input.isPressed('fire');
        const fireJustPressed = firePressed && !this._prevFirePressed;
        this._prevFirePressed = firePressed;
        if (this.guardian.dead && fireJustPressed) {
            this.guardian.dead = false;
            this.guardian.hp = this.guardian.maxHp;
            this.guardian.armorHp = this.guardian.armorMax;
            this.guardian.armorBroken = false;
            this.guardian.battery = this.guardian.batteryMax;
            this.guardian.batteryDepleted = false;
            this.guardian.isFiring = false;
            this.guardian._regenTimer = 0;
            // Re-use the same spawn point for respawn (consistent starting room)
            const _sp = this.chunkManager._gen.getSpawnPoint(0, 0);
            this.guardian.position.x = _sp.x;
            this.guardian.position.y = _sp.y;
            // Snap camera to new spawn so there's no jarring pan
            this.camera.x = _sp.x;
            this.camera.y = _sp.y;
            this.guardian.velocity = { x: 0, y: 0 };
            this.guardian.rotation = 0;
            for (const leg of this.guardian.legs) {
                leg.initPlantedPos(this.guardian.position, this.guardian.rotation);
            }
        }

        // --- Enemy auto-respawn ---
        for (let ei = 0; ei < this.enemies.length; ei++) {
            const enemy = this.enemies[ei];
            if (enemy.dead) {
                this._enemyRespawnTimers[ei] += dt;
                if (this._enemyRespawnTimers[ei] >= 2.0) {
                    this._enemyRespawnTimers[ei] = 0;
                    enemy.dead = false;
                    enemy.hp = enemy.maxHp;
                    enemy.battery = enemy.batteryMax;
                    enemy.batteryDepleted = false;
                    enemy.isFiring = false;
                    enemy.isBeingHit = false;
                    enemy.pushForce = { x: 0, y: 0 };
                    enemy.state = 'patrol';
                    enemy.stateTimer = 0;
                    enemy.alerted = false;
                    enemy.wanderAngle = Math.random() * Math.PI * 2;
                    if (enemy.role === 'watcher' && enemy.campPos) {
                        // Snap back to exact anchor position
                        enemy.position.x = enemy.campPos.x + enemy._watchAnchorDx;
                        enemy.position.y = enemy.campPos.y + enemy._watchAnchorDy;
                    } else if (enemy.campPos) {
                        // Respawn back near the camp on the orbit ring
                        const _rOff = enemy.role === 'patroller' ? enemy.orbitRadius : 40;
                        const _rAng = Math.random() * Math.PI * 2;
                        enemy.position.x = enemy.campPos.x + Math.cos(_rAng) * _rOff;
                        enemy.position.y = enemy.campPos.y + Math.sin(_rAng) * _rOff;
                    } else {
                        const _angle = Math.random() * Math.PI * 2;
                        const _dist  = 300 + Math.random() * 300;
                        enemy.position.x = this.guardian.position.x + Math.cos(_angle) * _dist;
                        enemy.position.y = this.guardian.position.y + Math.sin(_angle) * _dist;
                    }
                    enemy.velocity = { x: 0, y: 0 };
                    // Face away from the player on respawn
                    enemy.rotation = Math.atan2(
                        enemy.position.y - this.guardian.position.y,
                        enemy.position.x - this.guardian.position.x
                    );
                    enemy.wanderAngle = enemy.rotation;
                    for (const leg of enemy.legs) leg.initPlantedPos(enemy.position, enemy.rotation);
                }
            } else {
                this._enemyRespawnTimers[ei] = 0;
            }
        }

        // Update camera
        this.camera.follow(this.guardian.position, dt);
        this.camera.update(dt);

        // Load / unload terrain chunks around the player
        this.chunkManager.update(this.guardian.position);

        // Update Guardian — always pass mouse so head tracks cursor
        // Charge-up logic: hold fire → wind-up 0.35s → then laser fires
        if (this.guardian.dead) {
            this.guardian.isFiring   = false;
            this.guardian.isCharging = false;
            this.guardian.chargeTimer = 0;
        } else {
            const wantFire = this.input.isPressed('fire');
            if (!wantFire) {
                // Button released — cancel everything
                this.guardian.isFiring    = false;
                this.guardian.isCharging  = false;
                this.guardian.chargeTimer = 0;
            } else if (this.guardian.batteryDepleted) {
                // Depleted — wait for recharge, can't charge up
                this.guardian.isCharging  = false;
                this.guardian.chargeTimer = 0;
            } else if (!this.guardian.isFiring) {
                // Build up the charge
                this.guardian.isCharging   = true;
                this.guardian.chargeTimer += dt;
                // Fire only once ALL orbs have reached the eye
                if (this.guardian.chargeTimer >= this.guardian.chargeMax &&
                    this.guardian._chargeOrbs.length === 0) {
                    this.guardian.isCharging  = false;
                    this.guardian.chargeTimer = 0;
                    this.guardian.isFiring    = true;
                    this.guardian._haloTimer  = 0.22; // trigger burst halo
                }
            }
            // If isFiring is already true, keep it (battery logic stops it)
        }
        this.guardian.updateChargeEffect(dt);
        {
            const screenMouse = this.input.getMousePosition();
            const mousePos = screenMouse
                ? this.camera.screenToWorld(screenMouse.x, screenMouse.y)
                : null;
            this.guardian.update(dt, moveX, moveY, this.testMode, mousePos);
        }

        // Wall collision
        this.guardian.resolveWallCollision();

        // Player battery
        if (this.guardian.isFiring && !this.guardian.dead) {
            this.guardian.battery -= dt;
            if (this.guardian.battery <= 0) {
                this.guardian.battery = 0;
                this.guardian.batteryDepleted = true;
                this.guardian.isFiring = false;
            }
        } else {
            // Recharge
            const rate = this.guardian.batteryMax / this.guardian.rechargeTime;
            this.guardian.battery = Math.min(this.guardian.batteryMax, this.guardian.battery + rate * dt);
            if (this.guardian.battery >= this.guardian.batteryMax) {
                this.guardian.batteryDepleted = false;
            }
        }
        // Block firing if depleted
        if (this.guardian.batteryDepleted) {
            this.guardian.isFiring = false;
        }

        // Laser vs bricks + enemies
        for (const e of this.enemies) e.isBeingHit = false;
        if (this.guardian.isFiring && !this.guardian.dead) {
            Sound.startPlayerLaser();
            // Recoil — push body opposite to laser direction
            const recoilDir = this.guardian.headRotation + Math.PI;
            this.guardian.applyKnockback(Math.cos(recoilDir), Math.sin(recoilDir), 0.5);
            const hit = this._resolveLaser(this.guardian, this._guardianBody);
            // Impact point: physics hit position, or the mouse cursor on open ground
            let impactX, impactY;
            if (hit) {
                impactX = hit.point.x;
                impactY = hit.point.y;
            } else {
                const sm = this.input.getMousePosition();
                const mp = sm ? this.camera.screenToWorld(sm.x, sm.y) : null;
                if (mp) {
                    impactX = mp.x;
                    impactY = mp.y;
                    // Shorten the rendered beam to the mouse position
                    const ray = this.guardian.getLaserRay();
                    const ddx = mp.x - ray.ox;
                    const ddy = mp.y - ray.oy;
                    this.guardian.laserHitDist = Math.sqrt(ddx * ddx + ddy * ddy);
                }
            }
            if (impactX !== undefined) {
                this.world.spawnGroundImpact(impactX, impactY);
            }
            if (hit) {
                if (hit.body.layer === Layer.WALL) {
                    hit.entity.applyLaserDamage(dt, this.world);
                } else {
                    hit.entity.isBeingHit = true;
                    hit.entity.hp = Math.max(0, hit.entity.hp - 120 * dt);
                }
            }
        } else {
            Sound.stopPlayerLaser();
        }

        // Check enemy deaths
        for (const enemy of this.enemies) {
            if (!enemy.dead && enemy.hp <= 0) {
                enemy.dead = true;
                enemy.isFiring = false;
                this.spawnDeathExplosion(enemy.position, ['#cc3333','#ff6633','#ffaa33','#5c1a1a','#ff4444','#ffdd66']);
                Sound.playExplosion();
            }
        }

        // Update world (particles)
        this.world.update(dt);

        // Update enemies
        let anyEnemyFiring = false;
        let anyEnemyAlert  = false;
        for (let ei = 0; ei < this.enemies.length; ei++) {
            const enemy = this.enemies[ei];
            if (!enemy.dead) {
                if (this.guardian.dead && enemy.state !== 'patrol') {
                    enemy.state = 'patrol';
                    enemy.stateTimer = 0;
                    enemy.alerted = false;
                    enemy.isFiring = false;
                    enemy.wanderAngle = enemy.rotation;
                }
                enemy.update(dt, this.guardian.dead ? null : this.guardian.position);
                enemy.resolveWallCollision();

                // Enemy laser
                if (enemy.isFiring) {
                    anyEnemyFiring = true;
                    const hit = this._resolveLaser(enemy, this._enemyBodies[ei]);
                    if (hit) {
                        if (hit.body.layer === Layer.WALL) {
                            hit.entity.applyLaserDamage(dt, this.world);
                        } else if (hit.entity === this.guardian) {
                            // Enemy hit player — apply armour logic (not self-fire)
                            this.guardian.applyDamage(50, dt, false);
                            // Knockback: push guardian away from the shooter
                            const kbDx = this.guardian.position.x - enemy.position.x;
                            const kbDy = this.guardian.position.y - enemy.position.y;
                            const kbLen = Math.sqrt(kbDx * kbDx + kbDy * kbDy) || 1;
                            this.guardian.applyKnockback(kbDx / kbLen, kbDy / kbLen, 0.4);
                        } else {
                            hit.entity.hp = Math.max(0, hit.entity.hp - 20 * dt);
                        }
                    }
                }

                if (enemy.state === 'prepare') anyEnemyAlert = true;
            }
        }
        if (anyEnemyFiring) { Sound.startEnemyLaser(); } else { Sound.stopEnemyLaser(); }

        // Low-HP fire pulses (≤30% health)
        if (!this.guardian.dead && this.guardian.hp > 0 &&
            this.guardian.hp / this.guardian.maxHp <= 0.30) {
            this._damagePulseTimer -= dt;
            if (this._damagePulseTimer <= 0) {
                // Random pulse interval 0.1–0.5s
                this._damagePulseTimer = 0.1 + Math.random() * 0.4;
                const px = this.guardian.position.x + (Math.random() - 0.5) * this.guardian.bodyRadius * 2;
                const py = this.guardian.position.y + (Math.random() - 0.5) * this.guardian.bodyRadius * 2;
                this.world.spawnGroundImpact(px, py);
            }
        } else {
            this._damagePulseTimer = 0;
        }

        // Check player death
        if (!this.guardian.dead && this.guardian.hp <= 0) {
            this.guardian.dead = true;
            this.guardian.isFiring = false;
            this.spawnDeathExplosion(this.guardian.position, ['#3498db','#2c3e50','#5dade2','#1a5276','#85c1e9','#ffdd66']);
            Sound.playExplosion();
            Sound.stopPlayerLaser();
            Sound.stopEnemyLaser();
            Sound.stopAlert();
        }

        // Alert siren
        // Alert siren removed
    }

    /**
     * Find the first thing hit by shooter's laser ray.
     * PURE — no side effects. Caller applies damage/effects.
     * Excludes the shooter's own body automatically.
     * Returns a RayHit {body, entity, dist, point} or null.
     */
    _resolveLaser(shooter, shooterBody) {
        const ray  = shooter.getLaserRay();
        // Exclude dead bodies: deactivate their physics body so castRay skips them
        this._guardianBody.active = !this.guardian.dead;
        for (let ei = 0; ei < this.enemies.length; ei++) {
            this._enemyBodies[ei].active = !this.enemies[ei].dead;
        }

        const hits = this.physics.castRay(
            ray.ox, ray.oy, ray.dx, ray.dy,
            shooter.laserLength,
            Layer.WALL | Layer.PLAYER | Layer.ENEMY,
            [shooterBody]
        );

        if (hits.length === 0) {
            shooter.laserHitDist = shooter.laserLength;
            return null;
        }

        const hit = hits[0];
        shooter.laserHitDist = hit.dist;
        return hit;
    }

    /** Spawn a large death explosion at position with given colors. */
    spawnDeathExplosion(pos, colors) {
        for (let i = 0; i < 40; i++) {
            const p = new Particle(pos.x, pos.y, colors[i % colors.length]);
            // Bigger, faster, longer-lived than brick particles
            const angle = Math.random() * Math.PI * 2;
            const speed = 120 + Math.random() * 350;
            p.vx = Math.cos(angle) * speed;
            p.vy = Math.sin(angle) * speed;
            p.life = 0.6 + Math.random() * 0.8;
            p.maxLife = p.life;
            p.size = 3 + Math.random() * 7;
            this.world.particles.push(p);
        }
    }

    renderHealthBars() {
        const ctx = this.ctx;
        const barW = 160;
        const barH = 14;
        const pad = 16;
        const y = pad;

        // Player bar — bottom-left of canvas
        const playerX = pad;
        this._drawBar(ctx, playerX, this.height - pad - barH, barW, barH,
            this.guardian.hp, this.guardian.maxHp, '#3498db', '#1a5276', 'HP');

        // Armour bar
        const armorColor = this.guardian.armorBroken ? '#666' : '#2ecc71';
        this._drawBar(ctx, playerX, this.height - pad - barH * 2 - 6, barW, barH,
            this.guardian.armorHp,
            this.guardian.armorMax, armorColor, '#1a4a2e',
            this.guardian.armorBroken ? 'ARMOR [BROKEN]' : 'ARMOR');

        // Player battery bar
        this._drawBar(ctx, playerX, this.height - pad - barH * 3 - 12, barW, barH,
            this.guardian.battery, this.guardian.batteryMax,
            this.guardian.batteryDepleted ? '#666' : '#f1c40f', '#5a4e1a', 'BATTERY');

        // Enemy bars — bottom-right, stacked per enemy
        for (let ei = 0; ei < this.enemies.length; ei++) {
            const e = this.enemies[ei];
            const stackOffset = ei * (barH * 2 + 10);
            const enemyX = this.width - pad - barW;
            const baseY  = this.height - pad - barH - stackOffset;
            this._drawBar(ctx, enemyX, baseY, barW, barH,
                e.hp, e.maxHp, '#cc3333', '#5c1a1a', ei === 0 ? 'ENEMY' : `ENEMY ${ei + 1}`);
            this._drawBar(ctx, enemyX, baseY - barH - 4, barW, barH,
                e.battery, e.batteryMax,
                e.batteryDepleted ? '#666' : '#f1c40f', '#5a4e1a', 'BATTERY');
        }
    }

    _drawBar(ctx, x, y, w, h, hp, maxHp, fgColor, bgColor, label) {
        const ratio = Math.max(0, hp / maxHp);

        // Background
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.beginPath();
        ctx.roundRect(x - 2, y - 2, w + 4, h + 4, 4);
        ctx.fill();

        // Empty bar
        ctx.fillStyle = bgColor;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 3);
        ctx.fill();

        // Filled bar
        if (ratio > 0) {
            // Flash red when low
            const low = ratio < 0.3;
            const flash = low && Math.sin(performance.now() * 0.01) > 0;
            ctx.fillStyle = flash ? '#ff6666' : fgColor;
            ctx.beginPath();
            ctx.roundRect(x, y, w * ratio, h, 3);
            ctx.fill();
        }

        // Border
        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 3);
        ctx.stroke();

        // Label
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.font = 'bold 10px Courier New';
        ctx.textBaseline = 'bottom';
        ctx.textAlign = 'left';
        ctx.fillText(label, x, y - 4);

        // HP text
        ctx.textAlign = 'right';
        ctx.fillText(Math.ceil(hp) + '/' + maxHp, x + w, y - 4);
    }
    
    render() {
        const ctx = this.ctx;

        // Clear canvas
        ctx.fillStyle = '#1a1a1a';
        ctx.fillRect(0, 0, this.width, this.height);

        // ── World-space pass (everything under the camera transform) ──────────
        this.camera.apply(ctx);

        // Debug grid (world-space)
        if (this.debugMode) this.drawGrid(ctx);

        // Terrain + bricks + scatter + particles
        this.world.render(ctx);

        // Entities
        if (!this.guardian.dead) this.guardian.render(ctx, this.debugMode, this.testMode);
        for (const e of this.enemies) {
            if (!e.dead) e.render(ctx, this.debugMode);
        }

        this.camera.restore(ctx);
        // ── Screen-space pass (HUD) ────────────────────────────────────────────

        // Health bars
        this.renderHealthBars();

        // Mini-map
        this.minimap.render(
            ctx, this.width, this.height,
            this.camera, this.chunkManager,
            this.guardian.position,
            this.enemies.find(e => !e.dead)?.position ?? null
        );

        // Respawn prompt
        if (this.guardian.dead) {
            ctx.save();
            ctx.font = 'bold 28px monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = 'rgba(255,255,255,0.8)';
            ctx.fillText('PRESS SPACE TO RESPAWN', this.width / 2, this.height / 2);
            ctx.restore();
        }

        // Mode indicators
        if (this.testMode)      this.drawTestModeIndicator();
        if (this.stepDebugMode) this.drawStepDebugIndicator();
        if (this.debugMode)     this.drawDebugOverlay();
    }
    
    drawGrid(ctx) {
        const gridSize = 50;
        const b = this.camera.viewBounds;
        const x0 = Math.floor(b.left  / gridSize) * gridSize;
        const y0 = Math.floor(b.top   / gridSize) * gridSize;
        ctx.strokeStyle = '#333';
        ctx.lineWidth = 1;
        for (let x = x0; x <= b.right;  x += gridSize) {
            ctx.beginPath(); ctx.moveTo(x, b.top); ctx.lineTo(x, b.bottom); ctx.stroke();
        }
        for (let y = y0; y <= b.bottom; y += gridSize) {
            ctx.beginPath(); ctx.moveTo(b.left, y); ctx.lineTo(b.right, y); ctx.stroke();
        }
        // Origin crosshair
        DebugRenderer.drawCrosshair(ctx, { x: 0, y: 0 }, 20, '#666');
    }
    
    drawTestModeIndicator() {
        this.ctx.save();
        this.ctx.fillStyle = 'rgba(255, 200, 0, 0.8)';
        this.ctx.font = 'bold 16px monospace';
        this.ctx.textAlign = 'center';
        this.ctx.fillText('TEST MODE - Click to set leg targets', this.width / 2, 30);
        
        // Draw mouse position
        const mousePos = this.input.getMousePosition();
        if (mousePos) {
            this.ctx.fillStyle = 'rgba(255, 200, 0, 0.5)';
            this.ctx.font = '12px monospace';
            this.ctx.fillText(
                `Mouse: (${Math.round(mousePos.x)}, ${Math.round(mousePos.y)})`,
                this.width / 2,
                50
            );
            
            // Draw crosshair at mouse position
            DebugRenderer.drawCrosshair(this.ctx, mousePos, 10, '#ffcc00');
        }
        this.ctx.restore();
    }
    
    drawStepDebugIndicator() {
        this.ctx.save();
        this.ctx.fillStyle = 'rgba(0, 200, 255, 0.8)';
        this.ctx.font = 'bold 16px monospace';
        this.ctx.textAlign = 'center';
        this.ctx.fillText('STEP DEBUG - Up/Down to advance | G to exit', this.width / 2, 30);
        
        const coord = this.guardian.legCoordinator;
        const groupName = coord.stepOrder ? 'Even (0,2,4)' : 'Odd (1,3,5)';
        const liftedCount = this.guardian.legs.filter(l => l.isLifted).length;
        this.ctx.font = '12px monospace';
        this.ctx.fillStyle = 'rgba(0, 200, 255, 0.6)';
        this.ctx.fillText(`Next group: ${groupName} | Lifted: ${liftedCount}`, this.width / 2, 50);
        this.ctx.restore();
    }
    
    drawDebugOverlay() {
        const padding = 10;
        const lineHeight = 16;
        let y = padding + lineHeight;
        
        this.ctx.save();
        this.ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
        this.ctx.fillRect(padding, padding, 250, 180);
        
        this.ctx.fillStyle = '#0f0';
        this.ctx.font = '12px monospace';
        this.ctx.textAlign = 'left';
        
        // FPS
        this.ctx.fillText(`FPS: ${this.fps}`, padding + 5, y);
        y += lineHeight;
        
        // Delta time
        this.ctx.fillText(`Delta: ${(this.deltaTime * 1000).toFixed(2)}ms`, padding + 5, y);
        y += lineHeight;
        
        // Guardian info
        this.ctx.fillText(`Guardian:`, padding + 5, y);
        y += lineHeight;
        this.ctx.fillText(`  Pos: (${Math.round(this.guardian.position.x)}, ${Math.round(this.guardian.position.y)})`, padding + 5, y);
        y += lineHeight;
        this.ctx.fillText(`  Vel: ${Vector2D.length(this.guardian.velocity).toFixed(2)}`, padding + 5, y);
        y += lineHeight;
        this.ctx.fillText(`  Walking: ${this.guardian.isWalking ? 'Yes' : 'No'}`, padding + 5, y);
        y += lineHeight;
        
        // IK stats from legs
        if (this.guardian.legs && this.guardian.legs.length > 0) {
            const leg = this.guardian.legs[0];
            if (leg.ikStats) {
                this.ctx.fillText(`IK (Leg 0):`, padding + 5, y);
                y += lineHeight;
                this.ctx.fillText(`  Iterations: ${leg.ikStats.iterations}`, padding + 5, y);
                y += lineHeight;
                this.ctx.fillText(`  Error: ${leg.ikStats.error.toFixed(3)}`, padding + 5, y);
                y += lineHeight;
            }
        }
        
        // Controls reminder
        this.ctx.fillStyle = '#888';
        this.ctx.fillText(`\` = Debug | T = Test | G = Step`, padding + 5, y + 5);
        
        this.ctx.restore();
    }
}

// Start the game when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    console.log('DOM loaded, creating game...');
    const game = new Game();
});
