/**
 * ASCILINE direct-grid game adapter
 * Uses the colored glyph-grid rendering model from YusufB5/ASCILINE.
 * Original project: https://github.com/YusufB5/ASCILINE
 * Copyright (c) 2026 YusufB5. See ASCILINE-LICENSE.txt.
 */
(function (global) {
  'use strict';

  class AscilineSurface {
    constructor(canvas, options = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.width = options.width || canvas.width;
      this.height = options.height || canvas.height;
      this.cols = options.cols || 138;
      this.rows = options.rows || 78;
      this.pixelMode = options.pixelMode === true;
      this.mode = options.mode || (this.pixelMode ? 5 : 3);
      this.background = options.background || '#080216';
      this.fps = options.fps || 30;
      this.frameInterval = 1000 / this.fps;
      this.lastRender = 0;
      this.forceNext = true;
      this.cellW = this.width / this.cols;
      this.cellH = this.height / this.rows;
      this.fontSize = Math.ceil(this.cellH * 1.18);
      this.canvas.width = this.pixelMode ? this.cols : this.width;
      this.canvas.height = this.pixelMode ? this.rows : this.height;
      this.canvas.style.imageRendering = this.pixelMode ? 'pixelated' : '';
      this.chars = new Array(this.cols * this.rows).fill(' ');
      this.colors = new Array(this.cols * this.rows).fill('#ffffff');
      this.pixelBuffer = this.pixelMode ? new Int32Array(this.cols * this.rows).fill(-1) : null;
      this.imageData = this.pixelMode ? this.ctx.createImageData(this.cols, this.rows) : null;
      this.textCommands = [];
      this.colorCache = new Map();
      this.xPos = new Float32Array(this.cols);
      this.yPos = new Float32Array(this.rows);
      for (let col = 0; col < this.cols; col++) this.xPos[col] = col * this.cellW;
      for (let row = 0; row < this.rows; row++) this.yPos[row] = row * this.cellH;
      this.ctx.textBaseline = 'top';
      this.ctx.font = `900 ${this.fontSize}px "Courier New", monospace`;
    }

    beginFrame(background = this.background) {
      this.background = background;
      if (this.pixelMode) {
        this.pixelBuffer.fill(-1);
        this.textCommands.length = 0;
      } else {
        this.chars.fill(' ');
      }
      return this;
    }

    toCol(x) { return Math.floor(x / this.cellW); }
    toRow(y) { return Math.floor(y / this.cellH); }

    cell(col, row, glyph = '#', color = '#ffffff') {
      if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) return;
      const index = row * this.cols + col;
      if (this.pixelMode) {
        this.pixelBuffer[index] = this.parseColor(color);
        return;
      }
      this.chars[index] = glyph[0] || ' ';
      this.colors[index] = color;
    }

    parseColor(color) {
      if (typeof color === 'number') return color;
      if (this.colorCache.has(color)) return this.colorCache.get(color);
      let packed = 0xffffff;
      if (typeof color === 'string' && color.startsWith('#')) {
        const hex = color.slice(1);
        if (hex.length === 3) packed = parseInt(hex.split('').map(char => char + char).join(''), 16);
        else if (hex.length >= 6) packed = parseInt(hex.slice(0, 6), 16);
      } else if (typeof color === 'string') {
        const match = color.match(/\d+/g);
        if (match?.length >= 3) packed = (Number(match[0]) << 16) | (Number(match[1]) << 8) | Number(match[2]);
      }
      this.colorCache.set(color, packed);
      return packed;
    }

    point(x, y, glyph = '#', color = '#ffffff') {
      this.cell(this.toCol(x), this.toRow(y), glyph, color);
    }

    rect(x, y, width, height, glyph = '#', color = '#ffffff') {
      const left = this.toCol(x);
      const right = this.toCol(x + width - 1);
      const top = this.toRow(y);
      const bottom = this.toRow(y + height - 1);
      for (let row = top; row <= bottom; row++) {
        for (let col = left; col <= right; col++) this.cell(col, row, glyph, color);
      }
    }

    frame(x, y, width, height, glyph = '#', color = '#ffffff') {
      const left = this.toCol(x);
      const right = this.toCol(x + width);
      const top = this.toRow(y);
      const bottom = this.toRow(y + height);
      for (let col = left; col <= right; col++) { this.cell(col, top, glyph, color); this.cell(col, bottom, glyph, color); }
      for (let row = top; row <= bottom; row++) { this.cell(left, row, glyph, color); this.cell(right, row, glyph, color); }
    }

    line(x1, y1, x2, y2, glyph = '/', color = '#ffffff') {
      let col1 = this.toCol(x1);
      let row1 = this.toRow(y1);
      const col2 = this.toCol(x2);
      const row2 = this.toRow(y2);
      const dx = Math.abs(col2 - col1);
      const sx = col1 < col2 ? 1 : -1;
      const dy = -Math.abs(row2 - row1);
      const sy = row1 < row2 ? 1 : -1;
      let error = dx + dy;
      while (true) {
        this.cell(col1, row1, glyph, color);
        if (col1 === col2 && row1 === row2) break;
        const twice = error * 2;
        if (twice >= dy) { error += dy; col1 += sx; }
        if (twice <= dx) { error += dx; row1 += sy; }
      }
    }

    circle(cx, cy, radius, glyph = 'o', color = '#ffffff', filled = false) {
      const left = this.toCol(cx - radius);
      const right = this.toCol(cx + radius);
      const top = this.toRow(cy - radius);
      const bottom = this.toRow(cy + radius);
      const rx = Math.max(1, radius / this.cellW);
      const ry = Math.max(1, radius / this.cellH);
      const centerCol = cx / this.cellW;
      const centerRow = cy / this.cellH;
      for (let row = top; row <= bottom; row++) {
        for (let col = left; col <= right; col++) {
          const distance = Math.sqrt(((col - centerCol) / rx) ** 2 + ((row - centerRow) / ry) ** 2);
          if ((filled && distance <= 1) || (!filled && distance >= .77 && distance <= 1.18)) this.cell(col, row, glyph, color);
        }
      }
    }

    text(x, y, value, color = '#ffffff', align = 'left') {
      const string = String(value);
      if (this.pixelMode) {
        this.textCommands.push({ x: x / this.cellW, y: y / this.cellH, value: string, color, align });
        return;
      }
      let col = this.toCol(x);
      const row = this.toRow(y);
      if (align === 'center') col -= Math.floor(string.length / 2);
      if (align === 'right') col -= string.length;
      for (let index = 0; index < string.length; index++) this.cell(col + index, row, string[index], color);
    }

    drawSprite(sprite, centerX, topY, scale = 1, flip = false) {
      if (!sprite) return;
      const startCol = this.toCol(centerX) - Math.floor(sprite.cols * scale / 2);
      const startRow = this.toRow(topY);
      for (let row = 0; row < sprite.rows; row++) {
        for (let col = 0; col < sprite.cols; col++) {
          const sourceCol = flip ? sprite.cols - col - 1 : col;
          const pixel = sprite.cells[row * sprite.cols + sourceCol];
          if (!pixel || pixel.glyph === ' ') continue;
          for (let sy = 0; sy < scale; sy++) {
            for (let sx = 0; sx < scale; sx++) this.cell(startCol + col * scale + sx, startRow + row * scale + sy, pixel.glyph, pixel.color);
          }
        }
      }
    }

    render(now = performance.now()) {
      if (!this.forceNext && now - this.lastRender < this.frameInterval) return false;
      this.forceNext = false;
      this.lastRender = now;
      const ctx = this.ctx;
      if (this.pixelMode) {
        const data = this.imageData.data;
        const background = this.parseColor(this.background);
        const br = background >> 16 & 255;
        const bg = background >> 8 & 255;
        const bb = background & 255;
        for (let index = 0, offset = 0; index < this.pixelBuffer.length; index++, offset += 4) {
          const packed = this.pixelBuffer[index] < 0 ? background : this.pixelBuffer[index];
          data[offset] = packed < 0 ? br : packed >> 16 & 255;
          data[offset + 1] = packed < 0 ? bg : packed >> 8 & 255;
          data[offset + 2] = packed < 0 ? bb : packed & 255;
          data[offset + 3] = 255;
        }
        ctx.putImageData(this.imageData, 0, 0);
        ctx.textBaseline = 'top';
        ctx.font = '900 5px "Courier New", monospace';
        for (const command of this.textCommands) {
          ctx.fillStyle = command.color;
          ctx.textAlign = command.align;
          ctx.fillText(command.value, command.x, command.y);
        }
        ctx.textAlign = 'left';
        return true;
      }
      ctx.fillStyle = this.background;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.font = `900 ${this.fontSize}px "Courier New", monospace`;
      ctx.textBaseline = 'top';
      let previousColor = '';
      for (let index = 0; index < this.chars.length; index++) {
        const glyph = this.chars[index];
        if (glyph === ' ') continue;
        const color = this.colors[index];
        if (color !== previousColor) { ctx.fillStyle = color; previousColor = color; }
        const row = Math.floor(index / this.cols);
        const col = index - row * this.cols;
        ctx.fillText(glyph, this.xPos[col], this.yPos[row]);
      }
      return true;
    }

    forceRender() { this.forceNext = true; }
  }

  global.AsciLine = Object.freeze({ AscilineSurface, version: 'direct-grid-1.0.0' });
})(window);
