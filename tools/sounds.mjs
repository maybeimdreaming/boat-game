// Cuts the recordings the game plays out of the originals, and writes public/sounds/SOURCES.txt. Needs ffmpeg and a connection.
//   node tools/sounds.mjs [name ...]     all of them, or only those whose name starts with one of these
// Only public domain and CC0 recordings go in: nothing that has to be paid for, and nothing that has to be credited.
// Originals are kept in .sounds/ so that a second run does not fetch them again.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';

const CC0 = 'CC0 1.0', PD = 'Public domain', USC = 'USC film sound library', NPS = 'US National Park Service';
const usc = (server, item, file) => ({ url: `https://${server}.ca.archive.org/0/items/${item}/${encodeURIComponent(file)}.flac`, page: `https://archive.org/details/${item}`, title: file, by: USC, license: CC0 });
const nps = (file, title) => ({ url: `https://www.nps.gov/nps-audiovideo/${file}.mp3`, page: 'https://www.nps.gov/subjects/sound/sounds.htm', title, by: NPS, license: PD });
const free = (id, preview, title, by) => ({ url: `https://cdn.freesound.org/previews/${preview}-hq.mp3`, page: `https://freesound.org/s/${id}/`, title, by, license: CC0 });
const storm = free(238295, '238/238295_4308636', 'Thunderstorm', 'regosss'), road = usc('dn710007', 'GOLD_TAPE_16_17_18_Ambience', 'G18-02-Highway Traffic'), ship = usc('dn720303', 'GOLD_TAPE_37_Horns', 'G37-08-Ship Horn');

/** `at` and `len` are seconds of the original. A `loop` is a stretch without a beginning or an end, which the game joins up. `level` is how loud it is made, in LUFS. `low` and `high` take off rumble and hiss. */
const CUTS = {
  'thunder-near-1': { ...free(434359, '434/434359_197070', 'Close lightning strike', 'csengeri'), at: 1.98, len: 18, fade: 7, level: -14, stereo: true },
  'thunder-near-2': { ...storm, at: 42.38, len: 11, fade: 5, level: -14, stereo: true },
  'thunder-near-3': { ...storm, at: 56.28, len: 11, fade: 5, level: -14, stereo: true },
  'thunder-mid-1': { ...storm, at: 4.58, len: 10, fade: 4, level: -16, stereo: true },
  'thunder-mid-2': { ...storm, at: 29.95, len: 11, fade: 5, level: -16, stereo: true },
  'thunder-mid-3': { ...storm, at: 68.3, len: 11, fade: 5, level: -16, stereo: true },
  'thunder-far-1': { ...free(367702, '367/367702_1790434', 'Thunder, long rumbling, no rain', 'BlueDelta'), at: 0.4, len: 18, fade: 8, up: 0.5, level: -18, stereo: true },
  'thunder-far-2': { ...nps('legacy/mp3/nri/avElement/nri-Thunder', 'Thunder'), at: 2.5, len: 20, fade: 9, up: 0.6, level: -18 },
  'thunder-far-3': { ...storm, at: 82.3, len: 12, fade: 6, up: 0.6, level: -18, stereo: true },
  'rain-1': { ...usc('dn721903', 'Red_Library_Nature_Rain', 'R30-25-Strange Rain into Water'), at: 6, len: 18, loop: true, level: -23, low: 120 },
  'downpour-1': { ...usc('dn721903', 'Red_Library_Nature_Rain', 'R23-32-Rain Downpour'), at: 12.5, len: 16.5, loop: true, level: -23, low: 100 },
  'roof-1': { ...usc('dn721903', 'Red_Library_Nature_Rain', 'R30-24-Rain on Roof and Concrete'), at: 40, len: 18, loop: true, level: -23, low: 90 },
  'gale-1': { ...usc('dn720303', 'Red_Library_Nature_Wind', 'R27-27-Blustery Whistling Wind'), at: 3, len: 32, loop: true, level: -23, low: 60 },
  'wake-1': { ...usc('dn721601', 'GOLD_TAPE_53_54_Water', 'G54-02-Bow Wave'), at: 14, len: 20, loop: true, level: -23, low: 70 },
  'lap-1': { ...usc('dn721601', 'GOLD_TAPE_53_54_Water', 'G54-04-Pier Lap'), at: 9, len: 26, loop: true, level: -23, low: 90 },
  'city-1': { ...usc('dn710007', 'GOLD_TAPE_16_17_18_Ambience', 'G16-18-Heavy Downtown City Traffic'), at: 11, len: 24, loop: true, level: -23, low: 60 },
  'streets-1': { ...usc('dn721800', 'SSE_Library_AMBIENCE', 'TRAFFIC/AMBTraf_Light traffic on Sunset Blvd_CS_USC'), at: 9, len: 22, loop: true, level: -23, low: 60 },
  'car-1': { ...road, at: 65, len: 10, up: 3, fade: 4, level: -19, low: 50 },
  'car-2': { ...road, at: 97, len: 9, up: 3, fade: 4, level: -19, low: 50 },
  'car-3': { ...road, at: 112.5, len: 9, up: 3, fade: 4, level: -19, low: 50 },
  'gull-1': { ...nps('audiovideo/588a7add-3839-4eb9-86f1-66cfd867224a', 'Western gull'), at: 0.1, len: 4.5, fade: 0.2, level: -18, low: 300 },
  'gull-2': { ...usc('dn721807', 'Red_Library_Animals_Birds', 'R01-71-Close up Seagull'), at: 0.4, len: 4.2, fade: 0.2, level: -18, low: 300 },
  'crickets-1': { ...nps('legacy/mp3/nri/avElement/nri-Cricket', 'Cricket'), at: 6, len: 19, loop: true, level: -26, low: 1500 },
  'treefrogs-1': { ...nps('legacy/mp3/nri/avElement/nri-GreenTreeFrogEvergladesNP', 'Green tree frog, Everglades'), at: 0.2, len: 9.6, loop: true, level: -24, low: 200 },
  'foghorn-1': { ...usc('dn721607', 'SSE_Library_HORNS', 'AIR POWERED/HORNAir_Fog horn with echo_CS_USC'), at: 0.12, len: 6.5, fade: 2, level: -18 },
  'foghorn-2': { ...usc('dn720303', 'GOLD_TAPE_37_Horns', 'G37-06-Fog Horn'), at: 4.76, len: 4.2, fade: 0.8, level: -18, low: 60 },
  'foghorn-3': { ...usc('dn721607', 'SSE_Library_HORNS', 'AIR POWERED/HORNAir_Fog horn in LA Harbor; boat motor in foreground_CS_USC'), at: 5.58, len: 5.2, fade: 0.8, level: -18, low: 60 },
  'shiphorn-1': { ...ship, at: 6.55, len: 4.4, fade: 0.3, level: -18, low: 60 },
  'shiphorn-2': { ...usc('dn710007', 'GOLD_TAPE_16_17_18_Ambience', 'G17-11-Horns at Dock'), at: 1.72, len: 4.4, fade: 0.4, level: -18 },
  'creak-1': { ...usc('dn720307', 'SSE_Library_BOATS', 'MISC/BOATMisc-CREAKS_Boat creaking_CS_USC'), at: 1.2, len: 3.2, up: 0.4, fade: 0.8, level: -20, low: 150 },
  'creak-2': { ...usc('dn720307', 'SSE_Library_BOATS', 'MISC/BOATMisc-CREAKS_Boat creaking_CS_USC'), at: 4.4, len: 2.8, up: 0.4, fade: 0.8, level: -20, low: 150 },
};

