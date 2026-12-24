import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

// Generate 192x192, 512x512, and maskable icons
const sizes = [192, 512];
const sizesMap = {
  192: 'icon-192',
  512: 'icon-512',
};

const maskableSizes = [192, 512];

async function generateIcon(name, size) {
  const outputPath = path.join(process.cwd(), 'public', 'studio', 'icons', `${name}-${size}.png`);
  const placeholderPath = path.join(process.cwd(), 'public', 'studio', 'icons', 'placeholder.png');
  await sharp(placeholderPath)
    .resize(size, size)
    .png()
    .toFile(outputPath);
  console.log(`Generated ${outputPath}`);
}

async function main() {
  const iconNames = ['icon', 'badge'];
  for (const name of iconNames) {
    for (const size of sizes) {
      await generateIcon(name, size);
    }
    for (const size of maskableSizes) {
      await generateIcon(`${name}-maskable`, size);
    }
  }
  process.exit(0);
}

main();