// Downloads foreshore access points near the river walls from OpenStreetMap into data/osm/access.json:
// slipways, causeways, named river stairs and any steps close to the river.
// Run:  node scripts/fetch-access.mjs   then:  node scripts/build-river.mjs
// Data © OpenStreetMap contributors, ODbL.
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const river = JSON.parse(await readFile('src/data/river.json', 'utf8'));
const { origin } = river;
const KX = 111320 * Math.cos((origin.lat * Math.PI) / 180);
const KZ = 110574;
const unproj = ([x, z]) => [origin.lat - z / KZ, origin.lon + x / KX];
const pts = river.samples.filter((_, i) => i % 20 === 0 || i === river.samples.length - 1);
const line = pts.map((p) => unproj(p).map((v) => v.toFixed(5)).join(',')).join(',');
const A = `(around:230,${line})`; // river half-width (≤165 m) plus a margin either side of the wall

const query = `[out:json][timeout:240];(
  way["leisure"="slipway"]${A}; node["leisure"="slipway"]${A}; way["man_made"="slipway"]${A};
  way["highway"="steps"]${A}; way["man_made"="causeway"]${A}; way["highway"]["name"~"[Cc]auseway|[Ss]lipway|[Ss]tairs"]${A};
  node["waterway"="access_point"]${A}; node["leisure"="slipway"]${A};
);out geom tags;`;

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await mkdir('data/osm', { recursive: true });
for (let attempt = 0; attempt < 4; attempt++) {
  for (const ep of ENDPOINTS) {
    try {
      const res = await fetch(ep, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'clean-the-thames-data-script/0.1' },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(260_000),
      });
      const text = await res.text();
      if (!res.ok || !text.trimStart().startsWith('{')) throw new Error(`${res.status} ${text.slice(0, 60)}`);
      await writeFile('data/osm/access.json', text);
      console.log(`access: ${JSON.parse(text).elements.length} elements from ${new URL(ep).host}`);
      process.exit(0);
    } catch (e) {
      console.warn(`access: ${new URL(ep).host} failed (${String(e.message).split('\n')[0]})`);
    }
  }
  await sleep(8000 * (attempt + 1));
}
process.exit(1);
