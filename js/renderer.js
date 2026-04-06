/**
 * Debug Renderer
 * Utilities for debugging visualization
 */

class DebugRenderer {
  /**
   * Draw a crosshair at position
   */
  static drawCrosshair(ctx, position, size = 10, color = 'red') {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    
    ctx.beginPath();
    ctx.moveTo(position.x - size, position.y);
    ctx.lineTo(position.x + size, position.y);
    ctx.moveTo(position.x, position.y - size);
    ctx.lineTo(position.x, position.y + size);
    ctx.stroke();
    
    ctx.restore();
  }
  
  /**
   * Draw a circle outline
   */
  static drawCircle(ctx, center, radius, color = 'blue', lineWidth = 1) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.setLineDash([5, 5]);
    
    ctx.beginPath();
    ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
    ctx.stroke();
    
    ctx.setLineDash([]);
    ctx.restore();
  }
  
  /**
   * Draw text at position
   */
  static drawText(ctx, text, x, y, color = 'black', fontSize = 14) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.font = `${fontSize}px monospace`;
    ctx.fillText(text, x, y);
    ctx.restore();
  }
  
  /**
   * Draw a vector as an arrow
   */
  static drawVector(ctx, from, to, color = 'green', lineWidth = 2) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lineWidth;
    
    // Draw line
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    
    // Draw arrowhead
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    const headLength = 10;
    
    ctx.beginPath();
    ctx.moveTo(to.x, to.y);
    ctx.lineTo(
      to.x - headLength * Math.cos(angle - Math.PI / 6),
      to.y - headLength * Math.sin(angle - Math.PI / 6)
    );
    ctx.lineTo(
      to.x - headLength * Math.cos(angle + Math.PI / 6),
      to.y - headLength * Math.sin(angle + Math.PI / 6)
    );
    ctx.closePath();
    ctx.fill();
    
    ctx.restore();
  }
}
