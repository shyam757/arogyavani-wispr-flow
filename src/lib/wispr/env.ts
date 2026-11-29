const PLACEHOLDER_KEY_VALUES = new Set([
  "",
  "your_optional_wispr_flow_api_key_here",
  "your_optional_gemini_api_key_here",
  "your_api_key_here",
  "changeme",
  "none",
  "null",
  "undefined",
  "false",
]);

/**
 * Checks whether an optional server API key environment variable is genuinely
 * configured rather than unset, blank, or left as a `.env.example` placeholder.
 */
export function isRealApiKeyConfigured(rawValue: string | undefined): boolean {
  if (!rawValue) {
    return false;
  }
  const normalized = rawValue.trim();
  if (normalized.length < 8) {
    return false;
  }
  const lower = normalized.toLowerCase();
  if (
    PLACEHOLDER_KEY_VALUES.has(lower) ||
    lower.startsWith("your_") ||
    lower.startsWith("replace_") ||
    lower.includes("_api_key_here")
  ) {
    return false;
  }
  return true;
}
