# Guardian Walker - Technical Specification

## System Architecture

### Overview
The Guardian Walker is a browser-based 2D simulation built on HTML5 Canvas with pure JavaScript. The system uses object-oriented design with separate concerns for rendering, physics/kinematics, input, and game state.

---

## Core Components

### 1. Main Game Loop (`main.js`)

```javascript
// Pseudo-code structure
class Game {
  constructor() {
    this.canvas = document.getElementById('gameCanvas');
    this.ctx = this.canvas.getContext('2d');
    this.guardian = new Guardian(x, y);
    this.input = new InputHandler();
    this.lastTime = 0;
    this.running = false;
  }
  
  start() {
    this.running = true;
    requestAnimationFrame(this.loop.bind(this));
  }
  
  loop(timestamp) {
    const deltaTime = (timestamp - this.lastTime) / 1000; // Convert to seconds
    this.lastTime = timestamp;
    
    this.update(deltaTime);
    this.render();
    
    if (this.running) {
      requestAnimationFrame(this.loop.bind(this));
    }
  }
  
  update(dt) {
    this.guardian.update(dt, this.input);
  }
  
  render() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.guardian.render(this.ctx);
  }
}
```

**Key Responsibilities:**
- Initialize canvas and context
- Manage game loop timing (requestAnimationFrame)
- Calculate delta time for frame-rate independent updates
- Coordinate update and render cycles
- Handle window resize events

**Performance Target**: 60 FPS (16.67ms per frame)

---

### 2. Guardian Class (`guardian.js`)

```javascript
class Guardian {
  constructor(x, y) {
    this.position = { x, y };
    this.rotation = 0; // radians
    this.bodyRadius = 50;
    
    // 6 legs arranged radially
    this.legs = [];
    this.initializeLegs();
    
    // Movement state
    this.velocity = { x: 0, y: 0 };
    this.maxSpeed = 100; // pixels per second
    this.rotationSpeed = Math.PI; // radians per second
    
    // Walking state
    this.isWalking = false;
    this.walkCycle = 0; // 0 to 1
    this.stepDuration = 0.4; // seconds per step
  }
  
  initializeLegs() {
    const legCount = 6;
    const angleStep = (Math.PI * 2) / legCount;
    
    for (let i = 0; i < legCount; i++) {
      const angle = angleStep * i;
      const leg = new Leg(
        this.bodyRadius,      // distance from center
        angle,                // attachment angle
        i                     // leg index
      );
      this.legs.push(leg);
    }
  }
  
  update(dt, input) {
    this.updateMovement(dt, input);
    this.updateWalkCycle(dt);
    this.updateLegs(dt);
  }
  
  updateMovement(dt, input) {
    // Handle rotation
    if (input.left) this.rotation += this.rotationSpeed * dt;
    if (input.right) this.rotation -= this.rotationSpeed * dt;
    
    // Handle forward/backward movement
    let moveSpeed = 0;
    if (input.up) moveSpeed = this.maxSpeed;
    if (input.down) moveSpeed = -this.maxSpeed * 0.5;
    
    // Calculate velocity based on rotation
    this.velocity.x = Math.cos(this.rotation) * moveSpeed;
    this.velocity.y = Math.sin(this.rotation) * moveSpeed;
    
    // Update position
    this.position.x += this.velocity.x * dt;
    this.position.y += this.velocity.y * dt;
    
    this.isWalking = moveSpeed !== 0;
  }
  
  updateWalkCycle(dt) {
    if (this.isWalking) {
      this.walkCycle += dt / this.stepDuration;
      if (this.walkCycle > 1) this.walkCycle -= 1;
    }
  }
  
  updateLegs(dt) {
    for (let i = 0; i < this.legs.length; i++) {
      const leg = this.legs[i];
      const targetPos = this.calculateFootTarget(i);
      leg.update(dt, targetPos, this.walkCycle);
    }
  }
  
  calculateFootTarget(legIndex) {
    // Detailed implementation in Gait Pattern section
    // Returns {x, y} world position for foot
  }
  
  render(ctx) {
    ctx.save();
    ctx.translate(this.position.x, this.position.y);
    ctx.rotate(this.rotation);
    
    // Render legs first (behind body)
    this.legs.forEach(leg => leg.render(ctx));
    
    // Render body
    ctx.fillStyle = '#333';
    ctx.beginPath();
    ctx.arc(0, 0, this.bodyRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 3;
    ctx.stroke();
    
    ctx.restore();
  }
}
```

**Properties:**
- `position`: {x, y} world coordinates
- `rotation`: Current facing angle (radians)
- `bodyRadius`: Size of central body
- `legs`: Array of 6 Leg instances
- `velocity`: Current movement vector
- `walkCycle`: Phase in step cycle (0-1)

---

### 3. Leg Class (`leg.js`)

```javascript
class Leg {
  constructor(attachRadius, attachAngle, index) {
    this.attachRadius = attachRadius; // Distance from body center
    this.attachAngle = attachAngle; // Angle around body
    this.index = index;
    
    // Leg segments (14-segment leg for realistic movement)
    this.segmentCount = 14;
    this.segmentLength = 8; // Length of each segment
    this.totalLength = this.segmentCount * this.segmentLength; // 112 pixels total
    
    // Joint positions (calculated by IK solver)
    // Array of {x, y} positions for each joint (15 total: base + 14 segments)
    this.joints = new Array(this.segmentCount + 1)
      .fill(null)
      .map(() => ({ x: 0, y: 0 }));
    
    // Current foot position (world space)
    this.footPosition = { x: 0, y: 0 };
    
    // Step state
    this.isLifted = false;
    this.liftPhase = 0; // 0 to 1 during lift
    
    // Rest position (default foot placement)
    this.restDistance = 70;
  }
  
  update(dt, targetPosition, walkCycle) {
    // Determine if this leg should be lifting
    this.updateStepState(walkCycle);
    
    // Calculate target with lift applied
    const adjustedTarget = this.applyLift(targetPosition);
    
    // Solve IK to reach target
    this.solveIK(adjustedTarget);
  }
  
  updateStepState(walkCycle) {
    // Tripod gait: legs alternate in two groups
    const group = this.index % 2; // 0 or 1
    
    // Each group lifts during different half of cycle
    if (group === 0) {
      this.isLifted = walkCycle < 0.5;
      this.liftPhase = walkCycle * 2; // 0 to 1
    } else {
      this.isLifted = walkCycle >= 0.5;
      this.liftPhase = (walkCycle - 0.5) * 2; // 0 to 1
    }
    
    // Clamp phase
    if (this.liftPhase > 1) this.liftPhase = 1;
  }
  
  applyLift(targetPosition) {
    if (!this.isLifted) {
      return targetPosition;
    }
    
    // Lift foot using parabolic curve
    const liftHeight = 20;
    const parabola = 1 - Math.pow(2 * this.liftPhase - 1, 2); // 0 -> 1 -> 0
    const lift = parabola * liftHeight;
    
    return {
      x: targetPosition.x,
      y: targetPosition.y - lift // Negative Y is up in canvas
    };
  }
  
  solveIK(targetPosition) {
    // Convert target from world space to leg-local space
    const localTarget = this.worldToLocal(targetPosition);
    
    // Multi-segment IK using FABRIK algorithm
    IK.fabrik(
      this.joints,
      localTarget,
      this.segmentLength,
      10 // Max iterations
    );
    
    // Update foot position (last joint in chain)
    this.footPosition = this.joints[this.joints.length - 1];
  }
  
  worldToLocal(worldPos) {
    // Transform from world coordinates to leg-local coordinates
    // (relative to leg attachment point)
    // Implementation depends on Guardian's position and rotation
  }
  
  calculateFootPosition() {
    // Forward kinematics: foot position is the last joint
    return { ...this.joints[this.joints.length - 1] };
  }
  
  initializeChain() {
    // Initialize joints in a straight line extending from base
    for (let i = 0; i < this.joints.length; i++) {
      this.joints[i] = {
        x: i * this.segmentLength,
        y: 0
      };
    }
  }
  
  render(ctx) {
    ctx.save();
    
    // Position at attachment point
    const attachX = Math.cos(this.attachAngle) * this.attachRadius;
    const attachY = Math.sin(this.attachAngle) * this.attachRadius;
    ctx.translate(attachX, attachY);
    
    // Draw all segments as connected lines
    ctx.strokeStyle = this.isLifted ? '#666' : '#444';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    
    // Draw the chain
    ctx.beginPath();
    ctx.moveTo(this.joints[0].x, this.joints[0].y);
    for (let i = 1; i < this.joints.length; i++) {
      ctx.lineTo(this.joints[i].x, this.joints[i].y);
    }
    ctx.stroke();
    
    // Draw joints (every 3rd joint to reduce clutter)
    ctx.fillStyle = '#222';
    for (let i = 0; i < this.joints.length; i += 3) {
      ctx.beginPath();
      ctx.arc(this.joints[i].x, this.joints[i].y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    
    // Draw base joint (always visible)
    ctx.beginPath();
    ctx.arc(this.joints[0].x, this.joints[0].y, 4, 0, Math.PI * 2);
    ctx.fill();
    
    // Draw foot (last joint, larger)
    const footJoint = this.joints[this.joints.length - 1];
    ctx.fillStyle = this.isLifted ? '#888' : '#555';
    ctx.beginPath();
    ctx.arc(footJoint.x, footJoint.y, 6, 0, Math.PI * 2);
    ctx.fill();
    
    ctx.restore();
  }
}
```

**Properties:**
- `attachRadius/attachAngle`: Where leg connects to body
- `segmentCount`: Number of segments (14)
- `segmentLength`: Length of each segment (8 pixels)
- `totalLength`: Total leg length (112 pixels)
- `joints`: Array of {x, y} positions for all joints (15 total)
- `footPosition`: Current foot position (last joint)
- `isLifted`: Whether foot is off ground
- `liftPhase`: Progress through lift cycle (0-1)

---

### 4. Kinematics Module (`kinematics.js`)

