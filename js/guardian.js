/**
 * Guardian Class
 * Main character with 6 legs using reactive procedural stepping.
 */

class Guardian {
  constructor(x, y) {
    this.position = { x, y };
    this.rotation = 0;          // body / legs rotation (keyboard-driven)
    this.headRotation = 0;      // head / laser rotation (mouse-driven)
    this.bodyRadius = 16;       // physics + legs radius (armour ring)
    this.headRadius = 10;       // visual head radius

    // Movement state
    this.velocity = { x: 0, y: 0 };
    this._knockbackVx = 0;
    this._knockbackVy = 0;
    this.maxSpeed = 122;
    this.rotationSpeed = Math.PI * 0.5;
    
    this.isWalking = false;

    // Idle breathing
    this.breathTime = 0;
    this.breathAmplitude = 1.5;
    this.breathFrequency = 0.6;
    this.breathOffset = { x: 0, y: 0 };
    
    // 6 legs + coordinator
    this.legs = [];
    this.initializeLegs();
    this.legCoordinator = new LegCoordinator(this);
    
    // Initialize planted positions now that legs exist
    for (const leg of this.legs) {
      leg.initPlantedPos(this.position, this.rotation);
    }

    // Health (head HP — only reachable once armour is broken)
    this.maxHp = 100;
    this.hp = this.maxHp;
    this.dead = false;

    // Armour ring
    this.armorMax = 100;
    this.armorHp = this.armorMax;
    this.armorBroken = false;

    // Regeneration — starts 5s after last damage hit
    this.regenDelay    = 5.0;   // seconds before regen kicks in
    this.hpRegenRate   = 8;     // HP per second
    this.armorRegenRate = 4;    // armour HP per second (slower)
    this._regenTimer   = 0;     // counts up while not being hit

    // Laser
    this.isFiring = false;
    this.laserLength = 2000;
    this.laserHitDist = this.laserLength;

    // Battery
    this.batteryMax = 0.6;
    this.battery = this.batteryMax;
    this.rechargeTime = 0.15;
    this.batteryDepleted = false;

    // Charge-up wind before firing
    this.isCharging     = false;
    this.chargeTimer    = 0;
    this.chargeMax      = 0.35;   // seconds of wind-up before laser fires
    this._chargeOrbs    = [];     // whirlpool particles
    this._chargeTrail   = [];     // trail puffs behind each orb
    this._chargeStarted = false;  // have we spawned the orb set yet
    this._haloTimer      = 0;      // countdown for the burst halo on fire

    // Set externally after construction
    this.world   = null;
    this.physics = null;
  }

  /**
   * Apply incoming laser damage with armour logic.
   * @param {number} dmgPerSec  raw damage per second
   * @param {number} dt         frame delta time
   * @param {boolean} fromSelf  true when the OWNER of this guardian fired (no armour damage)
   */
  applyDamage(dmgPerSec, dt, fromSelf = false) {
    const raw = dmgPerSec * dt;
    if (!this.armorBroken && !fromSelf) {
      // Armour absorbs ALL damage until it breaks (ablative shield)
      this.armorHp = Math.max(0, this.armorHp - raw);
      if (this.armorHp <= 0) this.armorBroken = true;
    } else {
      // No armour (broken or self-fire) — full damage to HP
      this.hp = Math.max(0, this.hp - raw);
    }
    // Reset regen cooldown whenever damage is taken
    this._regenTimer = 0;
  }

  applyKnockback(dirX, dirY, force = 160) {
    this._knockbackVx += dirX * force;
    this._knockbackVy += dirY * force;
  }
  
  initializeLegs() {
    const legCount = 6;
    const angleStep = (Math.PI * 2) / legCount;
    
    const halfStep = angleStep / 2; // offset so forward direction falls between two legs
    for (let i = 0; i < legCount; i++) {
      const angle = angleStep * i + halfStep;
      this.legs.push(new Leg(this.bodyRadius, angle, i));
    }
  }
  
