// Builds data/characters.js: which survivor each perk belongs to.
//
// Dev-only. Never runs for a player, and adds no dependency to the game — the
// output it writes is committed and loaded by a plain <script src> tag, exactly
// like data/cards.js.
//
// The perk→survivor mapping is not something this project can derive on its
// own; it is game knowledge. It comes from DBDVault's survivor table, which
// lists each survivor's three teachable perks and is kept current with the live
// patch. This script only READS that table and joins it to the existing card
// pool. It never renames, adds or removes a card: card.name is the key every
// save is written against.
//
// Two things the join has to survive:
//
//   Casing and punctuation differ between the projects ("Windows Of
//   Opportunity" here, "Windows of Opportunity" there), and Packlocked
//   abbreviates the Teamwork perks to "TW:". Both sides are normalised before
//   matching, so neither project has to change to suit the other.
//
//   Fourteen perks belong to nobody. Resilience, Kindred, Spine Chill and the
//   rest are General perks in DBD, available to every survivor from the start.
//   They are not a gap in the data — they are a real category, and they get one.
//
// Usage:  node tools/build-characters.mjs
//         DBDBUILDS=/path/to/DBDBuilds node tools/build-characters.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fold, LOCAL_NAME } from './lib/renames.mjs';

const REPO = path.resolve(import.meta.dirname, '..');
const SRC = process.env.DBDBUILDS
  ?? 'C:/Users/ramzi/OneDrive/Documents/GitHub/DBDBuilds';

const TABLE = path.join(SRC, 'src/data/survivorsData2026.js');

if (!fs.existsSync(TABLE)) {
  console.error(`Cannot find the DBDVault survivor table at ${TABLE}\nSet DBDBUILDS=/path/to/DBDBuilds`);
  process.exit(1);
}

/* The card pool, loaded the way the game loads it. */
const gameData = { perks: [], items: [], addons: [], offerings: [] };
new Function('gameData', fs.readFileSync(path.join(REPO, 'data/cards.js'), 'utf8'))(gameData);

/* The survivor table is an ES module of exported consts and helpers. Stripping
   the export keyword is enough to evaluate it as a plain script. */
const survivors = new Function(
  fs.readFileSync(TABLE, 'utf8')
    .replace(/^export\s+/gm, '')
    .replace(/^import[^\n]*$/gm, '') +
  '; return survivorsData2026;'
)();

/* Their spelling → our spelling, so everything downstream speaks in card names
   that actually exist in the pool. */
const byNorm = new Map();
for (const perk of gameData.perks) {
  if (perk.rarity !== 'Special') byNorm.set(fold(perk.name), perk.name);
}

/* The divergences fold() cannot reach, because they are different words rather
   than different punctuation: no amount of case-folding turns
   "One-Two-Three-Four!" into "1 2 3 4!", or "Will to Live" into "Decisive
   Strike". Those live in tools/lib/renames.mjs, shared with the other builders.
 *
 * Read their name → ours and never the reverse. Ours is the spelling printed
 * on the card, and card.name is what every save is written against, so the
 * table bends the incoming side to fit the pool and never the pool to fit it.
 *
 * Two of these silently cost Vee Boonyasak and Taurie Cain a perk each: the
 * join dropped what it could not match, so both shipped as two-perk survivors
 * whose character set could never be completed. The check below is what makes
 * the next one loud instead. */
const ours = (their) => byNorm.get(fold(LOCAL_NAME[their] ?? their));

const roster = [];
const owner = {};
const unmatched = [];
const absent = [];

for (const entry of Object.values(survivors)) {

  const theirs = entry.perks ?? [];
  const mine = theirs.map(ours).filter(Boolean);

  /* A survivor whose perks this game does not carry has nothing to complete,
     so listing them would only be a row that can never move. Named in the
     report all the same: this is also what a survivor looks like when the game
     renames all three of their perks at once, which is how Laurie Strode would
     have dropped off the roster with her perks filed as General. */
  if (!mine.length) {
    absent.push(entry.name);
    continue;
  }

  /* But a survivor carrying SOME of their perks is never a real state. The pool
     holds whole characters, so a partial match means a spelling this join could
     not follow — which is a bug in this table, not a fact about the game. Loud,
     because the silent version of this is what shipped two survivors with two
     perks each and a set nobody could finish. */
  if (mine.length !== theirs.length) {
    unmatched.push({
      who: entry.name,
      perks: theirs.filter((p) => !ours(p)),
    });
  }

  roster.push({ name: entry.name, perks: mine, portrait: entry.portrait ?? null });
  for (const perkName of mine) owner[perkName] = entry.name;

}

/* Aestri Yazar and Baermar Uraz teach the same three perks — the only pair in
   DBD that does. Left as two entries they would be two sets completed by one
   set of three cards, paying twice for the same work and inflating the total
   anyone is chasing. Merged into a single set that names both, which is also
   simply what they are. Written as a general merge rather than a special case
   for those two, so a future chapter that repeats the trick needs no change. */
