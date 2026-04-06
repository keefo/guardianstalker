/**
 * Leg Class
 * Guardian Stalker leg with 14 tapered segments.
 * Uses FABRIK with per-joint angular constraints.
 *
 * Step logic is driven reactively by LegCoordinator (distance threshold).
 * The leg itself only tracks its planted foot position and runs IK toward it.
 *
 * Segment zones:
 *   1-3   Shoulder — thick, stiff (±15°)
 *   4-11  Spine    — medium, flexible (±45°)
 *   12-14 Claw     — thin, reactive (±30°)
 */

class Leg {
  constructor(attachRadius, attachAngle, index) {
    this.attachRadius = attachRadius;
    this.attachAngle = attachAngle;
    this.index = index;

    this.segmentCount = 14;

    // --- Tapered segment lengths ---
    // Shoulder segments are short (body connection), spine/claw use tapered formula
    this.baseLength = 6;   // reduced to keep legs proportional to smaller body
    this.segLengths = [];
    this.totalLength = 0;
    for (let i = 0; i < this.segmentCount; i++) {
      let len;
      if (i < 3) {
        len = 3;  // shoulder: short, stiff
      } else {
        len = this.baseLength * Math.pow(0.92, i - 3);  // spine+claw: taper from full base
      }
      this.segLengths.push(len);
      this.totalLength += len;
    }

    // --- Compression/Extension (simulates Z-axis projection in 2D) ---
    // In 3D the leg extends vertically; in 2D we compress segment lengths instead
    this.workingSegLengths = [...this.segLengths];
    this.minCompressionRatio = 0.15;  // segments can shrink to 15% of max

    // --- Per-joint angular limits (radians) ---
    const deg = Math.PI / 180;
    this.angleLimits = [
      30 * deg,   // joint 0: base constraint
      15 * deg,   // joint 1: shoulder
      15 * deg,   // joint 2: shoulder
      15 * deg,   // joint 3: shoulder
      40 * deg,   // joint 4: spine
      45 * deg,   // joint 5: spine
      45 * deg,   // joint 6: spine
      45 * deg,   // joint 7: spine
      45 * deg,   // joint 8: spine
      45 * deg,   // joint 9: spine
      45 * deg,   // joint 10: spine
      40 * deg,   // joint 11: spine
      12 * deg,   // joint 12: claw
      10 * deg,   // joint 13: claw
      8 * deg,    // joint 14: claw
    ];

    // --- Segment widths for tapered rendering ---
    this.segWidths = [];
    for (let i = 0; i < this.segmentCount; i++) {
      if (i < 3)       this.segWidths.push(5.5);
      else if (i < 11) this.segWidths.push(4.0 - (i - 3) * 0.22);
      else             this.segWidths.push(2.0);
    }

    // --- Joint chain ---
    this.joints = [];
    this.initializeChain();

    // --- Reactive step state (managed by LegCoordinator) ---
    this.plantedPos = { x: 0, y: 0 };   // world-space planted foot position
    this.restTarget = { x: 0, y: 0 };   // world-space ideal rest position
    this.tipDrift = 0;                    // distance between planted and rest
    this.stepping = false;               // currently animating a step?
    this.stepTimer = 0;
    this.stepStart = { x: 0, y: 0 };    // world-space step start
    this.stepEnd = { x: 0, y: 0 };      // world-space step end (with overshoot)
    this.stepMid = { x: 0, y: 0 };      // world-space neutral waypoint
    this.stepLift = 0;                   // current lift arc height
    this.movable = false;                // allowed to step this frame?
    this.isLifted = false;

    // --- Whip delay ---
    this.displayJoints = [];
    for (const j of this.joints) this.displayJoints.push({ x: j.x, y: j.y });

    // --- Idle wave ---
    this.time = 0;

    // --- Stats ---
    this.targetPosition = { x: 0, y: 0 };
    this.ikStats = { iterations: 0, error: 0 };
  }

  initializeChain() {
    this.joints = [{ x: 0, y: 0 }];
    let x = 0;
    for (let i = 0; i < this.segmentCount; i++) {
      x += this.segLengths[i];
      this.joints.push({ x, y: 0 });
    }
  }