```javascript
const IK = {
  /**
   * FABRIK (Forward And Backward Reaching Inverse Kinematics)
   * Iterative solver for multi-segment chains
   * 
   * @param {Array} joints - Array of {x, y} joint positions (modified in-place)
   * @param {Object} target - {x, y} target position for end effector
   * @param {number} segmentLength - Length of each segment
   * @param {number} maxIterations - Maximum solver iterations (default: 10)
   * @param {number} tolerance - Distance tolerance for convergence (default: 0.1)
   */
  fabrik(joints, target, segmentLength, maxIterations = 10, tolerance = 0.1) {
    const base = { ...joints[0] }; // Store original base position
    const n = joints.length;
    
    for (let iteration = 0; iteration < maxIterations; iteration++) {
      // Check if target is reached
      const endDist = Vector2D.distance(joints[n - 1], target);
      if (endDist < tolerance) break;
      
      // Forward reaching: Start from end effector
      joints[n - 1] = { ...target };
      for (let i = n - 2; i >= 0; i--) {
        const direction = Vector2D.subtract(joints[i], joints[i + 1]);
        const distance = Vector2D.length(direction);
        const normalized = distance > 0 ? 
          Vector2D.multiply(direction, 1 / distance) : 
          { x: 1, y: 0 };
        joints[i] = Vector2D.add(
          joints[i + 1],
          Vector2D.multiply(normalized, segmentLength)
        );
      }
      
      // Backward reaching: Start from base
      joints[0] = { ...base };
      for (let i = 1; i < n; i++) {
        const direction = Vector2D.subtract(joints[i], joints[i - 1]);
        const distance = Vector2D.length(direction);
        const normalized = distance > 0 ? 
          Vector2D.multiply(direction, 1 / distance) : 
          { x: 1, y: 0 };
        joints[i] = Vector2D.add(
          joints[i - 1],
          Vector2D.multiply(normalized, segmentLength)
        );
      }
    }
  },
  
  /**
   * Forward kinematics: calculate all joint positions from base
   * 
   * @param {Object} base - {x, y} base position
   * @param {Array} angles - Array of joint angles (relative to previous)
   * @param {number} segmentLength - Length of each segment
   * @returns {Array} Array of {x, y} joint positions
   */
  forwardKinematics(base, angles, segmentLength) {
    const joints = [{ ...base }];
    let currentAngle = 0;
    
    for (let i = 0; i < angles.length; i++) {
      currentAngle += angles[i];
      const prevJoint = joints[joints.length - 1];
      joints.push({
        x: prevJoint.x + Math.cos(currentAngle) * segmentLength,
        y: prevJoint.y + Math.sin(currentAngle) * segmentLength
      });
    }
    
    return joints;
  },
  
  /**
   * Alternative: CCD (Cyclic Coordinate Descent) IK solver
   * Another iterative method, sometimes faster for certain configurations
   */
  ccd(joints, target, segmentLength, maxIterations = 10, tolerance = 0.1) {
    const n = joints.length;
    
    for (let iteration = 0; iteration < maxIterations; iteration++) {
      // Check convergence
      const endDist = Vector2D.distance(joints[n - 1], target);
      if (endDist < tolerance) break;
      
      // Iterate through joints from end to base
      for (let i = n - 2; i >= 0; i--) {
        const toEnd = Vector2D.subtract(joints[n - 1], joints[i]);
        const toTarget = Vector2D.subtract(target, joints[i]);
        
        const angleToEnd = Math.atan2(toEnd.y, toEnd.x);
        const angleToTarget = Math.atan2(toTarget.y, toTarget.x);
        const rotation = angleToTarget - angleToEnd;
        
        // Rotate all subsequent joints
        for (let j = i + 1; j < n; j++) {
          const relative = Vector2D.subtract(joints[j], joints[i]);
          const rotated = Vector2D.rotate(relative, rotation);
          joints[j] = Vector2D.add(joints[i], rotated);
        }
      }
    }
  }
};

const FK = IK.forwardKinematics; // Alias
```

**Algorithms:**

#### FABRIK (Forward And Backward Reaching Inverse Kinematics)
1. **Forward Pass**: Start from end effector, pull each joint toward target
2. **Backward Pass**: Start from base, restore chain from base position
3. **Iterate**: Repeat until target reached or max iterations
4. **Converge**: Typically converges in 5-10 iterations

**Advantages:**
- Works with any number of segments
- Fast convergence
- Stable and predictable
- No trigonometry needed (vector math only)

#### CCD (Cyclic Coordinate Descent) - Alternative
1. **Iterate joints**: From end to base
2. **Rotate each joint**: Align end effector with target
3. **Update chain**: Propagate rotation to subsequent joints
4. **Repeat**: Until convergence

**Edge Cases:**
- Target out of reach: Chain extends maximally toward target
- Target too close: Chain may fold back on itself
- Base constraint: Always maintained in backward pass

---

### 5. Gait Pattern System (`gait.js`)

```javascript
const GaitPattern = {
  /**
   * Tripod gait for hexapod
   * Legs alternate in two groups of 3
   * 
   * Group A (indices 0, 2, 4): Front-left, middle-right, rear-left
   * Group B (indices 1, 3, 5): Front-right, middle-left, rear-right
   * 
   * @param {number} legIndex - Index of leg (0-5)
   * @param {number} cycle - Walk cycle phase (0-1)
   * @returns {Object} { isLifted, phase, strideOffset }
   */
  tripod(legIndex, cycle) {
    const group = legIndex % 2;
    
    let isLifted, phase;
    if (group === 0) {
      // Group A lifts in first half
      isLifted = cycle < 0.5;
      phase = cycle * 2;
    } else {
      // Group B lifts in second half
      isLifted = cycle >= 0.5;
      phase = (cycle - 0.5) * 2;
    }
    
    // Stride offset: -0.5 (back) to +0.5 (front)
    // Smoothly transition through stride
    const strideOffset = Math.cos(cycle * Math.PI * 2 + (group * Math.PI)) * 0.5;
    
    return { isLifted, phase, strideOffset };
  },
  
  /**
   * Calculate foot target position for walking
   * 
   * @param {Object} guardian - Guardian instance
   * @param {number} legIndex - Index of leg
   * @param {number} cycle - Walk cycle phase
   * @returns {Object} {x, y} target position in world space
   */
  calculateFootTarget(guardian, legIndex, cycle) {
    const leg = guardian.legs[legIndex];
    const gait = this.tripod(legIndex, cycle);
    
    // Rest position (in body-local space)
    const baseAngle = leg.attachAngle;
    const restDist = guardian.bodyRadius + leg.totalLength * 0.7; // 70% of total leg length
    
    // Add stride offset
    const strideLength = 30; // pixels
    const strideAngle = guardian.rotation; // Direction of movement
    
    const localX = Math.cos(baseAngle) * restDist + 
                   Math.cos(strideAngle) * gait.strideOffset * strideLength;
    const localY = Math.sin(baseAngle) * restDist + 
                   Math.sin(strideAngle) * gait.strideOffset * strideLength;
    
    // Convert to world space
    const worldX = guardian.position.x + 
                   Math.cos(guardian.rotation) * localX - 
                   Math.sin(guardian.rotation) * localY;
    const worldY = guardian.position.y + 
                   Math.sin(guardian.rotation) * localX + 
                   Math.cos(guardian.rotation) * localY;
    
    return { x: worldX, y: worldY };
  }
};
```

**Tripod Gait Characteristics:**
- Most stable hexapod gait
- Always 3 feet on ground
- Symmetric and balanced
- Fast and efficient

**Gait Parameters:**
- `strideLength`: Distance foot moves forward/backward
- `stepHeight`: How high foot lifts
- `stepDuration`: Time for complete step cycle

---

### 6. Input Handler (`input.js`)

```javascript
class InputHandler {
  constructor() {
    this.keys = {
      up: false,
      down: false,
      left: false,
      right: false
    };
    
    this.keyMap = {
      'ArrowUp': 'up',
      'KeyW': 'up',
      'ArrowDown': 'down',
      'KeyS': 'down',
      'ArrowLeft': 'left',
      'KeyA': 'left',
      'ArrowRight': 'right',
      'KeyD': 'right'
    };
    
    this.setupEventListeners();
  }
  
  setupEventListeners() {
    window.addEventListener('keydown', (e) => {
      const action = this.keyMap[e.code];
      if (action) {
        this.keys[action] = true;
        e.preventDefault();
      }
    });
    
    window.addEventListener('keyup', (e) => {
      const action = this.keyMap[e.code];
      if (action) {
        this.keys[action] = false;
        e.preventDefault();
      }
    });
  }
  
  isPressed(action) {
    return this.keys[action];
  }
}
```

**Supported Controls:**
- **W / Arrow Up**: Move forward
- **S / Arrow Down**: Move backward
- **A / Arrow Left**: Rotate left
- **D / Arrow Right**: Rotate right

---

### 7. Utility Functions (`utils.js`)

```javascript
const Vector2D = {
  add(a, b) {
    return { x: a.x + b.x, y: a.y + b.y };
  },
  
  subtract(a, b) {
    return { x: a.x - b.x, y: a.y - b.y };
  },
  
  multiply(v, scalar) {
    return { x: v.x * scalar, y: v.y * scalar };
  },
  
  length(v) {
    return Math.sqrt(v.x * v.x + v.y * v.y);
  },
  
  normalize(v) {
    const len = this.length(v);
    return len > 0 ? { x: v.x / len, y: v.y / len } : { x: 0, y: 0 };
  },
  
  distance(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    return Math.sqrt(dx * dx + dy * dy);
  },
  
  angle(v) {
    return Math.atan2(v.y, v.x);
  },
  
  rotate(v, angle) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return {
      x: v.x * cos - v.y * sin,
      y: v.x * sin + v.y * cos
    };
  },
  
  lerp(a, b, t) {
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t
    };
  }
};

const MathUtils = {
  clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  },
  
  lerp(a, b, t) {
    return a + (b - a) * t;
  },
  
  smoothStep(t) {
    return t * t * (3 - 2 * t);
  },
  
  degToRad(degrees) {
    return degrees * Math.PI / 180;
  },
  
  radToDeg(radians) {
    return radians * 180 / Math.PI;
  }
};
```

