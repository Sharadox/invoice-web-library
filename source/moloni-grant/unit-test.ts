import { expect, test } from "vitest";
import {
  createMoloniAuthorizationAddress,
  MOLONI_ADDRESS,
  requestMoloniTokens,
} from "@sharadox/invoice-web-library/moloni-grant";
import { createTestMoloni } from "@sharadox/invoice-web-library/test-moloni";

const developer = (moloni: ReturnType<typeof createTestMoloni>) => ({
  clientId: "developer",
  clientSecret: "secret",
  fetch: moloni.fetch,
  now: () => 1_000,
});

test("the address that asks a person to let the application in", () => {
  expect(
    createMoloniAuthorizationAddress({ clientId: "developer", redirectUri: "https://platform.example.com/moloni" }),
  ).toBe(
    "https://www.moloni.pt/ac/root/oauth/?response_type=code&client_id=developer&redirect_uri=https%3A%2F%2Fplatform.example.com%2Fmoloni",
  );
});

test("an authorization code and then a refresh token give tokens for an hour", async () => {
  const moloni = createTestMoloni();
  const first = await requestMoloniTokens(developer(moloni), {
    code: "authorization-code",
    redirectUri: "https://platform.example.com/moloni",
  });
  expect(first).toEqual({ accessToken: "access-2", refreshToken: "refresh-2", expiresAt: 3_601_000 });
  expect(moloni.requests[0]).toMatchObject({
    method: "GET",
    url: `${MOLONI_ADDRESS}/grant/?grant_type=authorization_code&redirect_uri=https%3A%2F%2Fplatform.example.com%2Fmoloni&client_id=developer`,
  });
  await expect(requestMoloniTokens(developer(moloni), { refreshToken: "refresh-2" })).resolves.toMatchObject({
    accessToken: "access-3",
  });
});

test("refused grants, and a network or a server that fails", async () => {
  const moloni = createTestMoloni();
  await expect(requestMoloniTokens(developer(moloni), { refreshToken: "old" })).rejects.toMatchObject({
    identifier: "provider-authentication",
    details: ["invalid_grant", "Invalid refresh token"],
  });
  await expect(
    requestMoloniTokens(
      { ...developer(moloni), clientSecret: "wrong" },
      { code: "authorization-code", redirectUri: "x" },
    ),
  ).rejects.toMatchObject({ details: ["invalid_client", "The client credentials are invalid"] });
  await expect(requestMoloniTokens(developer(moloni), { code: "other", redirectUri: "x" })).rejects.toMatchObject({
    identifier: "provider-authentication",
  });
  moloni.failNext(503);
  await expect(requestMoloniTokens(developer(moloni), { refreshToken: "refresh-1" })).rejects.toMatchObject({
    identifier: "provider-unavailable",
  });
  moloni.failNext(200, { nothing: true });
  await expect(requestMoloniTokens(developer(moloni), { refreshToken: "refresh-1" })).rejects.toMatchObject({
    identifier: "provider-authentication",
    details: [],
  });
  const offline = (async () => {
    throw new TypeError("fetch failed");
  }) as typeof fetch;
  await expect(
    requestMoloniTokens({ clientId: "a", clientSecret: "b", fetch: offline }, { refreshToken: "c" }),
  ).rejects.toMatchObject({ identifier: "provider-unavailable" });
  const html = (async () => new Response("<html>", { status: 502 })) as typeof fetch;
  await expect(
    requestMoloniTokens({ clientId: "a", clientSecret: "b", fetch: html }, { refreshToken: "c" }),
  ).rejects.toMatchObject({
    identifier: "provider-unavailable",
  });
});
