/**
 * Why a provider failed, stored as the draft's `invoice_issue_failed.message_identifier` and translated by screens:
 * `provider-unavailable` (network, 5xx: retried), `provider-authentication` (a wrong or expired key or token),
 * `provider-refused` (the provider refused the document's data), `provider-missing` (no such document there),
 * `provider-conflict` (its state doesn't allow it, or company data is missing), `provider-unsupported` (it can't do
 * that).
 */
export type InvoicingProviderErrorIdentifier =
  | "provider-unavailable"
  | "provider-authentication"
  | "provider-refused"
  | "provider-missing"
  | "provider-conflict"
  | "provider-unsupported";
