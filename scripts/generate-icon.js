const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// CRC32 table
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
  }
  crcTable[i] = c;
}

function crc32(buf) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) {
    crc = crcTable[(crc ^ buf[i]) & 0xFF] ^ (crc >>> 8);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function createPngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  
  const toCrc = Buffer.concat([typeBuf, data]);
  const crcVal = crc32(toCrc);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crcVal, 0);
  
  return Buffer.concat([lenBuf, toCrc, crcBuf]);
}

function generatePng(size) {
  // RGBA buffer: size * size * 4
  const rawData = Buffer.alloc(size * (size * 4 + 1));
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.36; // circle radius
  const strokeWidth = Math.max(2, size * 0.07);

  // Checkmark segments from (p1 to p2) and (p2 to p3)
  // Relative coordinates normalized to [-1, 1] inside radius
  const p1 = { x: cx - radius * 0.42, y: cy + radius * 0.05 };
  const p2 = { x: cx - radius * 0.08, y: cy + radius * 0.40 };
  const p3 = { x: cx + radius * 0.48, y: cy - radius * 0.35 };
  const checkStroke = Math.max(1.5, size * 0.075);

  function distToSegment(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    if (l2 === 0) return Math.hypot(px - ax, py - ay);
    let t = ((px - ax) * dx + (py - ay) * dy) / l2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  for (let y = 0; y < size; y++) {
    const rowOffset = y * (size * 4 + 1);
    rawData[rowOffset] = 0; // Filter byte 0 (None)
    
    for (let x = 0; x < size; x++) {
      const pixelOffset = rowOffset + 1 + x * 4;
      
      // Black background
      let r = 0, g = 0, b = 0, a = 255;
      
      const distFromCenter = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      
      // Circular ring antialiasing
      // Circle stroke center is at `radius`
      const distToRing = Math.abs(distFromCenter - radius);
      let ringAlpha = 0;
      if (distToRing < strokeWidth / 2 + 0.8) {
        ringAlpha = Math.max(0, Math.min(1, (strokeWidth / 2 + 0.8 - distToRing) / 1.0));
      }

      // Checkmark antialiasing
      const d1 = distToSegment(x + 0.5, y + 0.5, p1.x, p1.y, p2.x, p2.y);
      const d2 = distToSegment(x + 0.5, y + 0.5, p2.x, p2.y, p3.x, p3.y);
      const distToCheck = Math.min(d1, d2);
      let checkAlpha = 0;
      if (distToCheck < checkStroke / 2 + 0.8) {
        checkAlpha = Math.max(0, Math.min(1, (checkStroke / 2 + 0.8 - distToCheck) / 1.0));
      }

      // Combine ring and checkmark (pure white #FFFFFF)
      const fgAlpha = Math.max(ringAlpha, checkAlpha);
      
      r = Math.round(255 * fgAlpha);
      g = Math.round(255 * fgAlpha);
      b = Math.round(255 * fgAlpha);
      a = 255; // solid black background with white glyph

      rawData[pixelOffset] = r;
      rawData[pixelOffset + 1] = g;
      rawData[pixelOffset + 2] = b;
      rawData[pixelOffset + 3] = a;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // 8 bits per channel
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const sig = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
  const ihdrChunk = createPngChunk('IHDR', ihdr);
  const idatChunk = createPngChunk('IDAT', zlib.deflateSync(rawData, { level: 9 }));
  const iendChunk = createPngChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([sig, ihdrChunk, idatChunk, iendChunk]);
}

function createIco(pngBuffersWithSize) {
  // ICO header: 6 bytes
  const count = pngBuffersWithSize.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // 1 = ICO
  header.writeUInt16LE(count, 4); // number of images

  let offset = 6 + count * 16;
  const entries = [];
  const imageBuffers = [];

  for (const { size, buffer } of pngBuffersWithSize) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size; // width
    entry[1] = size >= 256 ? 0 : size; // height
    entry[2] = 0; // color palette count
    entry[3] = 0; // reserved
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(buffer.length, 8); // size of image data
    entry.writeUInt32LE(offset, 12); // offset of image data

    entries.push(entry);
    imageBuffers.push(buffer);
    offset += buffer.length;
  }

  return Buffer.concat([header, ...entries, ...imageBuffers]);
}

// Generate icons
const sizes = [16, 32, 48, 64, 128, 256];
const pngs = sizes.map(size => ({ size, buffer: generatePng(size) }));

const publicDir = path.join(__dirname, '..', 'public');
if (!fs.existsSync(publicDir)) fs.mkdirSync(publicDir, { recursive: true });

// Save 256x256 PNG as icon.png
const png256 = pngs.find(p => p.size === 256).buffer;
fs.writeFileSync(path.join(publicDir, 'icon.png'), png256);
fs.writeFileSync(path.join(publicDir, 'favicon.png'), png256);

// Save multi-res ICO as icon.ico
const icoBuffer = createIco(pngs);
fs.writeFileSync(path.join(publicDir, 'icon.ico'), icoBuffer);
fs.writeFileSync(path.join(publicDir, 'favicon.ico'), icoBuffer);

// Also copy to root assets if needed
const buildDir = path.join(__dirname, '..', 'build');
if (!fs.existsSync(buildDir)) fs.mkdirSync(buildDir, { recursive: true });
fs.writeFileSync(path.join(buildDir, 'icon.ico'), icoBuffer);
fs.writeFileSync(path.join(buildDir, 'icon.png'), png256);

console.log('Successfully generated Min Tasker icons in /public and /build: icon.png and icon.ico (16, 32, 48, 64, 128, 256)');
