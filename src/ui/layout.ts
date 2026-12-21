// How big to draw the table. Everything on it is sized in one unit (--u in the
// stylesheet), chosen so that all the parts together always fit the space there
// is. Parts never have to overlap on a short phone: they get a little smaller.

export interface TableFit {
  /** Screen pixels per design pixel. */
  unit: number;
  /** Opponents' cards sit beside their picture instead of below it. */
  wide: boolean;
  /** The pot's amount sits beside its chips instead of above them. */
  compact: boolean;
}

// Heights and widths, in design pixels, of everything stacked up (see style.css):
// opponents with their bets, the board, the pot, your bet, your seat.
const TALL = { height: 504, width: 318 };
const WIDE = { height: 466, width: 580 };
/**
 * Six or seven players: the opponents nearest you sit at the sides. On a
 * tall screen they flank the pot and your bet (which are shorter than a
 * seat with its bet, so the table gets taller); on a wide one they flank the
 * board and the pot, which leaves room to spare.
 */
const TALL_SIDES = { height: 580, width: 318 };
const SMALL_TEXT_BELOW = 0.8;
const SMALL_TEXT_ROOM = 30;
/** Height saved by putting the pot's amount beside the chips. */
const COMPACT_SAVES = 26;
const COMPACT_BELOW = 0.9;
const MAX_UNIT = 2.3;

/** `width` and `height` are the table's inside, between the rails; `sides` for six or seven players. */
export function fitTable(width: number, height: number, sides = false): TableFit {
  const T = sides ? TALL_SIDES : TALL;
  const tall = Math.min(height / T.height, width / T.width);
  const side = Math.min(height / WIDE.height, width / WIDE.width);
  const wide = side > tall;
  let unit = Math.max(tall, side);
  // With seats at the sides the pot's row is as tall as they are, so putting
  // its amount beside the chips would save nothing (and the row is narrow).
  const compact = !sides && !wide && height / T.height < COMPACT_BELOW;
  if (compact) unit = Math.min(height / (T.height - COMPACT_SAVES), width / T.width);
  // Text stops shrinking at a minimum size, so on the smallest screens the
  // rows come out taller than planned: leave room for that.
  if (sides && !wide && unit < SMALL_TEXT_BELOW) unit = Math.min(unit, (height - SMALL_TEXT_ROOM) / T.height);
  // Six or seven players on the smallest phones go a little smaller still.
  return { unit: Math.max(sides && !wide ? 0.46 : 0.5, Math.min(MAX_UNIT, unit)), wide, compact };
}

/** Screen pixels per chip-art pixel: the biggest size that keeps the art crisp on this screen. */
export function chipScaleFor(unit: number, pixelRatio: number): number {
  const ratio = pixelRatio > 0 ? pixelRatio : 1;
  return Math.max(1, Math.floor(3 * unit * ratio + 0.01) / ratio);
}
