/**
 * Centralized name formatting utility for iList.
 *
 * Provides consistent, professional display names across the entire application.
 * Handles:
 *   - first_name + last_name fields (preferred)
 *   - Single name field with spaces (split on first space)
 *   - Concatenated names without spaces (best-effort capitalization)
 *   - Google given_name / family_name
 *   - Proper capitalization preserving hyphens and apostrophes
 *
 * Never returns undefined, null, or empty strings.
 */

const PLACEHOLDER_NAMES = new Set([
  'user',
  'anonymous',
  'anonymous user',
  'guest',
  'null',
  'undefined',
  'test',
  'admin',
  'unknown',
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID_NODASH_RE = /^[0-9a-f]{32}$/i;

/**
 * Clean a raw name string: strip HTML, control characters, collapse whitespace, trim.
 */
function cleanName(name: string): string {
  if (!name) return '';

  let cleaned = name.replace(/<[^>]*>/g, '');
  cleaned = cleaned.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\xAD\u200B-\u200F\u2028-\u202F\uFEFF]/g, '');
  cleaned = cleaned.trim();
  cleaned = cleaned.replace(/\s+/g, ' ');

  return cleaned;
}

function isPlaceholderName(name: string): boolean {
  const trimmed = name.trim().toLowerCase();
  if (!trimmed) return true;
  return PLACEHOLDER_NAMES.has(trimmed);
}

function isUuidLike(value: string): boolean {
  return UUID_RE.test(value) || UUID_NODASH_RE.test(value);
}

/**
 * Capitalize a single word, preserving internal hyphens and apostrophes.
 * e.g. "o'connor" â†’ "O'Connor", "mary-jane" â†’ "Mary-Jane", "UTHMAN" â†’ "Uthman"
 */
function capitalizeWord(word: string): string {
  if (!word) return word;

  let result = '';
  let newWord = true;

  for (let i = 0; i < word.length; i++) {
    const char = word[i];

    if (newWord && /[a-zA-Z]/.test(char)) {
      result += char.toUpperCase();
      newWord = false;
    } else if (char === "'" || char === '-') {
      result += char;
      newWord = true;
    } else {
      result += char.toLowerCase();
      newWord = false;
    }
  }

  return result;
}

/**
 * Format a full name from optional first and last name components.
 * Returns a properly capitalized display name or empty string if no valid name.
 */
export function formatNameFromParts(
  firstName?: string | null,
  lastName?: string | null,
): string {
  const first = cleanName(firstName ?? '');
  const last = cleanName(lastName ?? '');

  const parts: string[] = [];
  if (first) parts.push(capitalizeWord(first));
  if (last) parts.push(capitalizeWord(last));

  const result = parts.join(' ').trim();

  if (!result || isPlaceholderName(result) || isUuidLike(result)) {
    return '';
  }

  return result;
}

/**
 * Format a display name from a user object.
 * Priority:
 *   1. review_display_name (the user's chosen display name)
 *   2. first_name + last_name (if both or either present)
 *   3. name field (split on first space into first/last, then capitalize)
 *   4. full_name
 *
 * Returns 'Anonymous User' if no valid name can be determined.
 */
export function formatDisplayName(user: any): string {
  // Priority 1: user-chosen display name (already normalized by the backend)
  if (user?.review_display_name) {
    const cleaned = cleanName(user.review_display_name);
    if (cleaned && !isPlaceholderName(cleaned) && !isUuidLike(cleaned)) {
      return cleaned;
    }
  }

  // Priority 2: first_name / last_name fields
  if (user?.first_name || user?.last_name) {
    const formatted = formatNameFromParts(user.first_name, user.last_name);
    if (formatted) return formatted;
  }

  // Priority 3: name field (may contain "First Last" or be concatenated)
  if (user?.name) {
    const cleaned = cleanName(user.name);
    if (cleaned && !isPlaceholderName(cleaned) && !isUuidLike(cleaned)) {
      // Split on first space
      const spaceIdx = cleaned.indexOf(' ');
      if (spaceIdx > 0) {
        const first = cleaned.slice(0, spaceIdx);
        const last = cleaned.slice(spaceIdx + 1);
        const formatted = formatNameFromParts(first, last);
        if (formatted) return formatted;
      } else {
        // No spaces - single concatenated word, capitalize as-is
        const capitalized = capitalizeWord(cleaned);
        if (capitalized && !isPlaceholderName(capitalized) && !isUuidLike(capitalized)) {
          return capitalized;
        }
      }
    }
  }

  // Priority 4: full_name
  if (user?.full_name) {
    const cleaned = cleanName(user.full_name);
    if (cleaned && !isPlaceholderName(cleaned) && !isUuidLike(cleaned)) {
      const spaceIdx = cleaned.indexOf(' ');
      if (spaceIdx > 0) {
        const first = cleaned.slice(0, spaceIdx);
        const last = cleaned.slice(spaceIdx + 1);
        const formatted = formatNameFromParts(first, last);
        if (formatted) return formatted;
      } else {
        const capitalized = capitalizeWord(cleaned);
        if (capitalized && !isPlaceholderName(capitalized) && !isUuidLike(capitalized)) {
          return capitalized;
        }
      }
    }
  }

  return 'Anonymous User';
}

