/**
 * Lightweight offline language detector for the Translator UI.
 * Uses Unicode script ranges and common Latin stop-word heuristics (zero network egress).
 */
export function detectLanguageOffline(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  if (/[\u0900-\u097F]/.test(trimmed)) return 'Hindi';
  if (/[\u0B80-\u0BFF]/.test(trimmed)) return 'Tamil';
  if (/[\u0C00-\u0C7F]/.test(trimmed)) return 'Telugu';
  if (/[\u0C80-\u0CFF]/.test(trimmed)) return 'Kannada';
  if (/[\u0D00-\u0D7F]/.test(trimmed)) return 'Malayalam';
  if (/[\u0980-\u09FF]/.test(trimmed)) return 'Bengali';
  if (/[\u0A80-\u0AFF]/.test(trimmed)) return 'Gujarati';
  if (/[\u0600-\u06FF]/.test(trimmed)) return 'Arabic';
  if (/[\uAC00-\uD7AF]/.test(trimmed)) return 'Korean';
  if (/[\u3040-\u30FF]/.test(trimmed)) return 'Japanese';
  if (/[\u4E00-\u9FFF]/.test(trimmed)) return 'Chinese';
  if (/[\u0400-\u04FF]/.test(trimmed)) return 'Russian';

  const lower = ` ${trimmed.toLowerCase()} `;
  if (/[ñ¿¡]|\b(?:hola|gracias|buenos|cómo|estás|por favor|qué|para)\b/.test(lower)) {
    return 'Spanish';
  }
  if (/[àâçéèêëîïôùûüÿœ]|\b(?:bonjour|merci|comment|avec|pour|vous|très)\b/.test(lower)) {
    return 'French';
  }
  if (/[äöüß]|\b(?:hallo|danke|bitte|guten|wie|und|nicht)\b/.test(lower)) {
    return 'German';
  }
  if (/[a-zA-Z]/.test(trimmed)) {
    return 'English';
  }

  return null;
}

export const TRANSLATOR_LANGUAGES: readonly string[] = [
  'English',
  'Hindi',
  'Spanish',
  'French',
  'German',
  'Tamil',
  'Telugu',
  'Arabic',
  'Japanese',
  'Chinese',
];
