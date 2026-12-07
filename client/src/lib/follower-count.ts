export const MAX_FOLLOWER_COUNT = 2_147_483_647;

/** Parse an admin-entered count. K/M accept decimal comma or point, e.g. 12K, 1,5M, 1.5M. */
export function parseFollowerCountInput(input: string): number | null {
  const value = input.trim().replace(/\s+/g, "").toUpperCase();
  if (!value) return null;

  const abbreviated = value.match(/^(\d+(?:[.,]\d+)?)([KM])$/);
  let parsed: number;
  if (abbreviated) {
    const amount = Number(abbreviated[1].replace(",", "."));
    const multiplier = abbreviated[2] === "K" ? 1_000 : 1_000_000;
    parsed = Math.round(amount * multiplier);
  } else if (/^\d+$/.test(value) || /^\d{1,3}(?:[.,]\d{3})+$/.test(value)) {
    // Plain numbers retain the site's pt-BR convention: dots/commas are grouping separators.
    parsed = Number(value.replace(/[.,]/g, ""));
  } else {
    return null;
  }

  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > MAX_FOLLOWER_COUNT) return null;
  return parsed;
}
