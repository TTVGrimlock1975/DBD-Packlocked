// Cards this game prints under one name and DBDVault files under another.
// No I/O here, so every builder can share the one table.
//
// card.name is the key every save is written against, so when Dead by Daylight
// renames something, the card keeps the name it was pulled under and the
// builders look the new name up instead. Without an entry here the lookup
// simply misses, and each builder used to miss in its own way: the roster
// dropped the survivor without a word, the art fell back to a blank icon, and
// the description went stale.
//
//   Decisive Strike / Object of Obsession / Sole Survivor
//     Laurie Strode's perks. The Halloween licence lapsed and the game renamed
//     all three.
//
//   Treacherous Crows, 1 2 3 4!
//     The same card under an abbreviation or a respelling.
//
//   Anti-Haemorrhagic Syringe
//     Reworked into the Anti-Exhaustion Syringe. Same art, same slot.
//
// Differences of case, punctuation or accents ("Windows Of Opportunity",
// "TW: Throwdown", "Deja Vu") are not listed. fold() below already reads
// through those.

/** This game's card name → the name DBDVault files the same card under. */
export const UPSTREAM_NAME = {
  'Decisive Strike': 'Will to Live',
  'Object of Obsession': 'Bound by Obsession',
  'Sole Survivor': 'Down to the Last',
  'Treacherous Crows': 'Invocation: Treacherous Crows',
  '1 2 3 4!': 'One-Two-Three-Four!',
  'Anti-Haemorrhagic Syringe': 'Anti-Exhaustion Syringe',
};

/** The name to look a card up by in DBDVault's data. */
export function upstreamName(ours) {
  return UPSTREAM_NAME[ours] ?? ours;
}

/** Their name → ours, for reading a DBDVault table back onto the pool. */
export const LOCAL_NAME = Object.fromEntries(
  Object.entries(UPSTREAM_NAME).map(([ours, theirs]) => [theirs, ours]),
);

/**
 * Folds a name down to what both projects agree on: no accents, no case, no
 * punctuation, and "TW:" spelled out the way DBDVault spells it.
 */
export function fold(name) {
  return String(name)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/^tw:/, 'teamwork:')
    .replace(/[^a-z0-9]/g, '');
}
