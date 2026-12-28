/** Moloni's tokens: the access token (an hour) and the refresh token (14 days), and when the access token expires (milliseconds since 1970). */
export interface MoloniTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

/**
 * Where the application keeps Moloni's tokens between requests (they are secrets: an encrypted row, or the
 * credentials store). The provider reads them before each request and writes the new pair after every refresh;
 * a refresh token unused for 14 days expires, and then a person signs in to Moloni again.
 */
export interface MoloniTokenStore {
  read: () => Promise<MoloniTokens>;
  write: (tokens: MoloniTokens) => Promise<void>;
}

/** The developer credentials of a Moloni application (Moloni's Área de Cliente: Developer ID, Client Secret, Redirect URI). */
export interface MoloniDeveloper {
  clientId: string;
  clientSecret: string;
  /** Moloni's API address; `https://api.moloni.pt/v1` by default. */
  baseUrl?: string;
  fetch?: typeof fetch;
  /** The clock, for when tokens expire; `Date.now` by default. */
  now?: () => number;
}
