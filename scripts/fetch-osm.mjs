// Downloads the OpenStreetMap data the river model is built from, into data/osm/ (not committed).
// Run:  node scripts/fetch-osm.mjs      then:  node scripts/build-river.mjs
// Data © OpenStreetMap contributors, ODbL.
import { mkdir, writeFile } from 'node:fs/promises';

const BBOX = '51.455,-0.225,51.515,-0.07'; // south, west, north, east: Putney → beyond Tower Bridge
const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

const QUERIES = {
  centerline: `[out:json][timeout:120];way["waterway"="river"]["name"="River Thames"](${BBOX});out geom;`,
  water: `[out:json][timeout:180];(relation["natural"="water"]["water"="river"](${BBOX});way["natural"="coastline"](${BBOX}););out geom(${BBOX});`,
  bridges: `[out:json][timeout:180];(way["bridge"]["highway"](${BBOX});way["bridge"]["railway"](${BBOX});way["man_made"="bridge"](${BBOX});relation["man_made"="bridge"](${BBOX}););out geom;`,
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run(name, query) {
  for (let attempt = 0; attempt < 3; attempt++) {
    for (const ep of ENDPOINTS) {
      try {
        const res = await fetch(ep, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'clean-the-thames-data-script/0.1' },
          body: new URLSearchParams({ data: query }),
          signal: AbortSignal.timeout(200_000),
        });
        const text = await res.text();
        if (!res.ok || !text.trimStart().startsWith('{')) throw new Error(`${res.status} ${text.slice(0, 60)}`);
        const json = JSON.parse(text);
        await writeFile(`data/osm/${name}.json`, text);
        console.log(`${name}: ${json.elements.length} elements from ${new URL(ep).host}`);
        return;
      } catch (e) {
        console.warn(`${name}: ${new URL(ep).host} failed (${e.message.split('\n')[0]})`);
      }
    }
    await sleep(5000 * (attempt + 1));
  }
  throw new Error(`Could not download ${name}`);
}

await mkdir('data/osm', { recursive: true });
for (const [name, q] of Object.entries(QUERIES)) await run(name, q);
