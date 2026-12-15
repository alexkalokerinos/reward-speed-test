// Downloads each image listed in tools/images.json from the live site (read-only GET)
// and writes resized WebP copies to _site/img/<name>-<width>.webp. Runs inside GitHub Actions.
// "animated": true keeps GIF animation (as animated WebP). SVGs are rasterised.
import fs from 'node:fs/promises';
import sharp from 'sharp';

const OUT = process.env.OUT_DIR || '_site';
const list = JSON.parse(await fs.readFile('tools/images.json', 'utf8'));
const ICACHE = '.cache/img';
await fs.mkdir(`${OUT}/img`, { recursive: true });
await fs.mkdir(ICACHE, { recursive: true });
let reused = 0;
let before = 0, after = 0, skipped = 0;
// 6 downloads at a time (sub-category pages add a lot of product images)
const queue = [...list];
await Promise.all(Array.from({ length: 6 }, async () => { for (let item; (item = queue.shift());) await one(item); }));
// converted images are kept in .cache/img between runs; only new ones are downloaded (REFRESH=all redoes them all)
async function one({ url, name, widths, animated }) {
  if (process.env.REFRESH !== 'all') {
    try { for (const w of widths) await fs.copyFile(`${ICACHE}/${name}-${w}.webp`, `${OUT}/img/${name}-${w}.webp`); reused++; return; } catch {}
  }
  let res;
  try { res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (speed-test mockup build)' } }); }
  catch (e) { console.log(`SKIP (${e.message}) ${url}`); skipped++; return; }
  if (!res.ok) { console.log(`SKIP ${res.status} ${url}`); skipped++; return; }
  const buf = Buffer.from(await res.arrayBuffer());
  before += buf.length;
  const opts = /\.svg$/i.test(url) ? { density: 300 } : { animated: !!animated };
  for (const w of widths) {
    try {
      const out = await sharp(buf, opts).resize({ width: w, withoutEnlargement: !/\.svg$/i.test(url) }).webp({ quality: 78, effort: 4 }).toBuffer();
      await fs.writeFile(`${OUT}/img/${name}-${w}.webp`, out);
      await fs.writeFile(`${ICACHE}/${name}-${w}.webp`, out);
      after += out.length;
    } catch (e) { console.log(`FAIL ${name}-${w}: ${e.message}`); skipped++; }
  }
}
console.log(`Images: ${list.length} (${reused} reused from cache)   new originals ${(before / 1024).toFixed(0)} KB -> WebP (all sizes) ${(after / 1024).toFixed(0)} KB   skipped/failed: ${skipped}`);
