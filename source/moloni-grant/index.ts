import { InvoicingProviderError } from "@sharadox/invoice-web-library/invoicing-provider-error";
import type { MoloniDeveloper, MoloniTokens } from "@sharadox/invoice-web-library/moloni-grant/type";

/** Moloni's API v1 address. */
export const MOLONI_ADDRESS = "https://api.moloni.pt/v1";

/**
 * The address to send a person to so they let the application use their Moloni company (OAuth 2.0's first step, for
 * web applications): Moloni sends them back to `redirectUri` with `?code=…`, for `requestMoloniTokens`.
 *
 * @example
 * redirect(createMoloniAuthorizationAddress({ clientId, redirectUri: "https://platform.example.com/moloni" }));
 */
export function createMoloniAuthorizationAddress({ clientId, redirectUri }: { clientId: string; redirectUri: string }) {
  const address = new URL("https://www.moloni.pt/ac/root/oauth/");
  address.searchParams.set("response_type", "code");
  address.searchParams.set("client_id", clientId);
  address.searchParams.set("redirect_uri", redirectUri);
  return address.toString();
}

/**
 * Moloni's tokens, for an authorization code (`{ code, redirectUri }`, the web flow) or a refresh token
 * (`{ refreshToken }`, before the access token's hour is over): a GET to `/grant/`, as Moloni documents it. A refused
 * grant (Moloni answers 400 with `error` and `error_description`) throws `provider-authentication`.
 *
 * @example
 * const tokens = await requestMoloniTokens({ clientId, clientSecret }, { code, redirectUri });
 */
export async function requestMoloniTokens(
  { clientId, clientSecret, baseUrl = MOLONI_ADDRESS, fetch: send = fetch, now = Date.now }: MoloniDeveloper,
  grant: { code: string; redirectUri: string } | { refreshToken: string },
): Promise<MoloniTokens> {
  const address = new URL(`${baseUrl}/grant/`);
  const parameters: Record<string, string> =
    "code" in grant
      ? { grant_type: "authorization_code", redirect_uri: grant.redirectUri, code: grant.code }
      : { grant_type: "refresh_token", refresh_token: grant.refreshToken };
  for (const [name, value] of Object.entries({ ...parameters, client_id: clientId, client_secret: clientSecret }))
    address.searchParams.set(name, value);
  let response: Response;
  try {
    response = await send(address, { method: "GET", headers: { accept: "application/json" } });
  } catch {
    throw new InvoicingProviderError("provider-unavailable");
  }
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (response.status >= 500) throw new InvoicingProviderError("provider-unavailable");
  if (!response.ok || typeof body.access_token !== "string")
    throw new InvoicingProviderError(
      "provider-authentication",
      [body.error, body.error_description].filter((text): text is string => typeof text === "string"),
    );
  return {
    accessToken: body.access_token,
    refreshToken: String(body.refresh_token),
    expiresAt: now() + Number(body.expires_in) * 1000,
  };
}