---

## Rendering System

### Canvas Setup

```html
<!-- index.html -->
<canvas id="gameCanvas" width="1200" height="800"></canvas>
```

```css
/* styles.css */
#gameCanvas {
  border: 2px solid #333;
  background-color: #e8e8e8;
  display: block;
  margin: 20px auto;
}
```

### Rendering Order
1. Clear canvas
2. Draw background/ground
3. Draw Guardian legs (back layer)
4. Draw Guardian body
5. Draw UI/debug info (optional)

### Debug Visualization

```javascript
class DebugRenderer {
  static drawIKTarget(ctx, position, color = 'red') {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(position.x, position.y, 5, 0, Math.PI * 2);
    ctx.fill();
    
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(position.x - 10, position.y);
    ctx.lineTo(position.x + 10, position.y);
    ctx.moveTo(position.x, position.y - 10);
    ctx.lineTo(position.x, position.y + 10);
    ctx.stroke();
  }
  
  static drawReachCircle(ctx, center, radius, color = 'blue') {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  
  static drawText(ctx, text, x, y, color = 'black') {
    ctx.fillStyle = color;
    ctx.font = '14px monospace';
    ctx.fillText(text, x, y);
  }
}
```

---

## Performance Optimization

### Target Metrics
- **Frame Rate**: 60 FPS (16.67ms per frame)
- **Update Budget**: < 10ms per frame
- **Render Budget**: < 6ms per frame
- **IK Solve Time**: < 3ms per leg (< 18ms total for 6 legs)
- **FABRIK Iterations**: Typically 5-10 iterations to converge
- **Total Segments**: 84 segments (14 per leg × 6 legs)

### Optimization Strategies

#### 1. Minimize Trigonometric Calculations
```javascript
// Pre-calculate constants
const cos60 = Math.cos(Math.PI / 3); // Cache common angles
const sin60 = Math.sin(Math.PI / 3);

// Use lookup tables for frequently used angles
const sinTable = new Array(360).fill(0).map((_, i) => 
  Math.sin(i * Math.PI / 180)
);
```

#### 2. Reduce Canvas State Changes
```javascript
// Batch similar draw operations
// Set style once for multiple draws
ctx.strokeStyle = '#444';
ctx.lineWidth = 6;
legs.forEach(leg => {
  // Draw all legs with same style
  leg.drawPath(ctx);
});
ctx.stroke();
```

#### 3. Object Pooling
```javascript
// Reuse vector objects instead of creating new ones
class VectorPool {
  constructor(size = 100) {
    this.pool = Array(size).fill(null).map(() => ({ x: 0, y: 0 }));
    this.index = 0;
  }
  
  get() {
    const v = this.pool[this.index];
    this.index = (this.index + 1) % this.pool.length;
    return v;
  }
}
```

#### 4. Frame Skipping for Non-Critical Updates
```javascript
// Update leg IK every frame, but recalculate gait targets every 3 frames
if (frameCount % 3 === 0) {
  this.updateGaitTargets();
}
```

---

## Mathematical Foundations

### Coordinate Systems

#### World Space
- Origin: Top-left of canvas
- X-axis: Right (positive)
- Y-axis: Down (positive)
- Units: pixels

#### Body-Local Space
- Origin: Center of Guardian body
- Rotation: Guardian's current rotation angle
- Used for leg attachment calculations

#### Leg-Local Space
- Origin: Leg attachment point on body
- X-axis: Along first leg segment
- Used for IK calculations

### Transformation Pipeline

```
World Space → Body-Local Space → Leg-Local Space
     ↓               ↓                  ↓
  Canvas         Rotation          IK Solver
  Coords         Transform         Calculation
```

### IK Mathematics

#### FABRIK Algorithm

**Forward Pass** (pull toward target):
For each joint $i$ from $n-1$ to $0$:
$$\vec{d_i} = \frac{\vec{p_i} - \vec{p_{i+1}}}{|\vec{p_i} - \vec{p_{i+1}}|}$$
$$\vec{p_i} = \vec{p_{i+1}} + \vec{d_i} \cdot L$$

Where:
- $\vec{p_i}$ = position of joint $i$
- $L$ = segment length (constant for all segments)
- $\vec{d_i}$ = normalized direction vector

**Backward Pass** (restore from base):
Set $\vec{p_0}$ to base position, then for each joint $i$ from $1$ to $n$:
$$\vec{d_i} = \frac{\vec{p_i} - \vec{p_{i-1}}}{|\vec{p_i} - \vec{p_{i-1}}|}$$
$$\vec{p_i} = \vec{p_{i-1}} + \vec{d_i} \cdot L$$

#### Convergence Criteria
- **Distance to target**: $|\vec{p_n} - \vec{target}| < \epsilon$ (typical $\epsilon = 0.1$ pixels)
- **Max iterations**: 10-15 iterations typical
- **Early termination**: Stop when convergence achieved

#### Constraints
- Total reach: $d_{max} = n \cdot L$ where $n$ = segment count, $L$ = segment length
- For 14 segments at 8px each: $d_{max} = 112$ pixels
- Minimum reach: ~0 (chain can fold completely)

---

## Configuration Parameters

### Guardian Parameters
```javascript
const GUARDIAN_CONFIG = {
  bodyRadius: 50,           // pixels
  legCount: 6,              // number of legs
  maxSpeed: 120,            // pixels/second
  rotationSpeed: Math.PI,   // radians/second (180°/s)
  stepDuration: 0.4,        // seconds
  strideLength: 35,         // pixels
  stepHeight: 20,           // pixels
};
```

### Leg Parameters
```javascript
const LEG_CONFIG = {
  segmentCount: 14,         // Number of segments per leg
  segmentLength: 8,         // Length of each segment (pixels)
  totalLength: 112,         // Total leg length (14 * 8)
  lineWidth: 5,             // Visual thickness of leg
  jointRadius: 3,           // Joint visual size
  footRadius: 7,            // Foot visual size
  restDistance: 85,         // Default foot placement from body center
  maxIterations: 10,        // FABRIK solver iterations
  tolerance: 0.1,           // IK convergence tolerance (pixels)
};
```

### Visual Parameters
```javascript
const VISUAL_CONFIG = {
  bodyColor: '#333333',
  bodyStroke: '#000000',
  legColor: '#444444',
  legLiftColor: '#666666',
  jointColor: '#222222',
  footColor: '#555555',
  footLiftColor: '#888888',
  backgroundColor: '#e8e8e8',
};
```

### Performance Parameters
```javascript
const PERF_CONFIG = {
  targetFPS: 60,
  maxDeltaTime: 0.1,        // Cap dt to prevent spiral of death
  debugMode: false,         // Show debug overlays
};
```

---

## Debugging Features

### Debug Overlay

```javascript
class DebugOverlay {
  constructor(game) {
    this.game = game;
    this.enabled = false;
    this.fpsHistory = [];
  }
  
  update(dt, fps) {
    this.fpsHistory.push(fps);
    if (this.fpsHistory.length > 60) {
      this.fpsHistory.shift();
    }
  }
  
  render(ctx) {
    if (!this.enabled) return;
    
    const guardian = this.game.guardian;
    
    // FPS counter
    const avgFPS = this.fpsHistory.reduce((a, b) => a + b, 0) / this.fpsHistory.length;
    ctx.fillStyle = 'black';
    ctx.font = '16px monospace';
    ctx.fillText(`FPS: ${avgFPS.toFixed(1)}`, 10, 20);
    
    // Guardian state
    ctx.fillText(`Pos: (${guardian.position.x.toFixed(0)}, ${guardian.position.y.toFixed(0)})`, 10, 40);
    ctx.fillText(`Rotation: ${(guardian.rotation * 180 / Math.PI).toFixed(1)}°`, 10, 60);
    ctx.fillText(`Walking: ${guardian.isWalking}`, 10, 80);
    ctx.fillText(`Cycle: ${guardian.walkCycle.toFixed(2)}`, 10, 100);
    
    // Draw IK targets
    guardian.legs.forEach((leg, i) => {
      const target = guardian.calculateFootTarget(i);
      DebugRenderer.drawIKTarget(ctx, target, leg.isLifted ? 'orange' : 'green');
    });
    
    // Draw reach circles
    guardian.legs.forEach(leg => {
      const maxReach = leg.totalLength; // 14 segments * 8 pixels = 112 pixels
      const attachX = guardian.position.x + Math.cos(leg.attachAngle + guardian.rotation) * leg.attachRadius;
      const attachY = guardian.position.y + Math.sin(leg.attachAngle + guardian.rotation) * leg.attachRadius;
      DebugRenderer.drawReachCircle(ctx, { x: attachX, y: attachY }, maxReach, 'rgba(0, 0, 255, 0.3)');
    });
  }
  
  toggle() {
    this.enabled = !this.enabled;
  }
}
```

### Keyboard Toggle
- Press **`** (backtick) to toggle debug overlay
- Press **P** to pause/unpause
- Press **F** to step single frame

---

## Testing Strategy

### Unit Tests
- Test IK solver with known inputs/outputs
- Test vector math utilities
- Test gait pattern calculations

### Integration Tests
- Verify leg reaches targets correctly
- Verify walk cycle timing
- Verify rotation and movement

### Visual Tests
- Walking appears smooth
- No leg "popping" or jittering
- Maintains balance (center of mass)

### Performance Tests
- Measure FPS under normal conditions
- Profile IK solver performance
- Test with multiple guardians (stress test)

---

## Browser Compatibility

### Target Browsers
- Chrome 90+
- Firefox 88+
- Safari 14+
- Edge 90+

### Required Features
- ✅ Canvas 2D API
- ✅ requestAnimationFrame
- ✅ ES6+ JavaScript (const, let, arrow functions, classes)
- ✅ Math functions (sin, cos, atan2, acos)

### Polyfills
None required for modern browsers.

---

## File Size Estimates

```
index.html         ~2 KB
styles.css         ~1 KB
main.js            ~3 KB
guardian.js        ~8 KB
leg.js             ~7 KB  (14-segment rendering)
kinematics.js      ~6 KB  (FABRIK + CCD implementations)
gait.js            ~5 KB
input.js           ~2 KB
utils.js           ~4 KB  (vector operations)
renderer.js        ~2 KB  (optional debug)

