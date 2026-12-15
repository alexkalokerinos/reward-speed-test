// Downloads each image listed in tools/images.json from the live site (read-only GET)
// and writes resized WebP copies to img/<name>-<width>.webp. Runs inside GitHub Actions.
import fs from 'node:fs/promises';
import sharp from 'sharp';

const list = JSON.parse(await fs.readFile('tools/images.json', 'utf8'));
await fs.mkdir('img', { recursive: true });
let before = 0, after = 0;
for (const { url, name, widths } of list) {
  let res;
  try { res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (speed-test mockup build)' } }); }
  catch (e) { console.log(`SKIP (${e.message}) ${url}`); continue; }
  if (!res.ok) { console.log(`SKIP ${res.status} ${url}`); continue; }
  const buf = Buffer.from(await res.arrayBuffer());
  before += buf.length;
  for (const w of widths) {
    const out = await sharp(buf, { animated: false })
      .resize({ width: w, withoutEnlargement: true })
      .webp({ quality: 78, effort: 6 })
      .toBuffer();
    await fs.writeFile(`img/${name}-${w}.webp`, out);
    after += out.length;
    console.log(`${(buf.length / 1024).toFixed(0).padStart(6)} KB -> ${(out.length / 1024).toFixed(0).padStart(5)} KB  ${name}-${w}.webp`);
  }
}
console.log(`\nOriginals: ${(before / 1024).toFixed(0)} KB   WebP total (all sizes): ${(after / 1024).toFixed(0)} KB`);