const bySignature = new Map();

for (const entry of roster) {
  const key = entry.perks.slice().sort().join('\0');
  const seen = bySignature.get(key);
  if (seen) {
    seen.names.push(entry.name);
  } else {
    bySignature.set(key, {
      names: [entry.name],
      perks: entry.perks,
      /* The first of the pair. A merged row is one row and can only wear one
         face, and the alternative — two half-width portraits for the single
         case in the game that needs it — is a layout built for one row. */
      portrait: entry.portrait,
    });
  }
}

roster.length = 0;
for (const group of bySignature.values()) {
  roster.push({
    name: group.names.join(' & '),
    perks: group.perks,
    portrait: group.portrait,
  });
}

/* Sorted by name so the generated file has a stable order and a rerun produces
   no diff when nothing changed. */
roster.sort((a, b) => a.name.localeCompare(b.name));

/* Portraits are vendored the way card art is: copied into the repo and served
   from it, so the game has no runtime dependency on the source project. The
   upstream filename is kept rather than slugified, which makes it obvious
   where any one of them came from.

   A survivor with no portrait upstream keeps a null and the row falls back to
   its initials, rather than the build failing over a missing picture. */
const ART = path.join(REPO, 'images/characters');
fs.mkdirSync(ART, { recursive: true });

let copied = 0;
let faceless = 0;

for (const entry of roster) {

  const file = String(entry.portrait ?? '').split('/').pop();
  const from = file && path.join(SRC, 'public/CharPortraits', file);

  if (!from || !fs.existsSync(from)) {
    entry.portrait = null;
    faceless++;
    continue;
  }

  fs.copyFileSync(from, path.join(ART, file));
  entry.portrait = `images/characters/${file}`;
  copied++;

}

for (const key of Object.keys(owner)) delete owner[key];
for (const entry of roster) {
  for (const perkName of entry.perks) owner[perkName] = entry.name;
}

const general = gameData.perks
  .filter((p) => p.rarity !== 'Special' && !owner[p.name])
  .map((p) => p.name)
  .sort();

const specials = gameData.perks
  .filter((p) => p.rarity === 'Special')
  .map((p) => p.name);

const complete = roster.filter((r) => r.perks.length === 3).length;

/* Refuse to write a roster that strands a survivor mid-set.
 *
 * The old build reported "partial sets 2" on a console line and wrote the file
 * anyway, which is how Vee and Taurie shipped needing a third card that the
 * game never printed under a name their row would accept. A generated file that
 * is committed and shipped cannot be allowed to carry a set nobody can finish,
 * so the count is a failure rather than a statistic. */
if (unmatched.length) {

  console.error('Perks in the survivor table that no card in the pool matches:\n');

  for (const u of unmatched) {
    console.error(`  ${u.who}  ->  ${u.perks.map((p) => JSON.stringify(p)).join(', ')}`);
  }

  console.error('\nEach needs an ALIASES entry above, keyed by their spelling.');
  console.error('data/characters.js NOT written.');

  process.exit(1);

}

const out = `// GENERATED by tools/build-characters.mjs — do not edit by hand.
//
// Which survivor each perk is taught by, joined from DBDVault's survivor table
// against this game's own card pool. Perk names here are always THIS project's
// spelling, so they can be looked up in gameData directly.
//
//   roster   one entry per survivor with at least one perk in the pool
//   general  perks DBD gives every survivor from the start — owned by nobody
//   special  the four Specials, which are not perks in any real sense
//
// Each roster entry carries a repo-relative portrait, copied in from the same
// source as the perk art. Null where the source has no picture for them; the
// row falls back to initials.
//
// ${roster.length} survivors · ${complete} with all three perks present
// ${general.length} general perks · ${specials.length} specials

const characterData = {

    roster: [
${roster.map((r) =>
  `        { name: ${JSON.stringify(r.name)}, portrait: ${JSON.stringify(r.portrait)}, perks: [${r.perks.map((p) => JSON.stringify(p)).join(', ')}] }`
).join(',\n')}
    ],

    general: [
${general.map((n) => `        ${JSON.stringify(n)}`).join(',\n')}
    ],

    special: [${specials.map((n) => JSON.stringify(n)).join(', ')}]

};
`;

fs.writeFileSync(path.join(REPO, 'data/characters.js'), out);

console.log(`data/characters.js written`);
console.log(`  survivors        ${roster.length}`);
console.log(`  complete sets    ${complete}`);
console.log(`  partial sets     ${roster.length - complete}`);
console.log(`  portraits        ${copied} copied, ${faceless} without one`);
console.log(`  general perks    ${general.length}`);
console.log(`  perks mapped     ${Object.keys(owner).length}/${gameData.perks.filter((p) => p.rarity !== 'Special').length}`);
if (absent.length) {
  console.log(`  not in the pool  ${absent.join(', ')}`);
  console.log('                   (new survivor, or all three perks renamed: see tools/lib/renames.mjs)');
}
