function pow10BigInt(exp: number): bigint {
  if (!Number.isInteger(exp) || exp < 0 || exp > 36) {
    throw new RangeError(`Unsupported decimal exponent: ${exp}`);
  }
  let res = 1n;
  for (let i = 0; i < exp; i++) {
    res *= 10n;
  }
  return res;
}

function toBigInt(value: bigint | number | string): bigint {
  if (typeof value === "bigint") return value;
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) {
      throw new RangeError(`Expected safe integer for fixed-point BigInt conversion, got ${value}`);
    }
    return BigInt(value);
  }
  return BigInt(value.trim());
}

/** Formats an integer fixed-point value with `decimals` fractional digits without float precision loss. */
export function formatFixedBigInt(value: bigint | number | string, decimals = 8): string {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) {
    throw new RangeError(`Invalid decimals: ${decimals}`);
  }
  const v = toBigInt(value);
  const neg = v < 0n;
  const absStr = (neg ? -v : v).toString(10);
  if (decimals === 0) {
    return neg ? `-${absStr}` : absStr;
  }
  const body =
    absStr.length <= decimals
      ? `0.${"0".repeat(decimals - absStr.length)}${absStr}`
      : `${absStr.slice(0, absStr.length - decimals)}.${absStr.slice(absStr.length - decimals)}`;
  return neg ? `-${body}` : body;
}

/** Parses a decimal string into fixed-point BigInt; throws RangeError if fractional digits exceed `decimals`. */
export function parseFixedBigInt(input: string, decimals = 8): bigint {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) {
    throw new RangeError(`Invalid decimals: ${decimals}`);
  }
  const trimmed = input.trim();
  const match = trimmed.match(/^([+-])?(\d+)(?:\.(\d+))?$/);
  if (!match) {
    throw new RangeError(`Invalid decimal numeric string: "${input}"`);
  }
  const sign = match[1] === "-" ? -1n : 1n;
  const whole = match[2];
  const frac = match[3] ?? "";
  if (frac.length > decimals) {
    throw new RangeError(
      `Decimal precision overflow: "${input}" has ${frac.length} fractional digits (max ${decimals})`
    );
  }
  const paddedFrac = frac.padEnd(decimals, "0");
  const raw = BigInt(`${whole}${paddedFrac}`);
  return raw === 0n ? 0n : sign * raw;
}

/** Scales a fixed-point BigInt from `fromDecimals` to `toDecimals` (truncates toward zero when scaling down). */
export function scaleFixedBigInt(value: bigint, fromDecimals: number, toDecimals: number): bigint {
  if (!Number.isInteger(fromDecimals) || fromDecimals < 0 || !Number.isInteger(toDecimals) || toDecimals < 0) {
    throw new RangeError(`Invalid decimals: from=${fromDecimals}, to=${toDecimals}`);
  }
  if (fromDecimals === toDecimals || value === 0n) {
    return value;
  }
  if (toDecimals > fromDecimals) {
    return value * pow10BigInt(toDecimals - fromDecimals);
  }
  return value / pow10BigInt(fromDecimals - toDecimals);
}

/** Computes floor((a * b) / d) using arbitrary-precision BigInt (throws RangeError when d <= 0). */
export function mulDivBigInt(a: bigint, b: bigint, d: bigint): bigint {
  if (d <= 0n) {
    throw new RangeError("mulDivBigInt divisor must be positive");
  }
  return (a * b) / d;
}

/** Computes abs(newPrice - oldPrice) * 10000 / oldPrice using exact BigInt arithmetic. */
export function deviationBpsBigInt(oldPrice: bigint, newPrice: bigint): bigint {
  if (oldPrice <= 0n || oldPrice === newPrice) {
    return 0n;
  }
  const diff = newPrice >= oldPrice ? newPrice - oldPrice : oldPrice - newPrice;
  return (diff * 10000n) / oldPrice;
}

/**
 * Computes directional `acceptablePrice` (scaled 1e8) for `bolt_v2.CommitOrder`:
 * - `LONG`: `markPrice * (10000 + slippageBps) / 10000` (ceiling fill price)
 * - `SHORT`: `markPrice * (10000 - slippageBps) / 10000` (floor fill price)
 */
export function computeAcceptablePriceBigInt(
  markPrice: bigint | number | string,
  side: "LONG" | "SHORT",
  slippageBps: bigint | number | string
): bigint {
  const mark = toBigInt(markPrice);
  const bps = toBigInt(slippageBps);
  if (mark <= 0n) {
    throw new RangeError(`markPrice must be positive, got ${mark}`);
  }
  if (bps < 0n || bps >= 10000n) {
    throw new RangeError(`slippageBps must be within [0, 9999], got ${bps}`);
  }
  if (side === "LONG") {
    return (mark * (10000n + bps)) / 10000n;
  }
  const acceptable = (mark * (10000n - bps)) / 10000n;
  if (acceptable <= 0n) {
    throw new RangeError(`Computed SHORT acceptablePrice is non-positive for mark=${mark}, slippageBps=${bps}`);
  }
  return acceptable;
}
