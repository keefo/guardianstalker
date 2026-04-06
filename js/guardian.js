/**
 * Guardian Class
 * Main character with 6 legs using reactive procedural stepping.
 */

class Guardian {
  constructor(x, y) {
    this.position = { x, y };
    this.rotation = 0;
    this.bodyRadius = 16;
    
    // Movement state
    this.velocity = { x: 0, y: 0 };
    this.maxSpeed = 60;
    this.rotationSpeed = Math.PI * 0.5;
    
    this.isWalking = false;

    // Idle breathing
    this.breathTime = 0;
    this.breathAmplitude = 1.5;   // pixels of body sway
    this.breathFrequency = 0.6;  // cycles per second
    this.breathOffset = { x: 0, y: 0 };
    
    // 6 legs + coordinator
    this.legs = [];
    this.initializeLegs();
    this.legCoordinator = new LegCoordinator(this);
    
    // Initialize planted positions now that legs exist
    for (const leg of this.legs) {
      leg.initPlantedPos(this.position, this.rotation);
    }

    // Health
    this.maxHp = 100;
    this.hp = this.maxHp;
    this.dead = false;

    // Laser
    this.isFiring = false;
    this.laserLength = 2000;
    this.laserHitDist = this.laserLength; // effective beam length (clipped by wall hit)

    // Battery
    this.batteryMax = 1.0;   // seconds of laser
    this.battery = this.batteryMax;
    this.rechargeTime = 1.0; // seconds to fully recharge
    this.batteryDepleted = false; // true when drained to 0, must fully recharge

    // Set externally after construction
    this.world   = null;
    this.physics = null;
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
    if (!testMode) {
      this.updateMovement(dt, moveX, moveY);
      // Run the reactive leg coordinator (replaces old walkCycle timer)
      this.legCoordinator.update(dt);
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
  
  /**
   * Get laser ray origin and direction in world space.
   */
  getLaserRay() {
    const effPos = {
      x: this.position.x + this.breathOffset.x,
      y: this.position.y + this.breathOffset.y
    };
    const localEyeX = this.bodyRadius * 0.4;
    const eyeWorldX = effPos.x + Math.cos(this.rotation) * localEyeX;
    const eyeWorldY = effPos.y + Math.sin(this.rotation) * localEyeX;
    return {
      ox: eyeWorldX, oy: eyeWorldY,
      dx: Math.cos(this.rotation), dy: Math.sin(this.rotation)
    };
  }

  render(ctx, debugMode = false, testMode = false) {
    const effPos = {
      x: this.position.x + this.breathOffset.x,
      y: this.position.y + this.breathOffset.y
    };

    // Legs first (behind body)
    if (testMode) {
      this.legs[0].render(ctx, effPos, this.rotation, debugMode);
    } else {
      for (const leg of this.legs) {
        leg.render(ctx, effPos, this.rotation, debugMode);
      }
    }
    
    // Body
    ctx.save();
    ctx.translate(
      this.position.x + this.breathOffset.x,
      this.position.y + this.breathOffset.y
    );
    ctx.rotate(this.rotation);
    
    ctx.fillStyle = '#2c3e50';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, this.bodyRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    
    // Direction indicator (eye)
    const eyeX = this.bodyRadius * 0.4;
    if (this.isFiring) {
      // Red glowing eye when firing
      const eyeGrad = ctx.createRadialGradient(eyeX, 0, 1, eyeX, 0, 7);
      eyeGrad.addColorStop(0, '#ff4444');
      eyeGrad.addColorStop(0.5, '#cc0000');
      eyeGrad.addColorStop(1, '#880000');
      ctx.fillStyle = eyeGrad;
      ctx.beginPath();
      ctx.arc(eyeX, 0, 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ff6666';
      ctx.beginPath();
      ctx.arc(eyeX, 0, 4, 0, Math.PI * 2);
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

    // Laser beam from eye
    if (this.isFiring) {
      const eyeX = this.bodyRadius * 0.4;
      const eyeY = 0;
      const beamLen = this.laserHitDist;

      // Muzzle glow around eye
      const glowGrad = ctx.createRadialGradient(eyeX, eyeY, 1, eyeX, eyeY, 19);
      glowGrad.addColorStop(0, 'rgba(200, 230, 255, 0.8)');
      glowGrad.addColorStop(0.3, 'rgba(120, 190, 255, 0.4)');
      glowGrad.addColorStop(1, 'rgba(80, 160, 255, 0)');
      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, 19, 0, Math.PI * 2);
      ctx.fill();

      // Outer glow
      ctx.strokeStyle = 'rgba(100, 180, 255, 0.15)';
      ctx.lineWidth = 20;
      ctx.beginPath();
      ctx.moveTo(eyeX, eyeY);
      ctx.lineTo(eyeX + beamLen, eyeY);
      ctx.stroke();

      // Mid glow
      ctx.strokeStyle = 'rgba(150, 210, 255, 0.3)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(eyeX, eyeY);
      ctx.lineTo(eyeX + beamLen, eyeY);
      ctx.stroke();

      // Core beam — light blue almost white
      ctx.strokeStyle = 'rgba(220, 240, 255, 0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(eyeX, eyeY);
      ctx.lineTo(eyeX + beamLen, eyeY);
      ctx.stroke();

      // Bright center
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(eyeX, eyeY);
      ctx.lineTo(eyeX + beamLen, eyeY);
      ctx.stroke();

      // Impact glow at hit point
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
