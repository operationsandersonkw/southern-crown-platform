/** Address lines for invoice and statement headers. The street address appears only if the owner chose to print it. */
export function businessHeaderLines(b: Record<string, unknown>): string[] {
  const s = (k: string) => String(b[k] ?? '').trim();
  const place = s('printAddressOnInvoices') === 'true' && s('street') ? [s('street'), s('mailingCity') || s('city')] : [s('city')];
  return [...place, s('phone'), s('email')].filter(Boolean);
}
