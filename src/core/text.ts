// SPDX-License-Identifier: MIT
// Text helpers shared by the index and search.

/** Remove accents so "cafe" finds "café", and Arabic diacritics so plain text finds vowelled text. */
export function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ًͯ-ٰٟ]/g, '')
    .replace(/[إأآ]/g, 'ا')
    .toLowerCase();
}