  update(dt, moveX, moveY, testMode = false, mousePos = null) {
    // Regen — tick up and heal once cooldown expires
    if (!this.dead && (this.hp < this.maxHp || (this.armorBroken || this.armorHp < this.armorMax))) {
      this._regenTimer += dt;
      if (this._regenTimer >= this.regenDelay) {
        this.hp = Math.min(this.maxHp, this.hp + this.hpRegenRate * dt);
        if (this.armorBroken) {
          // Rebuild armour HP fully then un-break it
          this.armorHp = Math.min(this.armorMax, this.armorHp + this.armorRegenRate * dt);
          if (this.armorHp >= this.armorMax) {
            this.armorHp = this.armorMax;
            this.armorBroken = false;
          }
        } else if (this.armorHp < this.armorMax) {
          this.armorHp = Math.min(this.armorMax, this.armorHp + this.armorRegenRate * dt);
        }
      }
    }

    if (!testMode) {
      this.updateMovement(dt, moveX, moveY);
      this.legCoordinator.update(dt);
    }

    // Head always tracks the mouse (in world space)
    if (mousePos) {
      this.headRotation = Math.atan2(
        mousePos.y - (this.position.y + this.breathOffset.y),
        mousePos.x - (this.position.x + this.breathOffset.x)
      );
    } else {
      // No mouse — head follows body rotation
      this.headRotation = this.rotation;
    }

    this._updateBreathing(dt, testMode);
    this.updateLegs(dt, testMode, mousePos);
  }

  _updateBreathing(dt, testMode = false) {
    this.breathTime += dt;
    if (!this.isWalking && !testMode) {
      const sway = this.breathAmplitude * Math.sin(2 * Math.PI * this.breathFrequency * this.breathTime);
      this.breathOffset = {
        x: sway * Math.cos(this.rotation + Math.PI / 2),
        y: sway * Math.sin(this.rotation + Math.PI / 2)
      };
    } else {
      this.breathOffset = { x: 0, y: 0 };
    }
  }
  
  updateMovement(dt, moveX, moveY) {
    // Apply and decay knockback
    if (this._knockbackVx !== 0 || this._knockbackVy !== 0) {
      this.position.x += this._knockbackVx * dt;
      this.position.y += this._knockbackVy * dt;
      const decay = Math.pow(0.02, dt);
      this._knockbackVx *= decay;
      this._knockbackVy *= decay;
      if (Math.abs(this._knockbackVx) < 1 && Math.abs(this._knockbackVy) < 1) {
        this._knockbackVx = 0;
        this._knockbackVy = 0;
      }
    }

    if (moveX !== 0 && !this.isFiring) {
      this.rotation += moveX * this.rotationSpeed * dt;
    }
    
    let moveSpeed = 0;
    if (moveY < 0) moveSpeed = this.maxSpeed;
    if (moveY > 0) moveSpeed = -this.maxSpeed * 0.5;
    
    this.velocity.x = Math.cos(this.rotation) * moveSpeed;
    this.velocity.y = Math.sin(this.rotation) * moveSpeed;

    if (moveSpeed !== 0 && this.physics) {
      // Trial the candidate position before committing
      const candX = this.position.x + this.velocity.x * dt;
      const candY = this.position.y + this.velocity.y * dt;

      // 1. Check body circle vs walls
      const bodyCheck = this.physics.resolveCircle(candX, candY, this.bodyRadius, Layer.WALL);

      // 2. Reject move if any planted foot is inside a wall
      let blocked = false;
      // Block movement into water tiles
      if (this.world && this.world.isCircleOnWater(bodyCheck.x, bodyCheck.y, this.bodyRadius)) {
        blocked = true;
      }
      const footR = 8;
      for (const leg of this.legs) {
        if (leg.stepping) continue;
        if (this.physics.isOccupied(leg.plantedPos.x, leg.plantedPos.y, footR, Layer.WALL)) {
          blocked = true;
          break;
        }
      }

      // Check that the resolved body position didn't move too far from candidate
      // (meaning there was a significant collision push)
      const pushDist = Math.sqrt(
        (bodyCheck.x - candX) ** 2 + (bodyCheck.y - candY) ** 2
      );
      if (pushDist > 2) {
        blocked = true;
      }

      if (!blocked) {
        this.position.x = bodyCheck.x;
        this.position.y = bodyCheck.y;
      }
    } else if (moveSpeed !== 0 && this.world) {
      // Fallback: legacy world path (only reached if physics not set)
      const candX = this.position.x + this.velocity.x * dt;
      const candY = this.position.y + this.velocity.y * dt;
      const bodyCheck = this.world.resolveCollision({ x: candX, y: candY }, this.bodyRadius);
      this.position.x = bodyCheck.x;
      this.position.y = bodyCheck.y;
    }
    
    this.isWalking = moveSpeed !== 0;
  }

