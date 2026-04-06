/**
 * Enemy Guardian
 * AI-controlled subclass of Guardian.
 * Inherits all locomotion, leg system, laser, health, and physics integration.
 * Adds: AI state machine (patrol → chase → prepare → fire), vision cone, hit reaction.
 */

class GuardianEnemy extends Guardian {
  constructor(x, y) {
    super(x, y);

    // Override locomotion stats (Guardian defaults are player-tuned)
    this.maxSpeed = 55;
    this.rotationSpeed = Math.PI * 0.4;

    // AI state machine
    this.state = 'patrol'; // patrol | chase | prepare | fire
    this.stateTimer = 0;

    // Hit reaction
    this.isBeingHit = false;
    this.pushForce = { x: 0, y: 0 };

    // Patrol: random wander
    this.wanderAngle = Math.random() * Math.PI * 2;
    this.wanderTimer = 0;
    this.wanderInterval = 2 + Math.random() * 3; // change direction every 2-5s

    // Vision
    this.sightRange = 550;
    this.fovAngle = (80 / 180) * Math.PI; // 80° field of view

    // Laser timing (extends base laser props from Guardian)
    this.prepDuration = 2.0; // seconds of flashing before firing
    this.fireDuration = 1.5; // seconds of laser beam
    this.flashRate = 6;      // flashes per second during prepare
  }

  /**
   * Check if enemy has line-of-sight to the player (no wall in between).
   */
  canSeePlayer(playerPos) {
    if (!playerPos) return false;
    if (!this.physics && !this.world) return true;
    const dx = playerPos.x - this.position.x;
    const dy = playerPos.y - this.position.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > this.sightRange) return false;

    // FOV check
    const angleToPlayer = Math.atan2(dy, dx);
    let angleDiff = angleToPlayer - this.rotation;
    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
    if (Math.abs(angleDiff) > this.fovAngle / 2) return false;

