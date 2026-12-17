function normalizeLeagueText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const NON_PRO_PATTERNS: RegExp[] = [
  // Ligas universitárias / estudantis (ex.: NCAAB, NCAAW, NCAA BB, NAIA, LDB)
  /\b(ncaa|ncaab|ncaaw|naia|njcaa|usports|u\s+sports|cbdu|jubs|ldb)\b/,
  /\b(college|collegiate|university|universitari[oa]s?|estudantil|high\s+school|prep\s+school|liga\s+de\s+desenvolvimento)\b/,
  // Categorias de base / juvenis (U16–U23, Sub-16–Sub-23, Júnior, Academy)
  /\b(u\s*-?\s*(?:1[4-9]|2[0-3])|sub\s*-?\s*(?:1[4-9]|2[0-3]))\b/,
  /\b(youth|juvenil|cadete|infantil|junior|juniors|academy|escola|escolar)\b/,
  // Amadoras, 3x3, amistosos e exibição
  /\b(amateur|amador|amadora|friendly|friendlies|amistoso|amistosos|exhibition|exibicao|3\s*x\s*3|big3|streetball|summer\s+league|all[\s-]+star|pre[\s-]*season|pre[\s-]*temporada)\b/,
];

/**
 * Classifica se uma competição de basquete é profissional,
 * excluindo ligas universitárias (NCAA), categorias de base (U18–U23/Sub-XX),
 * torneios amadores, 3x3, Summer League e amistosos.
 */
export function isProfessionalBasketballLeague(
  competitionName: string,
  nameForUrl?: string
): boolean {
  const hay = normalizeLeagueText(`${competitionName} ${nameForUrl ?? ''}`);
  if (!hay) return true;
  return !NON_PRO_PATTERNS.some((pattern) => pattern.test(hay));
}
