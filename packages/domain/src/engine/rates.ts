import type { Day } from '../dates';
import type { CatalogRate, PriceVersion } from './types';
import { EngineError } from './plan';

/** The price version in effect on a date (P7/T9): latest effective date ≤ day. */
export function rateAt(rate: CatalogRate | null | undefined, day: Day): PriceVersion {
  const v = (rate?.priceVersions ?? []).filter((x) => x.effective <= day).sort((a, b) => (a.effective < b.effective ? 1 : -1))[0];
  if (!v) throw new EngineError('no-rate', `No billing rate is in effect on ${day}. Add one in Settings → Services.`);
  return v;
}
