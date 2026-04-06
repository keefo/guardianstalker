/**
 * Leg Coordinator
 * Reactive step system inspired by Sopiro's procedural animation.
 *
 * Each leg tracks a "planted" foot position in world space.
 * When the body moves, the ideal rest position drifts away from the planted pos.
 * Once the drift exceeds a threshold, the leg lifts and animates to the new target.
 *
 * Alternation gating: only one group (odd or even index) may step at a time.
 * When a group finishes, the other group is unlocked.
 */

class LegCoordinator {
  constructor(guardian) {
    this.guardian = guardian;

    // Distance threshold before a foot must step (in world pixels)
    this.stepThreshold = 22;   // was 35
    // If any leg drifts beyond this, force-switch the step order
    this.maxDrift = 35;        // was 55
    // Step animation duration (seconds)
    this.stepDuration = 0.15;
    // Foot overshoots target by this fraction of move distance
    this.overshootFraction = 0.3;
    // Lift arc height in world pixels
    this.liftHeight = 11;      // was 18

    // Step alternation: true = even legs may step, false = odd legs may step
    this.stepOrder = true;
    this.readySwitchOrder = false;
  }

  /**
   * Compute the ideal rest position for a leg in world space.
   * This is where the foot "wants" to be — radially outward from the body.
   */
  getRestPosition(legIndex) {
    const leg = this.guardian.legs[legIndex];
    const baseAngle = leg.attachAngle;
    const restDist = this.guardian.bodyRadius + leg.totalLength * 0.55;

    const localX = Math.cos(baseAngle) * restDist;
    const localY = Math.sin(baseAngle) * restDist;

    const rotated = Vector2D.rotate({ x: localX, y: localY }, this.guardian.rotation);
    const pos = Vector2D.add(this.guardian.position, rotated);

    // Ensure foot target is reachable from body without crossing a wall
    const physics = this.guardian.physics;
    if (physics) {
      const gx = this.guardian.position.x;
      const gy = this.guardian.position.y;

      // Raycast from body to rest target — if a wall blocks the path,
      // place the foot on the body's side of the wall
      const hitDist = physics.castSegment(gx, gy, pos.x, pos.y, Layer.WALL)?.dist ?? null;
      if (hitDist !== null) {
        const dx = pos.x - gx;
        const dy = pos.y - gy;
        const len = Math.sqrt(dx * dx + dy * dy);
        if (len > 0.001) {
          const margin = 10;
          const safeDist = Math.max(0, hitDist - margin);
          pos.x = gx + (dx / len) * safeDist;
          pos.y = gy + (dy / len) * safeDist;
        }
      }

      // Also clamp if inside a brick (escape toward body)
      const clamped = physics.clampPoint(pos.x, pos.y, 8, Layer.WALL, gx, gy);
      pos.x = clamped.x;
      pos.y = clamped.y;
    }
    return pos;
  }