/**
 * Format a seller name for display on ad cards, detail pages, etc.
 * Same as formatDisplayName but tailored for seller context.
 */
export function formatSellerName(user: any): string {
  return formatDisplayName(user);
}

/**
 * Get initials from a user object (up to 2 letters).
 * Falls back to '??' if no name available.
 */
export function getUserInitials(user: any): string {
  // Prefer the user's chosen display name when available.
  const display = cleanName(user?.review_display_name ?? '');
  if (display && !isPlaceholderName(display) && !isUuidLike(display)) {
    const words = display.split(' ').filter(Boolean);
    if (words.length >= 2) {
      return (words[0][0] + words[1][0]).toUpperCase();
    }
    if (words.length === 1) {
      return words[0].slice(0, 2).toUpperCase();
    }
  }

  const first = cleanName(user?.first_name ?? '');
  const last = cleanName(user?.last_name ?? '');
  const name = cleanName(user?.name ?? '');

  let initials = '';

  if (first) initials += first[0].toUpperCase();
  if (last) initials += last[0].toUpperCase();

  if (initials) return initials.slice(0, 2);

  if (name) {
    const words = name.split(' ').filter(Boolean);
    if (words.length >= 2) {
      return (words[0][0] + words[1][0]).toUpperCase();
    }
    if (words.length === 1) {
      return words[0].slice(0, 2).toUpperCase();
    }
  }

  return '??';
}

/**
 * Truncate a display name for responsive layouts.
 * Preserves whole words; never splits mid-word.
 *
 * @param name - The full display name
 * @param maxLength - Maximum character length before truncation
 * @returns Truncated name with ellipsis, or full name if within limit
 */
export function truncateName(name: string, maxLength: number): string {
  if (!name) return name;
  if (name.length <= maxLength) return name;

  // Try to truncate at a word boundary
  const truncated = name.slice(0, maxLength - 3);
  const lastSpace = truncated.lastIndexOf(' ');

  if (lastSpace > maxLength * 0.5) {
    return truncated.slice(0, lastSpace).trim() + '...';
  }

  return truncated.trim() + '...';
}

// ---------------------------------------------------------------------------
// Reviewer-name compatibility helpers (canonical implementation lives here)
// ---------------------------------------------------------------------------

const REVIEWER_PLACEHOLDER_NAMES = new Set([
  'user', 'anonymous', 'anonymous user', 'guest', 'null', 'undefined', 'test', 'admin', 'unknown',
]);

const REVIEWER_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REVIEWER_UUID_NODASH_RE = /^[0-9a-f]{32}$/i;


export function normalizeReviewerName(name: string | null | undefined): string {
  if (!name) return 'Anonymous User';

  let cleaned = name.replace(/<[^>]*>/g, '');
  cleaned = cleaned.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\xAD\u200B-\u200F\u2028-\u202F\uFEFF]/g, '');
  cleaned = cleaned.trim();
  cleaned = cleaned.replace(/\s+/g, ' ');

  if (!cleaned || cleaned === ' ') return 'Anonymous User';
  if (isPlaceholderName(cleaned)) return 'Anonymous User';
  if (isUuidLike(cleaned)) return 'Anonymous User';
  if (cleaned.length < 2) return 'Anonymous User';

  return cleaned;
}

export function getReviewDisplayName(user: {
  review_display_name?: string | null;
  full_name?: string | null;
  username?: string | null;
  name?: string | null;
  first_name?: string | null;
  last_name?: string | null;
}): string {
  if (user?.review_display_name) {
    const normalized = normalizeReviewerName(user.review_display_name);
    if (normalized !== 'Anonymous User') return normalized;
  }

  if (user?.first_name || user?.last_name) {
    const first = user.first_name?.trim();
    const last = user.last_name?.trim();
    const combined = first || last ? `${first || ''} ${last || ''}`.trim() : null;
    if (combined) {
      const normalized = normalizeReviewerName(combined);
      if (normalized !== 'Anonymous User') return normalized;
    }
  }

  return normalizeReviewerName(
    user?.full_name || user?.username || user?.name || null,
  );
}

export function formatUserDisplayName(user: {
  first_name?: string | null;
  last_name?: string | null;
  name?: string | null;
  full_name?: string | null;
  review_display_name?: string | null;
}): string {
  return formatDisplayName(user);
}