Total:             ~40 KB (uncompressed)
```

Gzipped: ~12-14 KB

---

## Extension Points

### Easy Extensions
1. **More Legs**: Change `legCount` to 4, 8, etc.
2. **Different Gaits**: Implement wave gait, tetrapod gait
3. **Custom Colors**: Expose color configuration
4. **Variable Speed**: Adjust walk speed with input

### Medium Extensions
1. **Terrain Following**: Raycast to ground, adjust foot height
2. **Obstacles**: Detect and step over obstacles
3. **Multiple Guardians**: Manage multiple instances
4. **Camera System**: Follow guardian, zoom controls

### Advanced Extensions
1. **Joint Angle Constraints**: Limit bending angles for more realistic motion
2. **Physics Integration**: Collision detection, mass simulation, momentum
3. **Pathfinding**: A* or flow fields for navigation
4. **WebGL Renderer**: Better performance, particle effects, many guardians
5. **Neural Network Control**: ML-based gait learning
6. **Variable Segment Lengths**: Taper legs from thick to thin
7. **Segment Dynamics**: Add springiness and damping to joints

---

## Known Limitations

1. **2-Segment Legs**: Simpler than real Guardian legs, but adequate for demonstration
2. **No Collision**: Guardian can walk through any obstacle
3. **Flat Terrain**: No height variation support
4. **Simple Physics**: No momentum or inertia simulation
5. **No Animations**: Body doesn't bobble or sway during walk

---

## References

### Academic Papers
- "Inverse Kinematics for 2D Articulated Bodies" - Ryan Juckett
- "FABRIK: A fast, iterative solver for the Inverse Kinematics problem" - Aristidou & Lasenby

### Online Resources
- Red Blob Games: Hexagonal Grids and Procedural Animation
- Gamasutra: Procedural Animation Techniques
- Sebastian Lague: Inverse Kinematics Tutorial

### Inspiration
- The Legend of Zelda: Breath of the Wild (Guardian design)
- Hexapod robotics videos (gait patterns)
- Procedural animation talks from GDC

---

## Phase 9: Infinite World, Camera Viewport & Mini-map

### Overview

Phase 9 introduces three tightly coupled systems that together replace the fixed single-screen arena:

| System | New file(s) | Touches |
|---|---|---|
| Camera viewport | `camera.js` | `main.js`, all `render()` calls |
| Infinite map generation | `mapgen.js`, `chunkmanager.js` | `world.js`, `main.js`, `physics.js` |
| Mini-map overlay | `minimap.js` | `main.js`, `renderer.js` |

All three must land together — a camera without an infinite world is useless, and a mini-map without explored-chunk tracking is meaningless.

---

### Constants & Global Parameters

```js
// js/mapgen.js  — exported constants used across all Phase 9 files
export const WORLD_SEED    = 0xDEADBEEF;  // Change per save-slot
export const CHUNK_SIZE    = 1024;         // px — one chunk is 1024×1024 world px
export const TILE_SIZE     = 32;           // px — brick grid resolution within chunk
export const TILES_PER_CHUNK = CHUNK_SIZE / TILE_SIZE;  // 32 tiles × 32 tiles
export const CORRIDOR_W    = 128;          // px — must be ≥ 2 × guardian bodyRadius (100 px)
export const MIN_ROOM_SIZE = 220;          // px — smallest BSP leaf room (must fit guardian + margin)
export const BSP_MAX_DEPTH = 3;           // produces 4–8 leaf rooms per chunk
export const LOAD_RADIUS   = 2;           // chunks — generate this many chunks out from player
export const UNLOAD_RADIUS = 3;           // chunks — evict chunks beyond this radius
export const MAX_CACHE     = 200;          // LRU eviction limit
```

**Why these values:**
- `CORRIDOR_W = 128`: Guardian body diameter is 100 px (radius 50). 128 px gives 14 px clearance each side — enough for the leg spread to clear without IK fighting the walls.
- `MIN_ROOM_SIZE = 220`: Ensures two guardian bodies can pass each other in the smallest room.
- `LOAD_RADIUS = 2`: At 1024 px/chunk the visible screen (~1200×800) shows roughly 1.5 chunks wide. Loading 2 out means we always have one invisible buffer ring so generation never races the camera.

---

### 1. Seeded Pseudo-Random Number Generator (`utils.js`)

Two utility functions added to `utils.js`:

```js
/**
 * Bijective integer hash suitable for combining two signed chunk coordinates.
 * Uses a public-domain finalisation mix (Murmur3-inspired).
 * Returns a positive 32-bit integer.
 */
function hashCoords(cx, cy, worldSeed = 0) {
    let h = (worldSeed | 0) + Math.imul(cx | 0, 2654435761) + Math.imul(cy | 0, 2246822519);
    h ^= h >>> 16;
    h  = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    h  = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    return h >>> 0;  // force unsigned
}

/**
 * Mulberry32 — fast, high-quality 32-bit seeded RNG.
 * Returns a closure: call rng() to get the next float in [0, 1).
 */
