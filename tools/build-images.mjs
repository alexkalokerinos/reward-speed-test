// Downloads each image listed in tools/images.json from the live site (read-only GET)
// and writes resized WebP copies to img/<name>-<width>.webp. Runs inside GitHub Actions.
// "animated": true keeps GIF animation (as animated WebP). SVGs are rasterised.
import fs from 'node:fs/promises';
import sharp from 'sharp';

const list = JSON.parse(await fs.readFile('tools/images.json', 'utf8'));
await fs.mkdir('img', { recursive: true });
let before = 0, after = 0, skipped = 0;
for (const { url, name, widths, animated } of list) {
  let res;
  try { res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (speed-test mockup build)' } }); }
  catch (e) { console.log(`SKIP (${e.message}) ${url}`); skipped++; continue; }
  if (!res.ok) { console.log(`SKIP ${res.status} ${url}`); skipped++; continue; }
  const buf = Buffer.from(await res.arrayBuffer());
  before += buf.length;
  const opts = /\.svg$/i.test(url) ? { density: 300 } : { animated: !!animated };
  for (const w of widths) {
    try {
      const out = await sharp(buf, opts)
        .resize({ width: w, withoutEnlargement: !/\.svg$/i.test(url) })
        .webp({ quality: 78, effort: 6 })
        .toBuffer();
      await fs.writeFile(`img/${name}-${w}.webp`, out);
      after += out.length;
      console.log(`${(buf.length / 1024).toFixed(0).padStart(6)} KB -> ${(out.length / 1024).toFixed(0).padStart(5)} KB  ${name}-${w}.webp`);
    } catch (e) { console.log(`FAIL ${name}-${w}: ${e.message}`); skipped++; }
  }
}
console.log(`\nOriginals: ${(before / 1024).toFixed(0)} KB   WebP total (all sizes): ${(after / 1024).toFixed(0)} KB   Skipped/failed: ${skipped}`);