  /**
   * Push guardian body out of brick walls (body circle only).
   */
  resolveWallCollision() {
    if (this.physics) {
      const corrected = this.physics.resolveCircle(
        this.position.x, this.position.y, this.bodyRadius, Layer.WALL
      );
      this.position.x = corrected.x;
      this.position.y = corrected.y;
    } else if (this.world) {
      const corrected = this.world.resolveCollision(this.position, this.bodyRadius);
      this.position.x = corrected.x;
      this.position.y = corrected.y;
    }
  }
  
  updateLegs(dt, testMode = false, mousePos = null) {
    // Apply breath offset to the effective body position for IK
    const effPos = {
      x: this.position.x + this.breathOffset.x,
      y: this.position.y + this.breathOffset.y
    };

    if (testMode) {
      this.legs[0]._world = this.world;
      this.legs[0]._physics = this.physics;
      this.legs[0].update(dt, effPos, this.rotation, testMode, mousePos);
      return;
    }
    
    for (const leg of this.legs) {
      leg._world = this.world;
      leg._physics = this.physics;
      leg.update(dt, effPos, this.rotation, false, null);
    }
  }

  debugStepAdvance(direction) {
    const moveDist = this.legCoordinator.stepThreshold * (-direction);
    this.legCoordinator.debugAdvance(moveDist);
  }

  /** Spawn and update whirlpool charge orbs. Call every frame from game loop. */
  updateChargeEffect(dt) {
    if (this.isCharging) {
      // Spawn the full set of orbs ONCE at the very start of the charge
      if (!this._chargeStarted) {
        this._chargeStarted = true;
        const count = 3 + Math.floor(Math.random() * 3); // 3-5 orbs
        for (let i = 0; i < count; i++) {
          const r0 = 22 + Math.random() * 16; // 22-38px from eye centre
          this._chargeOrbs.push({
            angle:       (i / count) * Math.PI * 2 + Math.random() * 0.8,
            r:           r0,
            angularVel:  6 + Math.random() * 5,
            inwardSpeed: r0 / this.chargeMax, // arrives exactly when charge completes
            size:        5 + Math.random() * 4, // 5-9px — much bigger
          });
        }
      }
    } else {
      this._chargeStarted = false;
      if (!this.isFiring) {
        // Cancelled — clear instantly
        this._chargeOrbs.length = 0;
        this._chargeTrail.length = 0;
        return;
      }
    }
    // Advance existing orbs inward and spawn trail behind each
    const eyeLocalX = this.headRadius * 0.55;
    for (let i = this._chargeOrbs.length - 1; i >= 0; i--) {
      const orb = this._chargeOrbs[i];
      orb.angle -= orb.angularVel * dt;
      orb.r      = Math.max(0, orb.r - orb.inwardSpeed * dt);
      // Trail puffs at current position (head-local coords) — 3 per frame
      if (orb.r > 1) {
        for (let t = 0; t < 8; t++) {
          this._chargeTrail.push({
            x:       eyeLocalX + Math.cos(orb.angle) * orb.r + (Math.random() - 0.5) * 2,
            y:       Math.sin(orb.angle) * orb.r + (Math.random() - 0.5) * 2,
            life:    0.10 + Math.random() * 0.08,
            maxLife: 0.18,
            size:    orb.size * (0.55 + Math.random() * 0.35),
          });
        }
      }
      if (orb.r < 0.5) this._chargeOrbs.splice(i, 1);
    }
    // Decay trail puffs
    for (let i = this._chargeTrail.length - 1; i >= 0; i--) {
      this._chargeTrail[i].life -= dt;
      if (this._chargeTrail[i].life <= 0) this._chargeTrail.splice(i, 1);
    }
    // Tick halo
    if (this._haloTimer > 0) this._haloTimer = Math.max(0, this._haloTimer - dt);
  }
  