  /**
   * Initialize planted position once we know the guardian's transform.
   * Called once after the guardian creates all legs.
   */
  initPlantedPos(guardianPos, guardianRot) {
    const baseAngle = this.attachAngle;
    const restDist = this.attachRadius + this.totalLength * 0.55;
    const localX = Math.cos(baseAngle) * restDist;
    const localY = Math.sin(baseAngle) * restDist;
    const rotated = Vector2D.rotate({ x: localX, y: localY }, guardianRot);
    const pos = Vector2D.add(guardianPos, rotated);
    // Clamp initial foot position out of walls
    if (this._physics) {
      const clamped = this._physics.clampPoint(pos.x, pos.y, 8, Layer.WALL, guardianPos.x, guardianPos.y);
      pos.x = clamped.x;
      pos.y = clamped.y;
    }
    this.plantedPos = pos;
    this.restTarget = { x: pos.x, y: pos.y };
  }

  /**
   * Update — IK toward the planted foot position (or mouse in test mode).
   * Step triggering is handled externally by LegCoordinator.
   */
  update(dt, guardianPos, guardianRot, testMode, mousePos) {
    this.time += dt;

    // Determine the IK target in world space
    let worldTarget;
    if (testMode && mousePos) {
      worldTarget = { x: mousePos.x, y: mousePos.y };
    } else {
      worldTarget = { x: this.plantedPos.x, y: this.plantedPos.y };
    }
    this.targetPosition = worldTarget;

    // Convert world target to leg-local space
    let localTarget = this.worldToLocal(worldTarget, guardianPos, guardianRot);

    // Feet stay perfectly still when planted — no idle wave on the target

    // Apply step lift arc (visual only — makes the foot appear to rise)
    if (this.isLifted && this.stepLift > 0) {
      localTarget.y -= this.stepLift;
    }

    // Compression/extension — scale segment lengths based on target distance
    // Simulates the Z-axis: when foot is close, segments compress instead of curling
    const targetDist = Vector2D.length(localTarget);
    const compressionSlack = 1.15;  // allow 15% slack for mild natural bending
    const desiredReach = Math.min(targetDist * compressionSlack, this.totalLength);
    const ratio = MathUtils.clamp(desiredReach / this.totalLength, this.minCompressionRatio, 1.0);
    for (let i = 0; i < this.segmentCount; i++) {
      this.workingSegLengths[i] = this.segLengths[i] * ratio;
    }

    // Dynamic angle limits — widen shoulder/base when leg's outward path hits a wall
    const workingLimits = this._computeWallAdaptiveLimits(guardianPos, guardianRot);

    // Solve IK — base direction points outward along this leg's attach angle
    const result = IK.fabrikConstrained(
      this.joints, localTarget,
      this.workingSegLengths, workingLimits,
      this.attachAngle, 5, 0.5
    );
    this.ikStats.iterations = result.iterations;
    this.ikStats.error = result.error;

    // Whip delay
    this.applyWhipDelay(dt);
  }

  applyIdleWave(target) {
    const amplitude = 3;
    const frequency = 0.8;
    const phase = this.index * 1.0;
    const offset = amplitude * Math.sin(2 * Math.PI * frequency * this.time + phase);
    return { x: target.x, y: target.y + offset };
  }

  applyWhipDelay(dt) {
    for (let i = 0; i <= this.segmentCount; i++) {
      if (!this.isLifted) {
        // When planted, snap all joints to solved positions
        this.displayJoints[i] = { x: this.joints[i].x, y: this.joints[i].y };
        continue;
      }

      // During a step, apply whip: shoulder snaps, tip lags
      let speed;
      if (i <= 3)       speed = 60;   // shoulder: near-instant
      else if (i <= 11) speed = 20 + (11 - i) * 2;  // spine: fast blend
      else              speed = 12;   // claw: visible lag

      const t = Math.min(1, speed * dt);
      this.displayJoints[i] = {
        x: this.displayJoints[i].x + (this.joints[i].x - this.displayJoints[i].x) * t,
        y: this.displayJoints[i].y + (this.joints[i].y - this.displayJoints[i].y) * t
      };
    }
  }

  worldToLocal(worldPos, guardianPos, guardianRot) {
    const local = Vector2D.subtract(worldPos, guardianPos);
    const rotated = Vector2D.rotate(local, -guardianRot);
    const attachPoint = Vector2D.fromAngle(this.attachAngle, this.attachRadius);
    return Vector2D.subtract(rotated, attachPoint);
  }

