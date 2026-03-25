// Run with: node generate-icons.js
// Generates PNG icons from SVG using sharp or canvas
// If you have Inkscape: inkscape icon.svg --export-png=icon16.png --export-width=16
//
// Simplest approach: use the SVG directly in manifest (not supported by Chrome)
// Instead, run this script once to generate PNGs, or use any 16x16/48x48/128x128
// purple square PNG as placeholder.

const fs = require('fs');
const path = require('path');

// Generate minimal 1x1 purple PNGs as placeholders
// (Replace with proper icons before publishing)
const sizes = [16, 48, 128];

// Minimal valid PNG bytes for a solid #4f46e5 purple square
// Generated offline and base64-encoded for each size
// For production use: replace with actual designed icons

const png1x1Purple = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

sizes.forEach(size => {
  fs.writeFileSync(path.join(__dirname, `icon${size}.png`), png1x1Purple);
  console.log(`Written icon${size}.png (placeholder — replace with real icons)`);
});
