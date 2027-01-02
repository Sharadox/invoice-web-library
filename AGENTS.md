# invoice-web-library: agent guide

Read the workspace guide first, [`../sharadox-tool/AGENTS.md`](https://github.com/Sharadox/sharadox-tool/blob/index/AGENTS.md): its rules are never broken, and its topic files in `../sharadox-tool/agent/topic/` (`library.md` and `engineering-standard.md` here) hold the details. This file holds only what is particular to this repository.

## What it is for

Invoices for web applications: invoices, receipts and credit notes through a certified invoicing provider, or recorded from elsewhere, behind one provider interface.

## Commands

`pnpm install`, then `pnpm verify` runs every quick check (format, lint, type check, unit tests, build); `ship` runs it before pushing. Also:

- **Test:** `pnpm test:unit` (Vitest, 100% coverage), `pnpm test:benchmark`.
- **Build:** `pnpm build`.
- **Documentation:** `pnpm documentation:build` (`documentation-generate`: `documentation.json`, `llms.txt` and the README from the JSDoc and `source/guide/index.md`; never edit those three by hand, `pnpm lint` fails while they are stale).

## Where it fits

A library of the platform (see the workspace's `plan/2026-12-21-platform.md`, D5 Invoices, the Invoicing research and
the Money section): it holds no other domain library's code (the client comes from the party library through the
injected `readCustomer`; its id and the PDF's file are plain references, `INVOICE_OUTSIDE_REFERENCES`). Its tables
follow the workspace's Database rules, built with database-web-library's helpers; its migrations are forward only.
Every action is also an operation in `invoice-operation`; every screen's words are in `invoice-words`.

- **The provider interface** (`invoicing-provider`) is the seam: a provider is one module, its stand-in and a
  migration adding its origin table (README, "Adding a provider"). Providers are tested against their documented
  requests and answers through a stand-in `fetch` (`test-invoice-express`, `test-moloni`), never the network, and
  never with a real key.
- **A legal document is never made here:** the provider makes it, or it is recorded from elsewhere. Totals stored are
  the provider's own once issued.
- **Never twice:** plan (draft) first, then issue outside any transaction with the invoice id as the provider's
  idempotency key; failures are recorded and retried.

## Specialist

An agent opened here is this repository's specialist (the workspace guide's "Agents and worktrees"): it changes only this repository, ships with `ship`, `check` and `merge`, and reports back to the orchestrator.

## License

Sharadox Open Source License (Licença de Código Aberto Sharadox), version 0.3.0 (`LICENSE.md`; see `license.md`).
