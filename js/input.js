/**
 * Input Handler  
 * Manages keyboard and mouse input
 */

class InputHandler {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = {
      up: false,
      down: false,
      left: false,
      right: false,
      fire: false,
      debug: false,
      testMode: false,
      stepDebug: false
    };
    
    this.mouse = {
      x: 0,
      y: 0,
      isDown: false,
      worldX: 0,
      worldY: 0
    };
    
    this.keyMap = {
      'ArrowUp': 'up',
      'KeyW': 'up',
      'ArrowDown': 'down',
      'KeyS': 'down',
      'ArrowLeft': 'left',
      'KeyA': 'left',
      'ArrowRight': 'right',
      'KeyD': 'right',
      'Backquote': 'debug',
      'KeyT': 'testMode',
      'KeyG': 'stepDebug',
      'Space': 'fire'
    };
    
    // Event system
    this.listeners = {};
    
    this.setupEventListeners();
  }
  
  // Event emitter methods
  on(event, callback) {
    if (!this.listeners[event]) {
      this.listeners[event] = [];
    }
    this.listeners[event].push(callback);
  }
  
  emit(event, data) {
    if (this.listeners[event]) {
      this.listeners[event].forEach(callback => callback(data));
    }
  }
  
  setupEventListeners() {
    window.addEventListener('keydown', (e) => {
      const action = this.keyMap[e.code];
      if (action) {
        if (action === 'debug' || action === 'testMode' || action === 'stepDebug') {
          // Only toggle on initial press, not on key repeat
          if (!e.repeat) {
            this.keys[action] = !this.keys[action];
            // Emit toggle events
            if (action === 'debug') {
              this.emit('debugToggle', this.keys[action]);
            } else if (action === 'testMode') {
              this.emit('testModeToggle', this.keys[action]);
            } else if (action === 'stepDebug') {
              this.emit('stepDebugToggle', this.keys[action]);
            }
          }
        } else if (this.keys.stepDebug && (action === 'up' || action === 'down')) {
          // In step debug mode, arrows trigger single-step advances
          if (!e.repeat) {
            this.emit('stepAdvance', action === 'up' ? -1 : 1);
          }
        } else {
          this.keys[action] = true;
        }
        e.preventDefault();
      }
    });
    
    window.addEventListener('keyup', (e) => {
      const action = this.keyMap[e.code];
      if (action && action !== 'debug' && action !== 'testMode' && action !== 'stepDebug') {
        this.keys[action] = false;
        e.preventDefault();
      }
    });
    
    this.canvas.addEventListener('mousemove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      this.mouse.x = e.clientX - rect.left;
      this.mouse.y = e.clientY - rect.top;
      this.mouse.worldX = this.mouse.x;
      this.mouse.worldY = this.mouse.y;
    });
    
    this.canvas.addEventListener('mousedown', (e) => {
      this.mouse.isDown = true;
      e.preventDefault();
    });
    
    this.canvas.addEventListener('mouseup', (e) => {
      this.mouse.isDown = false;
      e.preventDefault();
    });
    
    this.canvas.addEventListener('mouseleave', () => {
      this.mouse.isDown = false;
    });
  }
  
  isPressed(action) {
    return this.keys[action] || false;
  }
  
  getAxis(axis) {
    if (axis === 'horizontal') {
      let value = 0;
      if (this.keys.left) value -= 1;
      if (this.keys.right) value += 1;
      return value;
    } else if (axis === 'vertical') {
      let value = 0;
      if (this.keys.up) value -= 1;
      if (this.keys.down) value += 1;
      return value;
    }
    return 0;
  }
  
  getMousePosition() {
    return {
      x: this.mouse.worldX,
      y: this.mouse.worldY
    };
  }
  
  getState() {
    return { 
      ...this.keys,
      mouse: { ...this.mouse }
    };
  }
  
  getMouseWorld() {
    return { x: this.mouse.worldX, y: this.mouse.worldY };
  }
  
  setKeyState(key, value) {
    if (this.keys.hasOwnProperty(key)) {
      this.keys[key] = value;
    }
  }
}