  /**
   * Compute dynamic angular limits based on wall proximity.
   * When the leg's outward direction runs into a wall, widen the base and
   * shoulder limits so IK can route the leg around the obstacle.
   */
  _computeWallAdaptiveLimits(guardianPos, guardianRot) {
    if (!this._physics) return this.angleLimits;

    // Leg attach point in world space
    const worldAngle = this.attachAngle + guardianRot;
    const ax = guardianPos.x + Math.cos(worldAngle) * this.attachRadius;
    const ay = guardianPos.y + Math.sin(worldAngle) * this.attachRadius;

    // Probe along the leg's outward direction at several distances
    const probeDist = [15, 30, 45];
    let wallProximity = 0; // 0 = no wall, 1 = wall very close

    for (const d of probeDist) {
      const px = ax + Math.cos(worldAngle) * d;
      const py = ay + Math.sin(worldAngle) * d;
      if (this._physics.isOccupied(px, py, 6, Layer.WALL)) {
          wallProximity = Math.max(wallProximity, 1 - (d / 50));
          break;
        }
    }

    if (wallProximity <= 0) return this.angleLimits;

    // Build widened limits: lerp between default and wide limits
    const deg = Math.PI / 180;
    const limits = new Array(this.angleLimits.length);
    for (let i = 0; i < limits.length; i++) {
      let wideLimit;
      if (i <= 3) {
        // Base + shoulder: allow much wider swing (up to 90°)
        wideLimit = 90 * deg;
      } else if (i <= 5) {
        // Upper spine: moderate widening
        wideLimit = 70 * deg;
      } else {
        // Rest: keep original
        wideLimit = this.angleLimits[i];
      }
      limits[i] = this.angleLimits[i] + (wideLimit - this.angleLimits[i]) * wallProximity;
    }
    return limits;
  }

  /**
   * Return display joints transformed to world space.
   */
  getWorldJoints(guardianPos, guardianRot) {
    const ax = Math.cos(this.attachAngle) * this.attachRadius;
    const ay = Math.sin(this.attachAngle) * this.attachRadius;
    const cosR = Math.cos(guardianRot);
    const sinR = Math.sin(guardianRot);
    const joints = [];
    for (const p of this.displayJoints) {
      // local joint relative to guardian center
      const lx = ax + p.x;
      const ly = ay + p.y;
      // rotate + translate to world
      joints.push({
        x: guardianPos.x + lx * cosR - ly * sinR,
        y: guardianPos.y + lx * sinR + ly * cosR
      });
    }
    return joints;
  }

  // --- Rendering ---
  render(ctx, guardianPos, guardianRot, debugMode = false) {
    ctx.save();
    ctx.translate(guardianPos.x, guardianPos.y);
    ctx.rotate(guardianRot);

    const ax = Math.cos(this.attachAngle) * this.attachRadius;
    const ay = Math.sin(this.attachAngle) * this.attachRadius;
    ctx.translate(ax, ay);

    const pts = this.displayJoints;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < this.segmentCount; i++) {
      const w = this.segWidths[i];
      if (this.isLifted) {
        // In air: orange tint
        const r = 180 + i * 3;
        const g = 100 + i * 2;
        const b = 40;
        ctx.strokeStyle = `rgb(${r},${g},${b})`;
      } else {
        // On ground: dark grey-blue
        const bright = 60;
        const r = bright + i * 3;
        const g = bright + i * 2;
        const b = bright + i * 1;
        ctx.strokeStyle = `rgb(${r},${g},${b})`;
      }
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(pts[i].x, pts[i].y);
      ctx.lineTo(pts[i + 1].x, pts[i + 1].y);
      ctx.stroke();
    }

    ctx.fillStyle = this.isLifted ? '#e67e22' : '#222';
    const keyJoints = [0, 3, 7, 11, this.segmentCount];
    for (const j of keyJoints) {
      const r = j === 0 ? 2.5 : j === this.segmentCount ? 3 : 1.5;
      ctx.beginPath();
      ctx.arc(pts[j].x, pts[j].y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const foot = pts[this.segmentCount];
    ctx.fillStyle = this.isLifted ? '#e67e22' : '#27ae60';  // orange=air, green=ground
    ctx.beginPath();
    ctx.arc(foot.x, foot.y, this.isLifted ? 2.5 : 3.5, 0, Math.PI * 2);
    ctx.fill();

    if (debugMode) {
      this.renderDebug(ctx);
    }

    ctx.restore();
  }

  renderDebug(ctx) {
    const pts = this.displayJoints;
    ctx.strokeStyle = 'rgba(0,255,0,0.4)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= this.segmentCount; i++) {
      ctx.beginPath();
      ctx.arc(pts[i].x, pts[i].y, 2, 0, Math.PI * 2);
      ctx.stroke();
    }
    const t = this.worldToLocal(this.targetPosition, { x: 0, y: 0 }, 0);
    ctx.fillStyle = 'rgba(255,0,0,0.6)';
    ctx.beginPath();
    ctx.arc(t.x, t.y, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}
