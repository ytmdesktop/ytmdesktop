import type { AuthToken } from "~shared/integrations/companion-server/types";

/**
 * Decrypts the stored companion server tokens, treating anything unreadable
 * (e.g. the encryption key changed) as no tokens so settings can still load.
 * The stored value is left alone as the failure may only be temporary.
 */
export async function readCompanionAuthTokens(
  encryptedTokens: string | null,
  decrypt: (value: string) => string | Promise<string>,
): Promise<AuthToken[]> {
  if (!encryptedTokens) return [];

  try {
    const tokens = JSON.parse(await decrypt(encryptedTokens));
    return Array.isArray(tokens) ? tokens : [];
  } catch {
    return [];
  }
}