  /**
   * Main update — called once per frame from Guardian.
   * Decides which legs may step, triggers step animations.
   */
  update(dt) {
    const legs = this.guardian.legs;
    const n = legs.length;
    if (n < 2) return;

    // --- Compute rest targets and drift for every leg ---
    for (let i = 0; i < n; i++) {
      const leg = legs[i];
      leg.restTarget = this.getRestPosition(i);
      leg.tipDrift = Vector2D.distance(leg.restTarget, leg.plantedPos);
    }

    // --- Force-switch order if any blocked leg drifts too far ---
    for (let i = 0; i < n; i++) {
      if (legs[i].tipDrift > this.maxDrift) {
        this.stepOrder = (i % 2 === 0);
        break;
      }
    }

    // --- Set movable flag per alternation group ---
    for (let i = 0; i < n; i++) {
      const inCurrentGroup = (i % 2 === 0) === this.stepOrder;
      legs[i].movable = inCurrentGroup;
    }

    // --- Trigger steps for movable legs that exceed threshold ---
    for (let i = 0; i < n; i++) {
      const leg = legs[i];
      if (!leg.stepping && leg.movable && leg.tipDrift > this.stepThreshold) {
        this.startStep(leg);
      }
    }

    // --- Alternation switch logic ---
    // The "current" group index is stepOrder ? 0 : 1
    const curIdx = this.stepOrder ? 0 : 1;
    const anyCurrentStepping = legs.some((l, i) => (i % 2 === curIdx) && l.stepping);

    if (this.readySwitchOrder && !anyCurrentStepping) {
      this.stepOrder = !this.stepOrder;
      this.readySwitchOrder = false;
    }
    if (!this.readySwitchOrder && anyCurrentStepping) {
      this.readySwitchOrder = true;
    }

    // --- Update each leg's step animation ---
    for (let i = 0; i < n; i++) {
      this.updateLegStep(legs[i], dt);
    }

    // --- Continuously clamp planted feet out of walls (escape toward body) ---
    const physics = this.guardian.physics;
    if (physics) {
      const gx = this.guardian.position.x;
      const gy = this.guardian.position.y;
      for (const leg of legs) {
        if (!leg.stepping) {
          const clamped = physics.clampPoint(leg.plantedPos.x, leg.plantedPos.y, 8, Layer.WALL, gx, gy);
          leg.plantedPos.x = clamped.x;
          leg.plantedPos.y = clamped.y;
        }
      }
    }
  }

  /**
   * Begin a step for one leg: record start position, compute target with overshoot.
   */
  startStep(leg) {
    leg.stepping = true;
    leg.stepTimer = 0;

    const physics = this.guardian.physics;
    const gx = this.guardian.position.x;
    const gy = this.guardian.position.y;

    // Clamp current position before using as step start
    if (physics) {
      const clampedStart = physics.clampPoint(leg.plantedPos.x, leg.plantedPos.y, 8, Layer.WALL, gx, gy);
      leg.plantedPos.x = clampedStart.x;
      leg.plantedPos.y = clampedStart.y;
    }

    leg.stepStart = { x: leg.plantedPos.x, y: leg.plantedPos.y };

    // Neutral waypoint = current rest position (already raycasted in getRestPosition)
    leg.stepMid = { x: leg.restTarget.x, y: leg.restTarget.y };

    // Target = rest position + overshoot in the direction of drift
    const moveDir = Vector2D.subtract(leg.restTarget, leg.plantedPos);
    const overshoot = Vector2D.multiply(moveDir, this.overshootFraction);
    leg.stepEnd = Vector2D.add(leg.restTarget, overshoot);

    // Ensure step target is reachable and clamp toward body
    if (physics) {
      // Raycast stepEnd — don't let it cross a wall
      const hitDist = physics.castSegment(gx, gy, leg.stepEnd.x, leg.stepEnd.y, Layer.WALL)?.dist ?? null;
      if (hitDist !== null) {
        const dx = leg.stepEnd.x - gx;
        const dy = leg.stepEnd.y - gy;
        const len = Math.sqrt(dx * dx + dy * dy);
        if (len > 0.001) {
          const safeDist = Math.max(0, hitDist - 10);
          leg.stepEnd.x = gx + (dx / len) * safeDist;
          leg.stepEnd.y = gy + (dy / len) * safeDist;
        }
      }
      const clamped = physics.clampPoint(leg.stepEnd.x, leg.stepEnd.y, 8, Layer.WALL, gx, gy);
      leg.stepEnd.x = clamped.x;
      leg.stepEnd.y = clamped.y;
      const clampedMid = physics.clampPoint(leg.stepMid.x, leg.stepMid.y, 8, Layer.WALL, gx, gy);
      leg.stepMid.x = clampedMid.x;
      leg.stepMid.y = clampedMid.y;
    }
  }