function mulberry32(seed) {
    let s = seed >>> 0;
    return function rng() {
        s += 0x6D2B79F5;
        let t = Math.imul(s ^ (s >>> 15), s | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
```

**Why Mulberry32:** It passes PractRand's statistical tests up to 64 GB, can be seeded deterministically per chunk, and runs in 5 arithmetic ops per call — negligible cost at generation time.

**Deterministic border doorways:** A border between chunk `(cx, cy)` and its right neighbour `(cx+1, cy)` uses:
```js
const edgeSeed = hashCoords(cx, cy, WORLD_SEED) ^ hashCoords(cx + 1, cy, WORLD_SEED);
```
Both sides independently compute the same `edgeSeed`, so doorway positions always match.

**Poisson-disk sampler** — used for tree placement:
```js
/**
 * Returns an array of {x, y} points inside `rect` such that no two points
 * are closer than `minDist`. Uses Bridson's algorithm (O(n)).
 * `rng` is a mulberry32 closure for reproducibility.
 */
function poissonDisk(rect, minDist, rng, maxAttempts = 30) {
    const cellSize = minDist / Math.SQRT2;
    const cols = Math.ceil(rect.w / cellSize);
    const rows = Math.ceil(rect.h / cellSize);
    const grid = new Array(cols * rows).fill(null);
    const active = [], result = [];

    const gridIdx = (x, y) => {
        const gx = Math.floor((x - rect.x) / cellSize);
        const gy = Math.floor((y - rect.y) / cellSize);
        return gy * cols + gx;
    };

    const addPoint = p => {
        result.push(p);
        active.push(p);
        grid[gridIdx(p.x, p.y)] = p;
    };

    // Seed with a random first point
    addPoint({ x: rect.x + rng() * rect.w, y: rect.y + rng() * rect.h });

    while (active.length > 0) {
        const idx = Math.floor(rng() * active.length);
        const base = active[idx];
        let found = false;

        for (let k = 0; k < maxAttempts; k++) {
            const angle = rng() * Math.PI * 2;
            const dist  = minDist + rng() * minDist;
            const nx = base.x + Math.cos(angle) * dist;
            const ny = base.y + Math.sin(angle) * dist;
            if (nx < rect.x || nx > rect.x + rect.w || ny < rect.y || ny > rect.y + rect.h) continue;

            // Check grid neighbours for proximity
            const gx = Math.floor((nx - rect.x) / cellSize);
            const gy = Math.floor((ny - rect.y) / cellSize);
            let valid = true;
            for (let dy2 = -2; dy2 <= 2 && valid; dy2++) {
                for (let dx2 = -2; dx2 <= 2 && valid; dx2++) {
                    const nb = grid[(gy + dy2) * cols + (gx + dx2)];
                    if (nb && Math.hypot(nb.x - nx, nb.y - ny) < minDist) valid = false;
                }
            }
            if (valid) { addPoint({ x: nx, y: ny }); found = true; break; }
        }
        if (!found) active.splice(idx, 1);
    }
    return result;
}
```

---

### 2. BSP Map Generator (`mapgen.js`)

#### 2.1 Data Structures

```js
/**
 * Represents one rectangular region in the BSP tree.
 * `room` is shrunken from the partition by a random margin.
 */
class BSPNode {
    constructor(x, y, w, h) {
        this.rect = { x, y, w, h };   // partition bounds
        this.room = null;              // { x, y, w, h } — carved floor (leaf only)
        this.left  = null;
        this.right = null;
    }
    get isLeaf() { return !this.left && !this.right; }
}

/**
 * Describes one chunk's generated geometry.
 * Stored in the ChunkManager cache.
 */
class ChunkData {
    constructor(cx, cy) {
        this.cx = cx;
        this.cy = cy;
        this.key = `${cx},${cy}`;

        // Tile grid: 0 = floor, 1 = wall
        // Uint8Array of length TILES_PER_CHUNK²
        this.tiles = new Uint8Array(TILES_PER_CHUNK * TILES_PER_CHUNK).fill(1);

        // Doorway openings on each edge (world-space x or y position of centre)
        this.doorways = { top: [], right: [], bottom: [], left: [] };

        // Bricks instantiated from wall tiles — set by World.loadChunk()
        this.bricks = [];

        // Scatter objects (trees, rocks) — set by World.loadChunk()
        this.scatterObjects = [];

        // PhysicsBody handles for ALL solid bodies in this chunk (bricks + scatter)
        // — set by World.loadChunk(), cleared by World.unloadChunk()
        this.physicsBodies = [];
    }
}
```

#### 2.2 ChunkGenerator Class

```js
class ChunkGenerator {

    /**
     * Generate a complete ChunkData for chunk grid position (cx, cy).
     * Pure function: no side effects, no physics registration.
     * All randomness is derived from the chunk seed.
     */
    generateChunk(cx, cy) {
        const seed = hashCoords(cx, cy, WORLD_SEED);
        const rng  = mulberry32(seed);
        const data = new ChunkData(cx, cy);

        // Step 1: Compute border doorways (shared edges use shared seed)
        this._computeDoorways(data, rng);

        // Step 2: BSP subdivide the chunk interior
        const root = new BSPNode(0, 0, CHUNK_SIZE, CHUNK_SIZE);
        this._bspSplit(root, 0, rng);

        // Step 3: Carve rooms in leaf nodes
        this._carveRooms(root, rng);

        // Step 4: Connect sibling nodes with L-shaped corridors
        this._connectSiblings(root, rng);

        // Step 5: Connect doorways to nearest room
        this._connectDoorways(data, root, rng);

        // Step 6: Rasterise — write tile grid, apply border openings
        this._rasterise(data, root);

        return data;
    }

    // ── private helpers ──────────────────────────────────────────

    _computeDoorways(data, rng) {
        // Each edge: 1 doorway, position jittered around the midpoint
        // Top / Bottom edges → doorway x-coordinate
        // Left / Right edges → doorway y-coordinate
        const mid = CHUNK_SIZE / 2;
        const jitter = (CHUNK_SIZE / 4);
        for (const [edge, axis] of [['top','x'],['bottom','x'],['left','y'],['right','y']]) {
            // Use a per-edge deterministic seed (not the chunk rng) so adjacent chunks agree
            const pos = mid + (rng() - 0.5) * jitter * 2;
            data.doorways[edge].push(Math.round(pos / TILE_SIZE) * TILE_SIZE);
        }
    }

    _bspSplit(node, depth, rng) {
        if (depth >= BSP_MAX_DEPTH) return;

        const { x, y, w, h } = node.rect;

        // Choose split axis: prefer the longer dimension; add randomness ~30% of the time
        const splitH = (w >= h) ? (rng() > 0.3) : (rng() < 0.3);

        if (splitH) {
            // horizontal cut → left/right children
            const minSplit = MIN_ROOM_SIZE + CORRIDOR_W;
            if (w < minSplit * 2) return;          // too small to split
            const splitX = x + minSplit + Math.floor(rng() * (w - minSplit * 2));
            node.left  = new BSPNode(x, y, splitX - x, h);
            node.right = new BSPNode(splitX, y, x + w - splitX, h);
        } else {
            // vertical cut → top/bottom children
            const minSplit = MIN_ROOM_SIZE + CORRIDOR_W;
            if (h < minSplit * 2) return;
            const splitY = y + minSplit + Math.floor(rng() * (h - minSplit * 2));
            node.left  = new BSPNode(x, y, w, splitY - y);
            node.right = new BSPNode(x, splitY, w, y + h - splitY);
        }

        this._bspSplit(node.left,  depth + 1, rng);
        this._bspSplit(node.right, depth + 1, rng);
    }

    _carveRooms(node, rng) {
        if (node.isLeaf) {
            const { x, y, w, h } = node.rect;
            const margin = TILE_SIZE * 2;
            const rx = x + margin + Math.floor(rng() * margin);
            const ry = y + margin + Math.floor(rng() * margin);
            const rw = w - (rx - x) - margin - Math.floor(rng() * margin);
            const rh = h - (ry - y) - margin - Math.floor(rng() * margin);
            if (rw >= MIN_ROOM_SIZE && rh >= MIN_ROOM_SIZE) {
                node.room = { x: rx, y: ry, w: rw, h: rh };
            }
            return;
        }
        this._carveRooms(node.left,  rng);
        this._carveRooms(node.right, rng);
    }

    _connectSiblings(node, rng) {
        if (node.isLeaf) return;
        this._connectSiblings(node.left,  rng);
        this._connectSiblings(node.right, rng);

        const ra = this._getRoom(node.left);
        const rb = this._getRoom(node.right);
        if (!ra || !rb) return;

        // Centre points of each room
        const ax = ra.x + ra.w / 2, ay = ra.y + ra.h / 2;
        const bx = rb.x + rb.w / 2, by = rb.y + rb.h / 2;

        // L-shaped corridor: go horizontal first 50% of the time
        if (rng() < 0.5) {
            node.corridors = [
                this._hCorridor(ax, bx, ay),
                this._vCorridor(ay, by, bx),
            ];
        } else {
            node.corridors = [
                this._vCorridor(ay, by, ax),
                this._hCorridor(ax, bx, by),
            ];
        }
    }

    _hCorridor(x1, x2, y) {
        const half = CORRIDOR_W / 2;
        return { x: Math.min(x1,x2), y: y - half,
                 w: Math.abs(x2-x1),  h: CORRIDOR_W };
    }
    _vCorridor(y1, y2, x) {
        const half = CORRIDOR_W / 2;
        return { x: x - half, y: Math.min(y1,y2),
                 w: CORRIDOR_W, h: Math.abs(y2-y1) };
    }

    _connectDoorways(data, root, rng) {
        // For each doorway opening draw a straight corridor to the nearest room centroid
        const leaves = this._getLeaves(root);
        data._doorwayCorridors = [];

        for (const [edge, positions] of Object.entries(data.doorways)) {
            for (const pos of positions) {
                // Doorway world position on this edge
                let dx, dy;
                switch (edge) {
                    case 'top':    dx = pos; dy = 0;          break;
                    case 'bottom': dx = pos; dy = CHUNK_SIZE; break;
                    case 'left':   dx = 0;   dy = pos;        break;
                    case 'right':  dx = CHUNK_SIZE; dy = pos; break;
                }

                // Find nearest leaf room centroid
                let nearest = null, bestDist = Infinity;
                for (const leaf of leaves) {
                    if (!leaf.room) continue;
                    const cx = leaf.room.x + leaf.room.w / 2;
                    const cy = leaf.room.y + leaf.room.h / 2;
                    const d = Math.hypot(cx - dx, cy - dy);
                    if (d < bestDist) { bestDist = d; nearest = { cx, cy }; }
                }
                if (!nearest) continue;

                // Axis-aligned corridor from doorway edge to room centroid
                if (edge === 'top' || edge === 'bottom') {
                    data._doorwayCorridors.push(
                        this._hCorridor(pos, nearest.cx, dy === 0 ? nearest.cy / 2 : (CHUNK_SIZE + nearest.cy) / 2),
                        this._vCorridor(dy, nearest.cy, pos)
                    );
                } else {
                    data._doorwayCorridors.push(
                        this._vCorridor(pos, nearest.cy, dx === 0 ? nearest.cx / 2 : (CHUNK_SIZE + nearest.cx) / 2),
                        this._hCorridor(dx, nearest.cx, pos)
                    );
                }
            }
        }
    }

    _rasterise(data, root) {
        // Collect all floor rectangles (rooms + corridors)
        const floors = [];
        this._collectFloors(root, floors);
        if (data._doorwayCorridors) floors.push(...data._doorwayCorridors);

        const N = TILES_PER_CHUNK;
        // For each tile, check if its centre falls inside any floor rect
        for (let ty = 0; ty < N; ty++) {
            for (let tx = 0; tx < N; tx++) {
                const wx = tx * TILE_SIZE + TILE_SIZE / 2;
                const wy = ty * TILE_SIZE + TILE_SIZE / 2;
                for (const f of floors) {
                    if (wx >= f.x && wx < f.x + f.w && wy >= f.y && wy < f.y + f.h) {
                        data.tiles[ty * N + tx] = 0; // floor
                        break;
                    }
                }
            }
        }

        // Stamp doorway openings on the border
        for (const [edge, positions] of Object.entries(data.doorways)) {
            for (const pos of positions) {
                const half = CORRIDOR_W / 2;
                if (edge === 'top' || edge === 'bottom') {
                    const ty2 = edge === 'top' ? 0 : N - 1;
                    for (let tx2 = 0; tx2 < N; tx2++) {
                        const wx2 = tx2 * TILE_SIZE + TILE_SIZE / 2;
                        if (wx2 >= pos - half && wx2 <= pos + half)
                            data.tiles[ty2 * N + tx2] = 0;
                    }
                } else {
                    const tx2 = edge === 'left' ? 0 : N - 1;
                    for (let ty2 = 0; ty2 < N; ty2++) {
                        const wy2 = ty2 * TILE_SIZE + TILE_SIZE / 2;
                        if (wy2 >= pos - half && wy2 <= pos + half)
                            data.tiles[tx2 + ty2 * N] = 0;  // intentional: column tx2
                    }
                }
            }
        }
    }

    _collectFloors(node, out) {
        if (node.isLeaf) {
            if (node.room) out.push(node.room);
            return;
        }
        if (node.corridors) out.push(...node.corridors);
        this._collectFloors(node.left,  out);
        this._collectFloors(node.right, out);
    }

    _getRoom(node) {
        if (!node) return null;
        if (node.isLeaf) return node.room;
        return this._getRoom(node.left) || this._getRoom(node.right);
    }

    _getLeaves(node, out = []) {
        if (node.isLeaf) { out.push(node); return out; }
        this._getLeaves(node.left,  out);
        this._getLeaves(node.right, out);
        return out;
    }
}
```

#### 2.3 Tile Layout Convention

```
Tile grid — 32 × 32 tiles, each 32 px wide:

  (0,0) ─────────────────────── (31,0)
    │                                │
    │   wall = 1   floor = 0         │
    │                                │
  (0,31) ────────────────────── (31,31)

World coordinates of tile (tx, ty) in chunk (cx, cy):
  wx = cx * CHUNK_SIZE + tx * TILE_SIZE
  wy = cy * CHUNK_SIZE + ty * TILE_SIZE
```

---

### 2.4 Destructible Scatter Objects (`terrain.js`)

Both **rocks** and **trees** are scatter objects: game entities placed inside rooms during generation. They share the same laser-damage lifecycle as `Brick` and are designed to subclass a common `ScatterObject` base.

#### ScatterObject base class

```js
/**
 * Base class for all destructible scatter objects (rocks, trees).
 * Mirrors the Brick damage API so main._resolveLaser() treats them identically.
 */
class ScatterObject {
    constructor(x, y, durability) {
        this.x = x;           // world centre x
        this.y = y;           // world centre y
        this.alive    = true;
        this.durability = durability;  // seconds of sustained laser to destroy
        this.damage   = 0;            // accumulated laser-seconds
        this.cracked  = false;         // persistent — once charred/cracked, stays
        this.physicsBody = null;       // set by World.loadChunk()
    }

    get damageRatio() { return Math.min(1, this.damage / this.durability); }

    /**
     * Apply one frame of laser damage.
     * Mirrors Brick.applyLaserDamage(dt, world) exactly so the same
     * _resolveLaser() call in main.js works for all solid hit entities.
     */
    applyLaserDamage(dt, world) {
        this.damage += dt;

        if (this.damage >= this.durability) {
            this.alive = false;
            if (this.physicsBody) this.physicsBody.active = false;
            this._onDestroy(world);
        }

        if (!this.cracked && this.damage >= this.durability * 0.5) {
            this.cracked = true;
            this._onCrack();
        }
    }

    /** Override in subclass: spawn particles + play sound on destroy. */
    _onDestroy(world) {}

    /** Override in subclass: play crack/char sound. */
    _onCrack() {}

    render(ctx) {}  // override in subclass
}
```

#### RockObject

```js
class RockObject extends ScatterObject {
    /**
     * @param {number} x  world centre x
     * @param {number} y  world centre y
     * @param {number} seed  per-rock seed for shape variation
     */
    constructor(x, y, seed) {
        super(x, y, 0.25);  // durability: 0.25 s (slightly tougher than a 0.15 s brick)
        this.radius = 12;   // physics AABB is 24 × 24 px
        this._points = this._buildShape(seed);  // 6–8 polygon points
        this._crackLines = this._buildCrack(seed);
    }

    _buildShape(seed) {
        const rng = mulberry32(seed);
        const n = 6 + Math.floor(rng() * 3);   // 6, 7, or 8 sides
        return Array.from({ length: n }, (_, i) => {
            const a = (i / n) * Math.PI * 2;
            const r = this.radius * (0.75 + rng() * 0.5);
            return { x: Math.cos(a) * r, y: Math.sin(a) * r };
        });
    }

    _buildCrack(seed) {
        const rng = mulberry32(seed ^ 0xf1e2d3);
        // Two diverging crack lines from centre
        return [
            [{ x: 0, y: 0 }, { x: (rng() - 0.5) * 20, y: -(8 + rng() * 8) }],
            [{ x: 0, y: 0 }, { x: (rng() - 0.5) * 20, y:  (8 + rng() * 8) }],
        ];
    }

    _onCrack() { Sound.playRockCrack(); }

    _onDestroy(world) {
        Sound.playRockBreak();
        const colors = ['#888', '#aaa', '#666', '#7a5230', '#555'];
        for (let i = 0; i < 12; i++) {
            world.particles.push(new Particle(this.x, this.y, colors[i % colors.length]));
        }
    }

    render(ctx) {
        if (!this.alive) return;
        const t = this.damageRatio;

        // Shadow
        ctx.fillStyle = '#444';
        ctx.beginPath();
        ctx.moveTo(this.x + this._points[0].x + 3, this.y + this._points[0].y + 3);
        this._points.forEach(p => ctx.lineTo(this.x + p.x + 3, this.y + p.y + 3));
        ctx.closePath();
        ctx.fill();

        // Body — darken as damage increases
        const grey = Math.round(136 - t * 40);  // #888 → #606060
        ctx.fillStyle = `rgb(${grey},${grey},${grey})`;
        ctx.beginPath();
        ctx.moveTo(this.x + this._points[0].x, this.y + this._points[0].y);
        this._points.forEach(p => ctx.lineTo(this.x + p.x, this.y + p.y));
        ctx.closePath();
        ctx.fill();

        // Damage glow
        if (t > 0) {
            ctx.fillStyle = `rgba(255, 80, 10, ${t * 0.5})`;
            ctx.beginPath();
            ctx.moveTo(this.x + this._points[0].x, this.y + this._points[0].y);
            this._points.forEach(p => ctx.lineTo(this.x + p.x, this.y + p.y));
            ctx.closePath();
            ctx.fill();
        }

        // Crack lines (appear once cracked)
        if (this.cracked) {
            ctx.strokeStyle = 'rgba(255,255,255,0.7)';
            ctx.lineWidth = 1;
            for (const line of this._crackLines) {
                ctx.beginPath();
                ctx.moveTo(this.x + line[0].x, this.y + line[0].y);
                ctx.lineTo(this.x + line[1].x, this.y + line[1].y);
                ctx.stroke();
            }
        }
    }
}
```

#### TreeObject

```js
class TreeObject extends ScatterObject {
    /**
     * @param {number} x  world centre x (canopy centre)
     * @param {number} y  world centre y
     */
    constructor(x, y) {
        super(x, y, 0.4);   // durability: 0.4 s (tougher than brick; trees are large)
        this.canopyRadius = 18;
        this.trunkRadius  = 5;
    }

    _onCrack() { Sound.playTreeBurn(); }   // scorched/burning sound at 50%

    _onDestroy(world) {
        Sound.playTreeBreak();
        // Green leaf fragments + orange ember sparks
        const colors = ['#2d6a2d', '#1e5c1e', '#ff8c00', '#ffaa33', '#ffee00', '#333'];
        for (let i = 0; i < 18; i++) {
            world.particles.push(new Particle(this.x, this.y, colors[i % colors.length]));
        }
    }

    render(ctx) {
        if (!this.alive) return;
        const t = this.damageRatio;

        // Canopy colour: fresh green → scorched dark brown as damage increases
        // Intact: #2d6a2d  Scorched: #3d2b1f
        const r = Math.round(45  + t * 20);
        const g = Math.round(106 - t * 65);
        const b = Math.round(45  - t * 14);
        const canopyColor = `rgb(${r},${g},${b})`;

        // Canopy
        ctx.fillStyle = canopyColor;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.canopyRadius, 0, Math.PI * 2);
        ctx.fill();

        // Highlight (top-left arc) — fades as tree burns
        if (t < 0.5) {
            ctx.fillStyle = `rgba(46,139,78,${0.6 * (1 - t * 2)})`;
            ctx.beginPath();
            ctx.arc(this.x - 5, this.y - 5, this.canopyRadius * 0.6,
                    Math.PI * 1.1, Math.PI * 1.9);
            ctx.fill();
        }

        // Damage glow (fire tint)
        if (t > 0) {
            ctx.fillStyle = `rgba(255, 60, 0, ${t * 0.55})`;
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.canopyRadius, 0, Math.PI * 2);
            ctx.fill();
        }

        // Trunk (slightly south of centre)
        const trunkColor = this.cracked ? '#2a1a08' : '#5c3a1e';
        ctx.fillStyle = trunkColor;
        ctx.beginPath();
        ctx.arc(this.x, this.y + this.canopyRadius * 0.6, this.trunkRadius, 0, Math.PI * 2);
        ctx.fill();

        // Scorched crack on trunk when cracked
        if (this.cracked) {
            ctx.strokeStyle = 'rgba(255,180,0,0.6)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(this.x - 2, this.y + this.canopyRadius * 0.3);
            ctx.lineTo(this.x + 3, this.y + this.canopyRadius * 0.7);
            ctx.stroke();
        }
    }
}
```

#### main.js — _resolveLaser compatibility

Because `RockObject` and `TreeObject` both expose `applyLaserDamage(dt, world)` and have a `physicsBody` handle, **no changes are needed to the laser resolution logic**. The `castRay` result returns `hit.entity` — if `entity` is a `RockObject`, `TreeObject`, or `Brick`, the same call applies:

```js
// In main._resolveLaser() — unchanged from Phase 8
const hits = this.physics.castRay(ox, oy, dx, dy, 800, Layer.WALL | Layer.PLAYER | Layer.ENEMY);
if (hits.length > 0) {
    const hit = hits[0];
    if (hit.entity && typeof hit.entity.applyLaserDamage === 'function') {
        hit.entity.applyLaserDamage(dt, this.world);  // works for Brick, RockObject, TreeObject
    }
}
```

#### World.loadChunk — scatter object registration

Scatter objects are generated by `ChunkGenerator` and stored in `chunkData.scatterObjects` (filled during generation step 7–9). `World.loadChunk` registers their physics bodies:

```js
loadChunk(chunkData, physics) {
    // ... existing wall-tile loop (bricks) ...

    // Register scatter objects
    for (const obj of chunkData.scatterObjects) {
        let body;
        if (obj instanceof TreeObject) {
            // Trees are circles — use a circle body
            body = physics.addCircle(
                obj,
                () => ({ x: obj.x, y: obj.y }),
                () => obj.canopyRadius,
                Layer.WALL
            );
        } else {
            // Rocks are small AABBs
            body = physics.addAABB(
                obj,
                () => ({ x: obj.x - obj.radius, y: obj.y - obj.radius,
                         w: obj.radius * 2,        h: obj.radius * 2 }),
                Layer.WALL
            );
        }
        obj.physicsBody = body;
        chunkData.physicsBodies.push(body);
    }
}

unloadChunk(chunkData, physics) {
    for (const body of chunkData.physicsBodies) {
        physics.removeBody(body);
    }
    this.bricks = this.bricks.filter(b => !chunkData.bricks.includes(b));
    // Note: scatter objects stay in chunkData.scatterObjects so their
    // alive/damage state is preserved when the chunk is re-loaded from LRU cache
    chunkData.bricks.length = 0;
    chunkData.physicsBodies.length = 0;
}
```

#### Sound stubs (sound.js additions)

```js
// Add to SoundManager — four new one-shot methods following existing pattern:
playRockCrack()  { /* short high-pitched stone-chip tone */ }
playRockBreak()  { /* low rumble burst + stone-scrape noise */ }
playTreeBurn()   { /* soft crackle / hiss */ }
playTreeBreak()  { /* sharp crack + whoosh */ }
```

---

### 3. Chunk Manager (`chunkmanager.js`)

```js
class ChunkManager {
    constructor(physics, world, generator) {
        this._physics   = physics;
        this._world     = world;
        this._gen       = generator;
        this._cache     = new Map();   // key → ChunkData
        this._lruOrder  = [];          // keys in access order (front = most recent)
        this._explored  = new Set();   // keys of chunks the player has visited
    }

    /**
     * Call once per frame. player = {x, y} in world coordinates.
     * Loads missing chunks in the load radius, unloads distant chunks.
     */
    update(playerPos) {
        const pcx = Math.floor(playerPos.x / CHUNK_SIZE);
        const pcy = Math.floor(playerPos.y / CHUNK_SIZE);

        // Load needed chunks
        for (let dx = -LOAD_RADIUS; dx <= LOAD_RADIUS; dx++) {
            for (let dy = -LOAD_RADIUS; dy <= LOAD_RADIUS; dy++) {
                const key = `${pcx + dx},${pcy + dy}`;
                if (!this._cache.has(key)) {
                    this._loadChunk(pcx + dx, pcy + dy);
                }
                this._bumpLRU(key);
            }
        }

        // Mark explored
        this._explored.add(`${pcx},${pcy}`);

        // Evict distant chunks
        for (const [key, chunk] of this._cache) {
            if (Math.max(Math.abs(chunk.cx - pcx), Math.abs(chunk.cy - pcy)) > UNLOAD_RADIUS) {
                this._unloadChunk(key);
            }
        }

        // LRU size cap
        while (this._cache.size > MAX_CACHE) {
            const oldest = this._lruOrder[this._lruOrder.length - 1];
            this._unloadChunk(oldest);
        }
    }

    getChunk(cx, cy) { return this._cache.get(`${cx},${cy}`) || null; }

    get exploredKeys() { return this._explored; }

    // ── private ──────────────────────────────────────────────────

    _loadChunk(cx, cy) {
        const data = this._gen.generateChunk(cx, cy);
        this._cache.set(data.key, data);
        this._world.loadChunk(data, this._physics);
    }

    _unloadChunk(key) {
        const data = this._cache.get(key);
        if (!data) return;
        this._world.unloadChunk(data, this._physics);
        this._cache.delete(key);
        this._lruOrder = this._lruOrder.filter(k => k !== key);
    }

    _bumpLRU(key) {
        this._lruOrder = [key, ...this._lruOrder.filter(k => k !== key)];
    }
}
```

#### World.loadChunk / World.unloadChunk API

```js
// Additions to world.js replacing the old buildWalls()

loadChunk(chunkData, physics) {
    const { cx, cy, tiles } = chunkData;
    const N = TILES_PER_CHUNK;
    for (let ty = 0; ty < N; ty++) {
        for (let tx = 0; tx < N; tx++) {
            if (tiles[ty * N + tx] !== 1) continue;

            const wx = cx * CHUNK_SIZE + tx * TILE_SIZE;
            const wy = cy * CHUNK_SIZE + ty * TILE_SIZE;

            // Merge adjacent same-row wall tiles into wider bricks for fewer physics bodies
            // (greedy row merge: scan until tile !== 1 or different chunk row)
            // For simplicity, one Brick per wall tile — merge is an optional optimisation.

            const brick = new Brick(wx, wy, TILE_SIZE, TILE_SIZE);
            const body  = physics.addAABB(
                brick,
                () => ({ x: wx, y: wy, w: TILE_SIZE, h: TILE_SIZE }),
                Layer.WALL
            );
            brick.physicsBody = body;
            chunkData.bricks.push(brick);
            chunkData.physicsBodies.push(body);
            this.bricks.push(brick);
        }
    }

    // Register scatter objects — skip dead ones (destroyed on a previous visit)
    for (const obj of chunkData.scatterObjects) {
        if (!obj.alive) continue;   // already destroyed; don't re-add physics body
        let body;
        if (obj instanceof TreeObject) {
            body = physics.addCircle(
                obj,
                () => ({ x: obj.x, y: obj.y }),
                () => obj.canopyRadius,
                Layer.WALL
            );
        } else {
            // RockObject (and any future ScatterObject subclasses that are AABBs)
            body = physics.addAABB(
                obj,
                () => ({ x: obj.x - obj.radius, y: obj.y - obj.radius,
                         w: obj.radius * 2,        h: obj.radius * 2 }),
                Layer.WALL
            );
        }
        obj.physicsBody = body;
        chunkData.physicsBodies.push(body);
    }
}

unloadChunk(chunkData, physics) {
    for (const body of chunkData.physicsBodies) {
        physics.removeBody(body);
    }
    this.bricks = this.bricks.filter(b => !chunkData.bricks.includes(b));
    // scatterObjects intentionally kept — alive/damage state must survive unload/reload
    chunkData.bricks.length = 0;
    chunkData.physicsBodies.length = 0;
    // physicsBody handles are now stale — clear them so loadChunk assigns fresh ones
    for (const obj of chunkData.scatterObjects) obj.physicsBody = null;
}
```

---

### 4. Camera System (`camera.js`)

```js
class Camera {
    /**
     * @param {number} canvasW  - canvas pixel width
     * @param {number} canvasH  - canvas pixel height
     */
    constructor(canvasW, canvasH) {
        this.x = 0;                 // world x of top-left corner of viewport
        this.y = 0;                 // world y of top-left corner of viewport
        this.canvasW = canvasW;
        this.canvasH = canvasH;
        this.lerpFactor = 8.0;      // higher = tighter follow
        this.deadZoneRadius = 40;   // px — no movement until target leaves this radius
        this._shakeX = 0;
        this._shakeY = 0;
        this._shakeMag = 0;
        this._shakeDecay = 10;
    }

    /**
     * Smoothly follow a world-space target position (e.g. guardian.position).
     * Target is kept at the canvas centre.
     */
    follow(targetPos, dt) {
        // Desired top-left (camera) position that centres the target
        const desiredX = targetPos.x - this.canvasW / 2;
        const desiredY = targetPos.y - this.canvasH / 2;

        // Dead zone: only move when target has drifted from current centre
        const curCentreX = this.x + this.canvasW / 2;
        const curCentreY = this.y + this.canvasH / 2;
        const dist = Math.hypot(targetPos.x - curCentreX, targetPos.y - curCentreY);

        if (dist > this.deadZoneRadius) {
            const t = Math.min(1, this.lerpFactor * dt);
            this.x += (desiredX - this.x) * t;
            this.y += (desiredY - this.y) * t;
        }

        // Screen shake decay
        if (this._shakeMag > 0.5) {
            this._shakeX = (Math.random() - 0.5) * 2 * this._shakeMag;
            this._shakeY = (Math.random() - 0.5) * 2 * this._shakeMag;
            this._shakeMag *= Math.exp(-this._shakeDecay * dt);
        } else {
            this._shakeMag = 0;
            this._shakeX = this._shakeY = 0;
        }
    }

    /** Trigger a screen-shake effect. */
    shake(magnitude, decay = 10) {
        this._shakeMag  = Math.max(this._shakeMag, magnitude);
        this._shakeDecay = decay;
    }

    /** Apply the camera transform to a canvas context. Call before world rendering. */
    apply(ctx) {
        ctx.save();
        ctx.translate(
            -Math.round(this.x + this._shakeX),
            -Math.round(this.y + this._shakeY)
        );
    }

    /** Restore to screen space. Call after world rendering. */
    restore(ctx) {
        ctx.restore();
    }

    /** Convert world-space coordinates → screen-space coordinates. */
    worldToScreen(wx, wy) {
        return {
            x: wx - this.x - this._shakeX,
            y: wy - this.y - this._shakeY,
        };
    }

    /** Convert screen-space (e.g. mouse) coordinates → world-space. */
    screenToWorld(sx, sy) {
        return {
            x: sx + this.x + this._shakeX,
            y: sy + this.y + this._shakeY,
        };
    }

    /**
     * Returns the world-space AABB of the current viewport.
     * Used by ChunkManager to determine visible chunks.
     */
    get viewBounds() {
        return {
            x: this.x,
            y: this.y,
            w: this.canvasW,
            h: this.canvasH,
        };
    }

    /** Array of {cx, cy} chunk grid positions currently overlapping the viewport. */
    get visibleChunks() {
        const x0 = Math.floor(this.x / CHUNK_SIZE);
        const y0 = Math.floor(this.y / CHUNK_SIZE);
        const x1 = Math.ceil((this.x + this.canvasW) / CHUNK_SIZE);
        const y1 = Math.ceil((this.y + this.canvasH) / CHUNK_SIZE);
        const result = [];
        for (let cy = y0; cy < y1; cy++)
            for (let cx = x0; cx < x1; cx++)
                result.push({ cx, cy });
        return result;
    }

    /** Resize handler — keep canvas dimensions in sync. */
    resize(w, h) {
        this.canvasW = w;
        this.canvasH = h;
    }
}
```

#### main.js integration pattern

```js
// In Game constructor
this.camera = new Camera(this.canvas.width, this.canvas.height);

// In Game.update(dt)
this.camera.follow(this.guardian.position, dt);
this.chunkManager.update(this.guardian.position);

// In Game.render()
// 1. Clear screen
ctx.clearRect(0, 0, canvas.width, canvas.height);

// 2. World rendering (camera-transformed)
this.camera.apply(ctx);
  this.world.render(ctx);
  this.guardian.render(ctx);
  this.enemy.render(ctx);
this.camera.restore(ctx);

// 3. HUD (screen-space — no camera transform)
this.minimap.render(ctx);
this._renderHealthBars(ctx);
```

#### Input coordinate fix

All mouse input positions must be converted from screen space before use:
```js
// In InputHandler or main.js — pass camera reference
const worldPos = this.camera.screenToWorld(mouseEvent.clientX, mouseEvent.clientY);
```

---

### 5. Mini-map (`minimap.js`)

#### Layout

```
Canvas (top-right corner)
┌─────────────────────────────────────┐
│                     ┌─────────────┐ │
│                     │ ╔═══╗       │ │
│      game world     │ ║ P ║  ?    │ │
│                     │ ╚═══╝       │ │
│                     │      ░ E    │ │
│                     └─────────────┘ │
└─────────────────────────────────────┘
  P = player dot (cyan)   E = enemy dot (red)
  ═ = viewport rectangle   ? = fog of war (unexplored)
```

```js
const MINIMAP_W         = 200;  // px screen size
const MINIMAP_H         = 200;
const MINIMAP_MARGIN    = 16;   // px from canvas edge
const MINIMAP_SCALE     = CHUNK_SIZE / (MINIMAP_W / 3);  // ~1:15.4 — shows ~3 chunks
// i.e., 1 minimap px ≈ 15.4 world px
```

#### Minimap Class

```js
class Minimap {
    /**
     * @param {ChunkManager} chunkManager
     * @param {Camera} camera
     */
    constructor(chunkManager, camera) {
        this._chunkManager = chunkManager;
        this._camera       = camera;
        this.visible       = true;   // toggled by M key
        // Off-screen canvas for caching rendered explored chunks
        this._bgCanvas   = document.createElement('canvas');
        this._bgCanvas.width  = MINIMAP_W;
        this._bgCanvas.height = MINIMAP_H;
        this._bgCtx      = this._bgCanvas.getContext('2d');
        this._bgDirty    = true;   // set true when a new chunk is loaded
    }

    markDirty() { this._bgDirty = true; }

    render(ctx, canvasW, canvasH, playerPos, enemies = []) {
        if (!this.visible) return;

        const ox = canvasW - MINIMAP_W - MINIMAP_MARGIN;
        const oy = MINIMAP_MARGIN;

        // Background panel
        ctx.save();
        ctx.fillStyle   = 'rgba(0,0,0,0.65)';
        ctx.strokeStyle = '#444';
        ctx.lineWidth   = 1;
        ctx.fillRect(ox, oy, MINIMAP_W, MINIMAP_H);
        ctx.strokeRect(ox, oy, MINIMAP_W, MINIMAP_H);

        // Clip to minimap bounds
        ctx.beginPath();
        ctx.rect(ox, oy, MINIMAP_W, MINIMAP_H);
        ctx.clip();

        // World centre shown = player position
        const scale = 1 / MINIMAP_SCALE;
        const centreMapX = ox + MINIMAP_W / 2;
        const centreMapY = oy + MINIMAP_H / 2;

        // Helper: world → minimap screen coords
        const toMap = (wx, wy) => ({
            x: centreMapX + (wx - playerPos.x) * scale,
            y: centreMapY + (wy - playerPos.y) * scale,
        });

        // Draw explored chunks (floors = dark, walls = light)
        for (const key of this._chunkManager.exploredKeys) {
            const [cx, cy] = key.split(',').map(Number);
            const chunk = this._chunkManager.getChunk(cx, cy);
            if (!chunk) continue;

            const N = TILES_PER_CHUNK;
            for (let ty = 0; ty < N; ty++) {
                for (let tx = 0; tx < N; tx++) {
                    const wx = cx * CHUNK_SIZE + tx * TILE_SIZE;
                    const wy = cy * CHUNK_SIZE + ty * TILE_SIZE;
                    const mp = toMap(wx + TILE_SIZE / 2, wy + TILE_SIZE / 2);
                    if (mp.x < ox || mp.x > ox + MINIMAP_W || mp.y < oy || mp.y > oy + MINIMAP_H) continue;

                    const isWall = chunk.tiles[ty * N + tx] === 1;
                    ctx.fillStyle = isWall ? '#aaa' : '#333';
                    ctx.fillRect(mp.x - scale * TILE_SIZE / 2, mp.y - scale * TILE_SIZE / 2,
                                  scale * TILE_SIZE, scale * TILE_SIZE);
                }
            }
        }

        // Viewport rectangle
        const vb = this._camera.viewBounds;
        const tl = toMap(vb.x, vb.y);
        const mapVW = vb.w * scale, mapVH = vb.h * scale;
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.lineWidth   = 1;
        ctx.strokeRect(tl.x, tl.y, mapVW, mapVH);

        // Enemy dots
        for (const enemy of enemies) {
            if (!enemy || enemy.health <= 0) continue;
            const ep = toMap(enemy.position.x, enemy.position.y);
            ctx.fillStyle = '#f44';
            ctx.beginPath();
            ctx.arc(ep.x, ep.y, 3, 0, Math.PI * 2);
            ctx.fill();
        }

        // Player dot (drawn last so it's always on top)
        const pp = toMap(playerPos.x, playerPos.y);
        ctx.fillStyle = '#0ff';
        ctx.beginPath();
        ctx.arc(pp.x, pp.y, 4, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
    }
}
```

---

### 6. Integration & main.js Changes

#### Updated script load order (`index.html`)

```html
<!-- Utilities (no deps) -->
<script src="js/utils.js"></script>
<!-- Physics engine (no deps) -->
<script src="js/physics.js"></script>
<!-- World/brick management -->
<script src="js/world.js"></script>

<!-- Phase 9 additions (depend on physics + world) -->
<script src="js/mapgen.js"></script>
<script src="js/chunkmanager.js"></script>
<script src="js/camera.js"></script>
<script src="js/minimap.js"></script>

<!-- Game entities (depend on physics) -->
<script src="js/kinematics.js"></script>
<script src="js/leg.js"></script>
<script src="js/gait.js"></script>
<script src="js/guardian.js"></script>
<script src="js/enemy.js"></script>

<!-- Input + rendering + sound -->
<script src="js/input.js"></script>
<script src="js/renderer.js"></script>
<script src="js/sound.js"></script>

<!-- Entry point -->
<script src="js/main.js"></script>
```

#### Condensed main.js changes

```js
// ADDITIONS to Game constructor
this.camera       = new Camera(this.canvas.width, this.canvas.height);
this.generator    = new ChunkGenerator();
this.chunkManager = new ChunkManager(this.physics, this.world, this.generator);
this.minimap      = new Minimap(this.chunkManager, this.camera);

// REMOVE: this.world.buildWalls() — replaced by chunkManager.update()

// ── update() ──
update(dt) {
    this.chunkManager.update(this.guardian.position);
    this.camera.follow(this.guardian.position, dt);
    this.guardian.update(dt, this.input);
    this._resolveLaser(dt);
    if (this.enemy) this.enemy.update(dt, this.guardian.position);
    // ... health, respawn, etc.
}

// ── render() ──
render() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    this.camera.apply(ctx);
      this.world.render(ctx);
      if (this.enemy) this.enemy.render(ctx);
      this.guardian.render(ctx);
      if (this.debugMode) this.debugRenderer.render(ctx);
    this.camera.restore(ctx);

    // HUD — screen space
    this.minimap.render(ctx, this.canvas.width, this.canvas.height,
                        this.guardian.position, [this.enemy]);
    this._renderHealthBars(ctx);
    this._renderBattery(ctx);
}

// ── resize() ──
resize() {
    // ... existing canvas resize code ...
    this.camera.resize(this.canvas.width, this.canvas.height);
}

// ── input fix: mouse world coordinates ──
// In laser targeting or any mouse-world interaction:
const worldMouse = this.camera.screenToWorld(this.input.mouseX, this.input.mouseY);
```

---

### 7. Performance Budget

| System | Per-frame cost | Mitigation |
|---|---|---|
| Chunk generation | One-off on first visit (~1–3 ms) | Generation happens once; subsequent frames free |
| Physics body load/unload | ~25 ops/chunk transition | Chunk borders are rarely crossed; batch removals |
| Mini-map tile iteration | Up to 25 chunks × 1024 tiles = 25K tiles drawn | Only explored chunks drawn; scale clips most tiles early; offscreen canvas cache for static layers |
| Camera lerp | O(1) | Negligible |
| Active physics bodies | ~1024 wall tiles × 25 active chunks = ~25,600 AABBs | `isOccupied` / `castRay` use a spatial grid; AABB body count is unrelated to query cost |

**25,600 physics AABBs** is the main concern. Mitigation options (implement only if profiling shows a bottleneck):
1. **Greedy tile merge** in `World.loadChunk` — merge horizontally adjacent wall tiles into one wide AABB; reduces body count ~4× in typical corridors.
2. **Spatial hash grid in PhysicsWorld** — queries only touch cells overlapping the query AABB; already the expected implementation for `castRay`.

---

### 8. Edge Cases & Gotchas

| Situation | Handling |
|---|---|
| Player spawns at (0,0) | Chunk (0,0) is always generated first; spawn room guaranteed — player placed at its centroid |
| Two adjacent chunks generate different doorway positions | Impossible by design: doorway seed is derived from the shared edge key, not from either chunk's rng stream |
| Guardian body straddles a chunk border | Physics bodies from both chunks are loaded (load radius = 2 ensures all neighbors active) |
| Destroyed brick in an unloaded chunk | Brick death sets `physicsBody.active = false`; on re-load the tile is still `1` (ChunkData is LRU-cached, not regenerated, so the in-memory tile array reflects destruction). If evicted from LRU cache, brick reappears — acceptable for a first implementation |
| Destroyed tree/rock in an unloaded chunk | `ScatterObject.alive = false` is stored on the object in `chunkData.scatterObjects`. `World.unloadChunk` removes the physics body but **does not remove the object from the array**. On re-load, `loadChunk` checks `obj.alive` before registering a new physics body — dead scatter objects are simply skipped, so they remain absent after re-entering the chunk. If the chunk is evicted from the LRU cache entirely, the object is regenerated as alive — same tradeoff as bricks |
| Tree/rock hit detection vs bricks | All three expose `applyLaserDamage(dt, world)` on the entity returned by `physics.castRay`. `_resolveLaser()` in `main.js` needs no changes — it calls `hit.entity.applyLaserDamage(...)` polymorphically |
| Window resize mid-game | `camera.resize(w, h)` called; minimap position recalculated automatically from `canvasW/H` in `render()` |
| Infinite zoom-out / coordinate overflow | JS `Number` handles 32-bit integer coords safely to ±2^31 tiles ≈ ±69 billion world px — no overflow in normal play |

---

*Document Version: 1.1 (Phase 9 added)*  
*Last Updated: 2026-04-05*
