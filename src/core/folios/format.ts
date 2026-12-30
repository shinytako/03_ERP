export function formatFolio(
  prefix: string,
  nextNumber: string | number | bigint,
  padLength: number,
): string {
  const consecutive = String(nextNumber);
  const padded =
    consecutive.length >= padLength
      ? consecutive
      : consecutive.padStart(padLength, "0");
  return `${prefix}-${padded}`;
}
