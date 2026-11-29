// Downloads buildings, building parts, parks and trees near the river from OpenStreetMap
// into data/osm/ (not committed). Needs src/data/river.json (run build-river.mjs first).
// Run:  node scripts/fetch-buildings.mjs   then:  node scripts/build-city.mjs
// Data © OpenStreetMap contributors, ODbL.
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const river = JSON.parse(await readFile('src/data/river.json', 'utf8'));
const { origin } = river;
const KX = 111320 * Math.cos((origin.lat * Math.PI) / 180);
const KZ = 110574;
const unproj = ([x, z]) => [origin.lat - z / KZ, origin.lon + x / KX];

// the centreline every ~250 m as an Overpass "around" polyline
const pts = river.samples.filter((_, i) => i % 25 === 0 || i === river.samples.length - 1);
const line = pts.map((p) => unproj(p).map((v) => v.toFixed(5)).join(',')).join(',');
const R = 520; // metres from the centreline (river half-width plus ~350 m of city)

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];
const A = `(around:${R},${line})`;
const QUERIES = {
  buildings: `[out:json][timeout:300];(way["building"]${A};relation["building"]["type"="multipolygon"]${A};);out geom;`,
  parts: `[out:json][timeout:300];(way["building:part"]${A};relation["building:part"]${A};);out geom;`,
  green: `[out:json][timeout:200];(way["leisure"~"^(park|garden|pitch)$"]${A};way["landuse"~"^(grass|recreation_ground|village_green)$"]${A};);out geom;`,
  trees: `[out:json][timeout:200];node["natural"="tree"]${A};out;`,
  roads: `[out:json][timeout:240];way["highway"~"^(trunk|primary|secondary|tertiary|unclassified|residential|living_street|pedestrian|service)$"]${A};out geom tags;`,
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function run(name, query) {
  for (let attempt = 0; attempt < 4; attempt++) {
    for (const ep of ENDPOINTS) {
      try {
        const res = await fetch(ep, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'clean-the-thames-data-script/0.1' },
          body: new URLSearchParams({ data: query }),
          signal: AbortSignal.timeout(320_000),
        });
        const text = await res.text();
        if (!res.ok || !text.trimStart().startsWith('{')) throw new Error(`${res.status} ${text.slice(0, 60)}`);
        const json = JSON.parse(text);
        if (json.remark && /error|timed out/i.test(json.remark)) throw new Error(json.remark.slice(0, 80));
        await writeFile(`data/osm/${name}.json`, text);
        console.log(`${name}: ${json.elements.length} elements (${(text.length / 1e6).toFixed(1)} MB) from ${new URL(ep).host}`);
        return;
      } catch (e) {
        console.warn(`${name}: ${new URL(ep).host} failed (${String(e.message).split('\n')[0]})`);
      }
    }
    await sleep(8000 * (attempt + 1));
  }
  throw new Error(`Could not download ${name}`);
}

await mkdir('data/osm', { recursive: true });
const only = process.argv.slice(2);
for (const [name, q] of Object.entries(QUERIES)) if (!only.length || only.includes(name)) await run(name, q);