/** Three more, cut by hand from the copies at github.com/twtrubiks/moonseal: seconds 9 to 25, joined into a loop. */
const BY_HAND = {
  'wind-1': { title: 'G55-02-Chill Wind', by: USC, license: CC0, page: 'https://archive.org/details/GOLD_TAPE_55_56_Weather-Wind' },
  'ocean-1': { title: 'oceanwaves-10 (Point Reyes)', by: 'Rmutt', license: CC0, page: 'https://freesound.org/s/156598/' },
  'birds-1': { title: 'Birds singing, Dawn chorus', by: 'SamsterBirdies', license: CC0, page: 'https://freesound.org/s/578523/' },
};

const out = new URL('../public/sounds/', import.meta.url).pathname, kept = new URL('../.sounds/', import.meta.url).pathname, asked = process.argv.slice(2); fs.mkdirSync(kept, { recursive: true });
const ff = (...a) => execFileSync('ffmpeg', ['-hide_banner', '-nostats', '-y', ...a], { stdio: ['ignore', 'pipe', 'pipe'] });
for (const [k, c] of Object.entries(CUTS)) {
  if (asked.length && !asked.some((a) => k.startsWith(a))) continue;
  const src = `${kept}${createHash('sha256').update(c.url).digest('hex').slice(0, 12)}${c.url.slice(c.url.lastIndexOf('.'))}`, wav = `${kept}${k}.wav`; if (!fs.existsSync(src)) { const r = await fetch(c.url); if (!r.ok) throw new Error(`${r.status} ${c.url}`); fs.writeFileSync(src, new Uint8Array(await r.arrayBuffer())); }
  const clean = [c.low && `highpass=f=${c.low}:p=2`, c.high && `lowpass=f=${c.high}`, !c.stereo && 'aformat=channel_layouts=mono', !c.loop && `afade=t=in:d=${c.up ?? 0.01}`, !c.loop && `afade=t=out:st=${c.len - c.fade}:d=${c.fade}`].filter(Boolean).join(',');
  ff('-ss', c.at, '-t', c.len, '-i', src, '-af', clean, '-ar', '44100', wav);
  const loud = Number(/I:\s+(-?[\d.]+) LUFS/.exec(execFileSync('sh', ['-c', 'ffmpeg -hide_banner -nostats -i "$0" -af ebur128 -f null - 2>&1 | tail -12', wav]).toString())?.[1]);
  ff('-i', wav, '-af', `volume=${(c.level - loud).toFixed(1)}dB,alimiter=limit=0.84:level=false:attack=2:release=80`, '-c:a', 'libmp3lame', '-b:a', c.stereo ? '96k' : '64k', '-ar', c.stereo ? '44100' : '32000', '-map_metadata', '-1', `${out}${k}.mp3`); fs.rmSync(wav);
  console.log(k.padEnd(16), `${loud} LUFS as recorded`, `${Math.round(fs.statSync(`${out}${k}.mp3`).size / 1024)} KB`);
}

fs.writeFileSync(`${out}SOURCES.txt`, `Where the recordings in this folder come from.
Written by tools/sounds.mjs, which also cuts them. Change it there.

Every one is in the public domain or was given away under CC0 1.0
(https://creativecommons.org/publicdomain/zero/1.0/): free to use, with no
royalties and no credit required. They were shortened, levelled and filtered.

${Object.entries({ ...CUTS, ...BY_HAND }).map(([k, c]) => `${k}.mp3 - ${c.license}\n${c.title.split('/').pop()}, by ${c.by}\n${c.page}\n`).join('\n')}`);