    const blocked = this.physics
      ? this.physics.castSegment(this.position.x, this.position.y, playerPos.x, playerPos.y, Layer.WALL) !== null
      : this.world.castRaySegment(this.position.x, this.position.y, playerPos.x, playerPos.y) !== null;
    return !blocked; // clear line of sight when no wall is in the way
  }

  /**
   * Override update — drives AI instead of player input.
   */
  update(dt, playerPos) {
    if (this.isBeingHit) {
      this.position.x += this.pushForce.x * dt;
      this.position.y += this.pushForce.y * dt;
    }

    this.updateAI(dt, playerPos);
    this.legCoordinator.update(dt);
    this._updateBreathing(dt);
    this.updateLegs(dt);
  }

  updateAI(dt, playerPos) {
    const dx = playerPos.x - this.position.x;
    const dy = playerPos.y - this.position.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const canSee = this.canSeePlayer(playerPos);

    this.stateTimer += dt;

    switch (this.state) {
      case 'patrol':
        this.isFiring = false;
        // Recharge battery while patrolling
        {
          const rate = this.batteryMax / this.rechargeTime;
          this.battery = Math.min(this.batteryMax, this.battery + rate * dt);
          if (this.battery >= this.batteryMax) this.batteryDepleted = false;
        }
        this.doPatrol(dt);
        if (canSee) {
          this.state = 'chase';
          this.stateTimer = 0;
        }
        break;

      case 'chase':
        this.isFiring = false;
        // Recharge battery while not firing
        {
          const rate = this.batteryMax / this.rechargeTime;
          this.battery = Math.min(this.batteryMax, this.battery + rate * dt);
          if (this.battery >= this.batteryMax) this.batteryDepleted = false;
        }
        this.doChase(dt, playerPos, dist);
        if (!canSee) {
          this.state = 'patrol';
          this.stateTimer = 0;
          this.wanderAngle = this.rotation;
        } else if (dist < 250 && this.isFacingPlayer(playerPos)) {
          this.state = 'prepare';
          this.stateTimer = 0;
        }
        break;

      case 'prepare':
        this.isFiring = false;
        // Recharge battery during prepare too
        {
          const rate = this.batteryMax / this.rechargeTime;
          this.battery = Math.min(this.batteryMax, this.battery + rate * dt);
          if (this.battery >= this.batteryMax) this.batteryDepleted = false;
        }
        // Stand still, rotate toward player
        this.rotateToward(dt, playerPos);
        this.velocity = { x: 0, y: 0 };
        this.isWalking = false;
        if (!canSee) {
          this.state = 'patrol';
          this.stateTimer = 0;
          this.wanderAngle = this.rotation;
        } else if (this.stateTimer >= this.prepDuration) {
          // Only fire if battery available
          if (this.batteryDepleted) {
            this.state = 'chase';
            this.stateTimer = 0;
          } else {
            this.state = 'fire';
            this.stateTimer = 0;
          }
        }
        break;

      case 'fire':
        // Drain battery
        this.battery -= dt;
        if (this.battery <= 0) {
          this.battery = 0;
          this.batteryDepleted = true;
        }

        if (this.batteryDepleted) {
          this.isFiring = false;
          this.state = canSee ? 'chase' : 'patrol';
          this.stateTimer = 0;
          if (!canSee) this.wanderAngle = this.rotation;
        } else {
          this.isFiring = true;
          // Stay still, no rotation while firing
          this.velocity = { x: 0, y: 0 };
          this.isWalking = false;
          if (this.stateTimer >= this.fireDuration || !canSee) {
            this.state = canSee ? 'chase' : 'patrol';
            this.stateTimer = 0;
            this.isFiring = false;
            if (!canSee) this.wanderAngle = this.rotation;
          }
        }
        break;
    }
  }

  isFacingPlayer(playerPos) {
    const targetAngle = Math.atan2(playerPos.y - this.position.y, playerPos.x - this.position.x);
    let diff = targetAngle - this.rotation;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return Math.abs(diff) < Math.PI * 0.3;
  }

  rotateToward(dt, playerPos) {
    const targetAngle = Math.atan2(playerPos.y - this.position.y, playerPos.x - this.position.x);
    let angleDiff = targetAngle - this.rotation;
    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

    const turnAmount = this.rotationSpeed * dt;
    if (Math.abs(angleDiff) < turnAmount) {
      this.rotation = targetAngle;
    } else {
      this.rotation += Math.sign(angleDiff) * turnAmount;
    }
  }

  doPatrol(dt) {
    this.wanderTimer += dt;
    if (this.wanderTimer >= this.wanderInterval) {
      this.wanderTimer = 0;
      this.wanderInterval = 2 + Math.random() * 3;
      this.wanderAngle += (Math.random() - 0.5) * Math.PI;
    }

    // Rotate toward wander angle
    let angleDiff = this.wanderAngle - this.rotation;
    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

    const turnAmount = this.rotationSpeed * 0.6 * dt;
    if (Math.abs(angleDiff) < turnAmount) {
      this.rotation = this.wanderAngle;
    } else {
      this.rotation += Math.sign(angleDiff) * turnAmount;
    }

    // Walk forward at reduced speed
    const speed = this.maxSpeed * 0.5;
    this.velocity.x = Math.cos(this.rotation) * speed;
    this.velocity.y = Math.sin(this.rotation) * speed;
    this.tryMove(dt);
    this.isWalking = true;
  }

  doChase(dt, playerPos, dist) {
    this.rotateToward(dt, playerPos);

    const stopDist = 100;
    if (dist > stopDist) {
      this.velocity.x = Math.cos(this.rotation) * this.maxSpeed;
      this.velocity.y = Math.sin(this.rotation) * this.maxSpeed;
      this.tryMove(dt);
      this.isWalking = true;
    } else {
      this.velocity = { x: 0, y: 0 };
      this.isWalking = false;
    }
  }

  tryMove(dt) {
    if (!this.physics && !this.world) {
      this.position.x += this.velocity.x * dt;
      this.position.y += this.velocity.y * dt;
      return;
    }
    const candX = this.position.x + this.velocity.x * dt;
    const candY = this.position.y + this.velocity.y * dt;
    const bodyCheck = this.physics
      ? this.physics.resolveCircle(candX, candY, this.bodyRadius, Layer.WALL)
      : this.world.resolveCollision({ x: candX, y: candY }, this.bodyRadius);
    const pushDist = Math.sqrt((bodyCheck.x - candX) ** 2 + (bodyCheck.y - candY) ** 2);
    const onWater = this.world && this.world.isCircleOnWater(bodyCheck.x, bodyCheck.y, this.bodyRadius);
    if (pushDist <= 2 && !onWater) {
      this.position.x = bodyCheck.x;
      this.position.y = bodyCheck.y;
    } else {
      // Blocked — randomize wander direction to unstick
      this.wanderAngle += (Math.random() - 0.5) * Math.PI;
    }
  }

  render(ctx, debugMode = false) {
    const effPos = {
      x: this.position.x + this.breathOffset.x,
      y: this.position.y + this.breathOffset.y
    };

    // Legs
    for (const leg of this.legs) {
      leg.render(ctx, effPos, this.rotation, debugMode);
    }

    // Vision cone
    this.renderVisionCone(ctx, effPos);

    // Body
    ctx.save();
    ctx.translate(effPos.x, effPos.y);
    ctx.rotate(this.rotation);

    // Flash during prepare state
    const isPreparing = this.state === 'prepare';
    const flashOn = isPreparing && Math.sin(this.stateTimer * this.flashRate * Math.PI * 2) > 0;

    // Body color: white flash when hit, flashing red during prepare, dark red otherwise
    if (this.isBeingHit) {
      ctx.fillStyle = '#ffccaa';
      ctx.shadowColor = '#ff8844';
      ctx.shadowBlur = 25;
    } else if (flashOn) {
      ctx.fillStyle = '#aa2222';
      // Pulse glow
      ctx.shadowColor = '#ff3333';
      ctx.shadowBlur = 20;
    } else {
      ctx.fillStyle = '#5c1a1a';
    }
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, this.bodyRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Eye
    const eyeX = this.bodyRadius * 0.4;
    if (this.isFiring) {
      // Bright red glowing eye when firing
      const eyeGrad = ctx.createRadialGradient(eyeX, 0, 2, eyeX, 0, 12);
      eyeGrad.addColorStop(0, '#ff4444');
      eyeGrad.addColorStop(0.5, '#cc0000');
      eyeGrad.addColorStop(1, '#880000');
      ctx.fillStyle = eyeGrad;
      ctx.beginPath();
      ctx.arc(eyeX, 0, 12, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ff6666';
      ctx.beginPath();
      ctx.arc(eyeX, 0, 6, 0, Math.PI * 2);
      ctx.fill();
    } else if (flashOn) {
      // Flashing eye during prepare
      ctx.fillStyle = '#ff4444';
      ctx.beginPath();
      ctx.arc(eyeX, 0, 12, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffaaaa';
      ctx.beginPath();
      ctx.arc(eyeX, 0, 6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#cc3333';
      ctx.beginPath();
      ctx.arc(eyeX, 0, 12, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ff0000';
      ctx.beginPath();
      ctx.arc(eyeX, 0, 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.arc(eyeX, 0, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Laser beam
    if (this.isFiring) {
      const eyeY = 0;
      const beamLen = this.laserHitDist;

      // Muzzle glow
      const glowGrad = ctx.createRadialGradient(eyeX, eyeY, 2, eyeX, eyeY, 25);
      glowGrad.addColorStop(0, 'rgba(255, 100, 80, 0.8)');
      glowGrad.addColorStop(0.3, 'rgba(255, 50, 30, 0.4)');
      glowGrad.addColorStop(1, 'rgba(200, 30, 10, 0)');
      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, 25, 0, Math.PI * 2);
      ctx.fill();

      // Outer glow
      ctx.strokeStyle = 'rgba(255, 80, 40, 0.15)';
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.moveTo(eyeX, eyeY);
      ctx.lineTo(eyeX + beamLen, eyeY);
      ctx.stroke();

      // Mid glow
      ctx.strokeStyle = 'rgba(255, 120, 60, 0.3)';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(eyeX, eyeY);
      ctx.lineTo(eyeX + beamLen, eyeY);
      ctx.stroke();

      // Core beam — red-orange
      ctx.strokeStyle = 'rgba(255, 180, 100, 0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(eyeX, eyeY);
      ctx.lineTo(eyeX + beamLen, eyeY);
      ctx.stroke();

      // Bright center
      ctx.strokeStyle = '#ffddaa';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(eyeX, eyeY);
      ctx.lineTo(eyeX + beamLen, eyeY);
      ctx.stroke();

      // Impact glow
      if (this.laserHitDist < this.laserLength) {
        const impactGrad = ctx.createRadialGradient(eyeX + beamLen, eyeY, 0, eyeX + beamLen, eyeY, 16);
        impactGrad.addColorStop(0, 'rgba(255, 200, 100, 0.9)');
        impactGrad.addColorStop(0.4, 'rgba(255, 80, 20, 0.5)');
        impactGrad.addColorStop(1, 'rgba(200, 40, 10, 0)');
        ctx.fillStyle = impactGrad;
        ctx.beginPath();
        ctx.arc(eyeX + beamLen, eyeY, 16, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  renderVisionCone(ctx, effPos) {
    const halfFov = this.fovAngle / 2;
    const startAngle = this.rotation - halfFov;
    const endAngle = this.rotation + halfFov;

    // Color intensity by state
    let alpha;
    switch (this.state) {
      case 'patrol': alpha = 0.06; break;
      case 'chase':  alpha = 0.10; break;
      case 'prepare': alpha = 0.12 + 0.06 * Math.abs(Math.sin(this.stateTimer * this.flashRate * Math.PI * 2)); break;
      case 'fire':   alpha = 0.15; break;
      default:       alpha = 0.06;
    }

    // Gradient from body outward
    const grad = ctx.createRadialGradient(
      effPos.x, effPos.y, this.bodyRadius,
      effPos.x, effPos.y, this.sightRange
    );
    grad.addColorStop(0, `rgba(255, 60, 40, ${alpha * 1.5})`);
    grad.addColorStop(0.6, `rgba(255, 40, 20, ${alpha * 0.7})`);
    grad.addColorStop(1, `rgba(255, 30, 10, 0)`);

    ctx.save();
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(effPos.x, effPos.y);
    ctx.arc(effPos.x, effPos.y, this.sightRange, startAngle, endAngle);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