  /**
   * Get laser ray origin and direction in world space.
   * Uses headRotation so the laser always points where the mouse aims.
   */
  getLaserRay() {
    const effPos = {
      x: this.position.x + this.breathOffset.x,
      y: this.position.y + this.breathOffset.y
    };
    const localEyeX = this.headRadius * 0.6;
    const eyeWorldX = effPos.x + Math.cos(this.headRotation) * localEyeX;
    const eyeWorldY = effPos.y + Math.sin(this.headRotation) * localEyeX;
    return {
      ox: eyeWorldX, oy: eyeWorldY,
      dx: Math.cos(this.headRotation), dy: Math.sin(this.headRotation)
    };
  }

  render(ctx, debugMode = false, testMode = false) {
    const effPos = {
      x: this.position.x + this.breathOffset.x,
      y: this.position.y + this.breathOffset.y
    };

    // ── Legs (behind everything) ──────────────────────────────────────────────
    if (testMode) {
      this.legs[0].render(ctx, effPos, this.rotation, debugMode);
    } else {
      for (const leg of this.legs) {
        leg.render(ctx, effPos, this.rotation, debugMode);
      }
    }

    // ── Armour ring ───────────────────────────────────────────────────────────
    ctx.save();
    ctx.translate(effPos.x, effPos.y);

    const armorRatio = this.armorHp / this.armorMax;
    if (this.armorBroken) {
      // Cracked/broken armour — dark grey fragments hinted by dashed arc
      ctx.strokeStyle = 'rgba(80,80,80,0.5)';
      ctx.lineWidth = 4;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, this.headRadius + 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      // Intact armour — segmented hex-plate ring
      const plateCount = 8;
      const innerR = this.headRadius + 1;
      const outerR = this.headRadius + 7;
      const gap = 0.18; // radians gap between plates
      const armorColor = armorRatio > 0.5
        ? `hsl(${180 + armorRatio * 40}, 60%, ${25 + armorRatio * 15}%)`
        : `hsl(${armorRatio * 30}, 70%, 25%)`;

      for (let i = 0; i < plateCount; i++) {
        const a0 = (i / plateCount) * Math.PI * 2 + gap / 2;
        const a1 = ((i + 1) / plateCount) * Math.PI * 2 - gap / 2;
        ctx.beginPath();
        ctx.arc(0, 0, outerR, a0, a1);
        ctx.arc(0, 0, innerR, a1, a0, true);
        ctx.closePath();
        ctx.fillStyle = armorColor;
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.lineWidth = 1;
        ctx.stroke();
        // Highlight sliver on each plate
        ctx.beginPath();
        const midA = (a0 + a1) / 2;
        ctx.arc(0, 0, outerR - 1.5, midA - 0.06, midA + 0.06);
        ctx.strokeStyle = 'rgba(255,255,255,0.18)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Glow when armour is low
      if (armorRatio < 0.3) {
        const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.008);
        ctx.strokeStyle = `rgba(255,${80 + pulse * 80},0,${0.3 + pulse * 0.3})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, outerR, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.restore();

    // ── Fire-start halo burst ─────────────────────────────────────────────────
    if (this._haloTimer > 0) {
      const haloMax = 0.22;
      const haloP   = this._haloTimer / haloMax;   // 1 → 0
      const haloR   = 18 + (1 - haloP) * 55;      // expands outward
      const haloA   = haloP * 0.9;
      ctx.save();
      ctx.translate(effPos.x, effPos.y);
      const hg = ctx.createRadialGradient(0, 0, haloR * 0.3, 0, 0, haloR);
      hg.addColorStop(0,   `rgba(180,235,255,${haloA * 0.6})`);
      hg.addColorStop(0.5, `rgba(80,190,255,${haloA * 0.5})`);
      hg.addColorStop(1,   'rgba(40,140,255,0)');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(0, 0, haloR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(200,240,255,${haloA * 0.7})`;
      ctx.lineWidth   = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, haloR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // ── Body direction arrow (shows keyboard-facing direction) ────────────────
    ctx.save();
    ctx.translate(effPos.x, effPos.y);
    ctx.rotate(this.rotation);
    // Small arrow just outside the armour ring
    const arrowBase = this.headRadius + 10;
    const arrowTip  = arrowBase + 7;
    const arrowWing = 3.5;
    ctx.beginPath();
    ctx.moveTo(arrowTip, 0);                      // tip
    ctx.lineTo(arrowBase + 1, -arrowWing);        // left wing
    ctx.lineTo(arrowBase + 3,  0);                // notch
    ctx.lineTo(arrowBase + 1,  arrowWing);        // right wing
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fill();
    ctx.restore();

    // ── Head (separate rotation — follows mouse) ──────────────────────────────
    ctx.save();
    ctx.translate(effPos.x, effPos.y);
    ctx.rotate(this.headRotation);

    // Head body
    ctx.fillStyle = '#2c3e50';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, this.headRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Charge whirlpool orbs (drawn before eye so eye is on top)
    if (this._chargeOrbs.length > 0 || this._chargeTrail.length > 0) {
      const eyeX2   = this.headRadius * 0.55;
      const progress = Math.min(1, this.chargeTimer / this.chargeMax);

      // Trail dots first (underneath orbs) — crisp, small solid circles
      for (const tp of this._chargeTrail) {
        const a = (tp.life / tp.maxLife) * 0.85;
        ctx.globalAlpha = a;
        ctx.fillStyle = `rgba(180,230,255,1)`;
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, tp.size * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }

      // Main orbs on top
      for (const orb of this._chargeOrbs) {
        const ox     = eyeX2 + Math.cos(orb.angle) * orb.r;
        const oy     = Math.sin(orb.angle) * orb.r;
        const fadeIn = Math.min(1, orb.r / 10);
        const alpha  = fadeIn * (0.55 + progress * 0.45);
        const t      = 1 - orb.r / 85;
        // Orb glow halo
        const og = ctx.createRadialGradient(ox, oy, 0, ox, oy, orb.size * 2.2);
        og.addColorStop(0,   `hsla(${196 + t * 18}, 100%, ${75 + t * 22}%, ${alpha})`);
        og.addColorStop(0.5, `hsla(${196 + t * 18}, 100%, 65%, ${alpha * 0.5})`);
        og.addColorStop(1,   'rgba(80,180,255,0)');
        ctx.globalAlpha = 1;
        ctx.fillStyle   = og;
        ctx.beginPath();
        ctx.arc(ox, oy, orb.size * 2.2, 0, Math.PI * 2);
        ctx.fill();
        // Bright core
        ctx.globalAlpha = alpha;
        ctx.fillStyle   = `hsl(${196 + t * 18}, 100%, ${78 + t * 20}%)`;
        ctx.beginPath();
        ctx.arc(ox, oy, orb.size * (1 - t * 0.3), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // Eye / laser mount
    const eyeX = this.headRadius * 0.55;
    if (this.isFiring) {
      // Full-charge white-blue orb eye while firing
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.025);
      const gGrad = ctx.createRadialGradient(eyeX, 0, 0, eyeX, 0, 26);
      gGrad.addColorStop(0,   `rgba(210,245,255,${0.7 + pulse * 0.3})`);
      gGrad.addColorStop(0.35, `rgba(80,200,255,${0.45 + pulse * 0.2})`);
      gGrad.addColorStop(1,   'rgba(20,120,255,0)');
      ctx.fillStyle = gGrad;
      ctx.beginPath();
      ctx.arc(eyeX, 0, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `hsl(200, 100%, ${80 + pulse * 18}%)`;
      ctx.beginPath();
      ctx.arc(eyeX, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(240,252,255,${0.8 + pulse * 0.2})`;
      ctx.beginPath();
      ctx.arc(eyeX, 0, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (this.isCharging) {
      // Eye builds up — grows and brightens toward white-blue
      const progress = this.chargeTimer / this.chargeMax;
      const pulse    = 0.5 + 0.5 * Math.sin(performance.now() * 0.02 * (1 + progress * 5));
      const glowR    = 9 + progress * 16;
      // Outer aura glow
      const gGrad = ctx.createRadialGradient(eyeX, 0, 0, eyeX, 0, glowR * 2);
      gGrad.addColorStop(0,   `rgba(140,230,255,${0.55 + pulse * 0.3})`);
      gGrad.addColorStop(0.4, `rgba(60,180,255,${0.2 + progress * 0.35})`);
      gGrad.addColorStop(1,   'rgba(20,120,255,0)');
      ctx.fillStyle = gGrad;
      ctx.beginPath();
      ctx.arc(eyeX, 0, glowR * 2, 0, Math.PI * 2);
      ctx.fill();
      // Eye core, brightens from blue to near-white
      ctx.fillStyle = `hsl(200, 100%, ${52 + progress * 38}%)`;
      ctx.beginPath();
      ctx.arc(eyeX, 0, 7 + progress * 4, 0, Math.PI * 2);
      ctx.fill();
      // Bright centre spot
      ctx.fillStyle = `rgba(210,245,255,${0.5 + pulse * 0.5})`;
      ctx.beginPath();
      ctx.arc(eyeX, 0, 2.5 + progress * 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#3498db';
      ctx.beginPath();
      ctx.arc(eyeX, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.arc(eyeX, 0, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Laser beam
    if (this.isFiring) {
      const eyeY = 0;
      const beamLen = this.laserHitDist;

      const glowGrad = ctx.createRadialGradient(eyeX, eyeY, 1, eyeX, eyeY, 19);
      glowGrad.addColorStop(0, 'rgba(200, 230, 255, 0.8)');
      glowGrad.addColorStop(0.3, 'rgba(120, 190, 255, 0.4)');
      glowGrad.addColorStop(1, 'rgba(80, 160, 255, 0)');
      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, 19, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(100, 180, 255, 0.15)';
      ctx.lineWidth = 20;
      ctx.beginPath();
      ctx.moveTo(eyeX, eyeY);
      ctx.lineTo(eyeX + beamLen, eyeY);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(150, 210, 255, 0.3)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(eyeX, eyeY);
      ctx.lineTo(eyeX + beamLen, eyeY);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(220, 240, 255, 0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(eyeX, eyeY);
      ctx.lineTo(eyeX + beamLen, eyeY);
      ctx.stroke();

      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(eyeX, eyeY);
      ctx.lineTo(eyeX + beamLen, eyeY);
      ctx.stroke();

      if (this.laserHitDist < this.laserLength) {
        const impactGrad = ctx.createRadialGradient(eyeX + beamLen, eyeY, 0, eyeX + beamLen, eyeY, 11);
        impactGrad.addColorStop(0, 'rgba(255, 200, 100, 0.9)');
        impactGrad.addColorStop(0.4, 'rgba(255, 120, 40, 0.5)');
        impactGrad.addColorStop(1, 'rgba(255, 80, 20, 0)');
        ctx.fillStyle = impactGrad;
        ctx.beginPath();
        ctx.arc(eyeX + beamLen, eyeY, 11, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }
}
