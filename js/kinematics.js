/**
 * Inverse Kinematics Solvers
 * FABRIK with per-joint angular constraints and tapered segment lengths
 */

const IK = {
  /**
   * Clamp the bend angle between two consecutive segments.
   * prev→current is the incoming direction, current→next is outgoing.
   * Returns corrected position of 'next'.
   */
  constrainAngle(prev, current, next, segLen, maxAngle) {
    const inAngle = Math.atan2(current.y - prev.y, current.x - prev.x);
    const outAngle = Math.atan2(next.y - current.y, next.x - current.x);
    
    let rel = outAngle - inAngle;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    
    const clamped = Math.max(-maxAngle, Math.min(maxAngle, rel));
    if (clamped === rel) return next;
    
    const a = inAngle + clamped;
    return { x: current.x + Math.cos(a) * segLen, y: current.y + Math.sin(a) * segLen };
  },

  /**
   * FABRIK solver with per-segment lengths and per-joint angular limits.
   *
   * @param {Array} joints       - Array of {x,y} positions, length = segmentCount+1
   * @param {Object} target      - {x,y} target for end effector
   * @param {Array} segLengths   - Array of segment lengths, length = segmentCount
   * @param {Array} angleLimits  - Per-joint max bend angle (radians), length = segmentCount+1
   *                               angleLimits[0] = base constraint, angleLimits[i] = joint i bend limit
   * @param {number} baseAngle   - Natural outward direction of the first segment
   * @param {number} maxIter     - Max solver iterations
   * @param {number} tolerance   - Convergence distance
   */
  fabrikConstrained(joints, target, segLengths, angleLimits, baseAngle, maxIter = 5, tolerance = 0.5) {
    const base = { x: joints[0].x, y: joints[0].y };
    const n = joints.length; // joint count = segmentCount + 1
    let iterations = 0;

    // Total chain reach
    let maxReach = 0;
    for (let i = 0; i < segLengths.length; i++) maxReach += segLengths[i];
    const dist = Vector2D.distance(base, target);

    // If unreachable, extend maximally toward target
    if (dist > maxReach) {
      const dir = Vector2D.normalize(Vector2D.subtract(target, base));
      for (let i = 1; i < n; i++) {
        joints[i] = Vector2D.add(joints[i - 1], Vector2D.multiply(dir, segLengths[i - 1]));
      }
      return { iterations: 0, error: dist - maxReach };
    }

    let finalError = 0;
    for (iterations = 0; iterations < maxIter; iterations++) {
      const endDist = Vector2D.distance(joints[n - 1], target);
      finalError = endDist;
      if (endDist < tolerance) break;

      // --- Forward pass: tip → base ---
      joints[n - 1] = { x: target.x, y: target.y };
      for (let i = n - 2; i >= 0; i--) {
        const segLen = segLengths[i]; // segment between joint i and i+1
        const dir = Vector2D.subtract(joints[i], joints[i + 1]);
        const d = Vector2D.length(dir);
        const norm = d > 0 ? Vector2D.multiply(dir, 1 / d) : { x: 1, y: 0 };
        joints[i] = Vector2D.add(joints[i + 1], Vector2D.multiply(norm, segLen));

        // Angular constraint (looking backward: i+2 → i+1 → i)
        if (i < n - 2) {
          const jointLimit = angleLimits[i + 1] || Math.PI;
          joints[i] = this.constrainAngle(joints[i + 2], joints[i + 1], joints[i], segLen, jointLimit);
        }
      }

      // --- Backward pass: base → tip ---
      joints[0] = { x: base.x, y: base.y };
      for (let i = 1; i < n; i++) {
        const segLen = segLengths[i - 1]; // segment between joint i-1 and i
        const dir = Vector2D.subtract(joints[i], joints[i - 1]);
        const d = Vector2D.length(dir);
        const norm = d > 0 ? Vector2D.multiply(dir, 1 / d) : { x: 1, y: 0 };
        joints[i] = Vector2D.add(joints[i - 1], Vector2D.multiply(norm, segLen));

        // Base direction constraint for first segment
        if (i === 1) {
          const baseLimit = angleLimits[0] || Math.PI;
          const curAngle = Math.atan2(joints[1].y - joints[0].y, joints[1].x - joints[0].x);
          let relA = curAngle - baseAngle;
          while (relA > Math.PI) relA -= Math.PI * 2;
          while (relA < -Math.PI) relA += Math.PI * 2;
          const clampedA = Math.max(-baseLimit, Math.min(baseLimit, relA));
          if (clampedA !== relA) {
            const a = baseAngle + clampedA;
            joints[1] = { x: joints[0].x + Math.cos(a) * segLen, y: joints[0].y + Math.sin(a) * segLen };
          }
        }

        // Angular constraint (looking forward: i-2 → i-1 → i)
        if (i >= 2) {
          const jointLimit = angleLimits[i - 1] || Math.PI;
          joints[i] = this.constrainAngle(joints[i - 2], joints[i - 1], joints[i], segLen, jointLimit);
        }
      }
    }

    return { iterations, error: finalError };
  }
};