  /**
   * Advance a leg's step animation, update its planted position.
   */
  updateLegStep(leg, dt) {
    if (!leg.stepping) return;

    leg.stepTimer += dt;
    let t = MathUtils.clamp(leg.stepTimer / this.stepDuration, 0, 1);

    // Ease in-out (smoothstep)
    const eased = t * t * (3 - 2 * t);

    // Quadratic bezier: stepStart → stepMid (neutral) → stepEnd
    // The foot sweeps through the neutral/rest position mid-stride
    const u = 1 - eased;
    const pos = {
      x: u*u * leg.stepStart.x + 2*u*eased * leg.stepMid.x + eased*eased * leg.stepEnd.x,
      y: u*u * leg.stepStart.y + 2*u*eased * leg.stepMid.y + eased*eased * leg.stepEnd.y
    };

    // Parabolic lift arc
    const lift = this.liftHeight * (1 - Math.pow(2 * t - 1, 2));

    // Clamp foot out of bricks every frame (escape toward body)
    const physics = this.guardian.physics;
    const gx = this.guardian.position.x;
    const gy = this.guardian.position.y;
    if (physics) {
      const clamped = physics.clampPoint(pos.x, pos.y, 8, Layer.WALL, gx, gy);
      pos.x = clamped.x;
      pos.y = clamped.y;
    }

    leg.plantedPos = { x: pos.x, y: pos.y };
    leg.stepLift = lift;
    leg.isLifted = true;

    // Step complete?
    if (t >= 1) {
      leg.stepping = false;
      leg.isLifted = false;
      leg.stepLift = 0;
      Sound.playStep();
      // Re-clamp final position (escape toward body)
      if (physics) {
        const clampedEnd = physics.clampPoint(leg.stepEnd.x, leg.stepEnd.y, 8, Layer.WALL, gx, gy);
        leg.plantedPos = { x: clampedEnd.x, y: clampedEnd.y };
      } else {
        leg.plantedPos = { x: leg.stepEnd.x, y: leg.stepEnd.y };
      }
    }
  }

  /**
   * Debug step advance — called once per arrow press in step debug mode.
   * Lands any in-flight legs, moves the body, then lifts the next group.
   */
  debugAdvance(moveDist) {
    const legs = this.guardian.legs;
    const n = legs.length;

    // 1. Complete any currently-stepping legs (land them)
    for (let i = 0; i < n; i++) {
      if (legs[i].stepping) {
        legs[i].stepping = false;
        legs[i].isLifted = false;
        legs[i].stepLift = 0;
        legs[i].plantedPos = { x: legs[i].stepEnd.x, y: legs[i].stepEnd.y };
      }
    }

    // 2. Move body
    this.guardian.position.x += Math.cos(this.guardian.rotation) * moveDist;
    this.guardian.position.y += Math.sin(this.guardian.rotation) * moveDist;

    // 3. Recompute rest targets and drift
    for (let i = 0; i < n; i++) {
      legs[i].restTarget = this.getRestPosition(i);
      legs[i].tipDrift = Vector2D.distance(legs[i].restTarget, legs[i].plantedPos);
    }

    // 4. Start steps for the current group and freeze at peak lift
    for (let i = 0; i < n; i++) {
      const inCurrentGroup = (i % 2 === 0) === this.stepOrder;
      if (inCurrentGroup && legs[i].tipDrift > 1) {
        this.startStep(legs[i]);
        // Freeze at peak of lift arc (t = 0.5)
        legs[i].stepTimer = this.stepDuration * 0.5;
        const t = 0.5;
        const eased = t * t * (3 - 2 * t);
        const u = 1 - eased;
        const pos = {
          x: u*u * legs[i].stepStart.x + 2*u*eased * legs[i].stepMid.x + eased*eased * legs[i].stepEnd.x,
          y: u*u * legs[i].stepStart.y + 2*u*eased * legs[i].stepMid.y + eased*eased * legs[i].stepEnd.y
        };
        legs[i].plantedPos = { x: pos.x, y: pos.y };
        legs[i].stepLift = this.liftHeight;
        legs[i].isLifted = true;
      }
    }

    // 5. Switch to the other group for the next advance
    this.stepOrder = !this.stepOrder;
  }
}
