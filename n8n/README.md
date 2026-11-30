# RoyaltyGuard n8n Workflow

This document covers the statement-processing workflow and the dedicated
dispute-delivery export. `royaltyguard-statement-processing.json` contains the
Drive audit path and a legacy combined dispute/escalation path.
`royaltyguard-dispute-send.json` is the export to import for the current
backend dispute-delivery integration.

The legacy combined export contains two independent entry paths that meet only at
**Final Audit Summary**:

1. A Google Drive CSV audit path.
2. An authenticated webhook path for sending a saved dispute and then sending
   an escalation email after a wait.

The owner reports that this workflow has passed an end-to-end test. This
documentation update does not repeat that test.

## Statement audit path

The audit path is connected as follows:

```text
Google Drive Trigger
-> Download File
-> Extract From File
-> AI Agent - Normalize
-> Normalize Royalty Data
-> HTTP Request
-> Expand Rate Requests
-> Rate Extraction
-> Calculate Royalty Leakage
-> IF Leakage
   true  -> Backend - Persist Audit (Draft Handoff) -> Final Audit Summary
   false -> Final Audit Summary
```

**Gemini Chat Model** is connected to **AI Agent - Normalize** as its language
model; it is not a sequential step in the main path.

### Node responsibilities and data movement

1. **Google Drive Trigger** polls every minute for one specifically selected
   file. It is not configured as a folder trigger.
2. **Download File** downloads its configured Drive file to binary property
   `data`. The trigger and download nodes have separate file selections in the
   export; confirm that they point to the intended same file before enabling
   the workflow.
3. **Extract From File** reads CSV with a comma delimiter, a header row, and
   BOM handling. This workflow does not support PDF statements.
4. **AI Agent - Normalize** uses **Gemini Chat Model** to map each CSV row to
   `trackName`, integer `plays`, `territory`, optional `tier`, and the original
   `actualPayout` text. The prompt forbids inventing fields or calculating
   rates, payouts, differences, shortfalls, or discrepancy status.
5. **Normalize Royalty Data** validates the file and row data after CSV
   extraction and Gemini normalization, before anything is sent to the
   backend:
   - Rejects PDFs and all non-CSV files.
   - Resolves platform from Drive `appProperties.platform`, then
     `ROYALTYGUARD_PLATFORM`, then recognized filename patterns. Known names
     include Spotify, Apple Music, YouTube Music, Amazon Music, and Audiomack.
   - Resolves statement period from Drive `appProperties.statementPeriod`,
     then `ROYALTYGUARD_STATEMENT_PERIOD`, then a supported year/quarter or
     year/month date in the filename.
   - Accepts `trackName`, `track_name`, `track`, or `title` for track;
     `eligibleUnits`, `eligible_units`, `plays`, `streams`, or `units` for
     units; `territory`, `country`, or `countryCode` for territory; and
     `actualPayout`, `actual_payout`, `payout`, or `royalty` for payout.
     Requires non-negative integer units and a non-negative payout with at
     most two decimal places. Non-empty tier-specific values stop for manual
     review.
   - Requires the AI row count to match the extracted CSV and compares each
     normalized value with the corresponding source row. It stops if required
     values are missing or AI output differs from the CSV.
   - Adds source metadata including the Drive file ID, filename, MIME type,
     parent folder ID, link, and available timestamps. The parent folder is
     fetched from Google Drive file metadata, not inferred from the filename.

Because this validation node runs after **Extract From File** and
**AI Agent - Normalize**, unsupported inputs may fail in those earlier nodes
before the explicit PDF/non-CSV validation message is reached.
6. **HTTP Request** posts the normalized statement and rows, including source
   metadata, to `POST /api/webhooks/n8n/statements`. The backend returns a
   `statementId`; **Expand Rate Requests** validates it and creates one rate
   request per royalty row.
7. **Rate Extraction** sends a GET request to the configured rate endpoint once per row with
   platform, territory, blank tier, and statement period. It sends
   `X-N8N-Webhook-Secret`. The endpoint returns the applicable rate; the
   workflow does not ask Gemini to determine rates.
8. **Calculate Royalty Leakage** uses integer/`BigInt` decimal arithmetic,
   computes expected payout from eligible units and the returned rate, rounds
   to cents, and compares expected payout with actual payout. It applies
   `ROYALTYGUARD_DISCREPANCY_THRESHOLD` (default `0.00`) and labels a positive
   over-threshold difference as a *potential discrepancy for review*.
9. **IF Leakage** branches on that calculated result. The true branch posts
   the n8n-produced audit results to
   `POST /api/webhooks/n8n/audit-results` through **Backend - Persist Audit
   (Draft Handoff)**. The false branch goes directly to the summary. Therefore
   this export only calls the audit-results persistence endpoint when a
   potential discrepancy is found; the statement and rows have already been
   submitted through the statement endpoint.
10. **Final Audit Summary** reports the audit totals, discrepancy count, and
    next step. For a potential discrepancy, the user opens it in RoyaltyGuard,
    generates and reviews the backend dispute draft, and then uses the
    separate send path below.

The backend endpoints are authenticated with the shared webhook secret. The
backend remains responsible for storage and persistence; the n8n Code node is
the primary deterministic calculation path for this workflow.

## Dedicated dispute email path

This path is not automatically started by the Drive audit branch. It begins
when the backend calls the n8n webhook:

```text
Webhook - Automatic Dispute Send
-> Validate Automatic Dispute
-> Already Sent?
   true  -> Respond - Idempotent Replay
   false -> Gmail - Send Automatic Dispute
              success -> Build Send Receipt
                       -> Gmail Message ID Present?
                          true  -> Persist Gmail Receipt to Backend
                                  -> Respond - Dispute Sent
                          false -> Respond - Uncertain Gmail Receipt
              error   -> Classify Gmail Failure
                       -> Respond - Gmail Failure
```

- **Webhook - Automatic Dispute Send** accepts `POST
  /webhook/royaltyguard-multiplatform-approved-send`. `Validate Automatic
  Dispute` checks `X-N8N-Webhook-Secret`, the saved dispute payload and
  eligibility facts supplied by the backend, and the stable `dispute-<id>`
  idempotency key. The backend enforces authentication and dispute ownership
  before calling this webhook.
- **Gmail - Send Automatic Dispute** sends the recipient, subject, and body.
  Gmail retries are disabled. The workflow retains Gmail's returned message
  and thread IDs in its receipt.
- **Persist Gmail Receipt to Backend** posts the receipt to
  `/api/webhooks/n8n/dispute-send-receipt` with the shared webhook secret
- It runs only when a non-empty Gmail message ID exists. It retries only this
  idempotent persistence request, not Gmail delivery, and must complete before
  the successful webhook response.
- The replay branch returns its saved receipt and never enters Gmail. A
  missing message ID or ambiguous Gmail failure returns an uncertain outcome;
  only an allowlisted definitive Gmail client rejection is marked safe to
  retry. RoyaltyGuard never automatically retries an uncertain send.

The legacy combined workflow's escalation path is separate from the dedicated
delivery integration. It waits and sends an escalation email without
automated reply detection or an approval gate; configure its fixed recipient
and delay deliberately before enabling that legacy path. It is not part of
`royaltyguard-dispute-send.json`.

## Configuration and credentials

Configure values in the appropriate n8n or backend environment. Do not put
secrets in this README or in workflow expressions as literal values.

| Setting | Used for |
|---|---|
| `ROYALTYGUARD_BACKEND_URL` | Backend origin reachable from n8n. Set explicitly when n8n runs in Docker or on another host; `localhost` then refers to the n8n runtime, not the backend. |
| `N8N_WEBHOOK_SECRET` | Shared secret sent as `X-N8N-Webhook-Secret` to backend statement, rate, audit, and dispute-receipt endpoints. |
| `ROYALTYGUARD_RATE_API_URL` | Optional full rate endpoint URL; defaults to the backend `/api/webhooks/n8n/royalty-rate` endpoint. |
| `ROYALTYGUARD_DISCREPANCY_THRESHOLD` | Audit threshold; defaults to `0.00`. |
| `ROYALTYGUARD_PLATFORM` | Fallback platform when Drive metadata and filename do not supply one. |
| `ROYALTYGUARD_STATEMENT_PERIOD` | Fallback statement period when Drive metadata and filename do not supply one. |
| `N8N_STATEMENT_ARTIST_ID` | Optional legacy backend fallback used only when `sourceMetadata.parentFolderId` is absent. |
| `N8N_BASE_URL` | Backend `.env` setting for the n8n origin used by backend dispute delivery. |
| `N8N_DISPUTE_WEBHOOK_PATH` | Backend `.env` setting; use `/webhook/royaltyguard-multiplatform-approved-send` for this export. |
| `N8N_WEBHOOK_HEADER_NAME` | Backend `.env` setting; use `X-N8N-Webhook-Secret`, which the exported workflow validates. |

Select the existing Gmail credential for **Gmail - Send Automatic Dispute**
after importing `royaltyguard-dispute-send.json`. For the separate statement
workflow, select or create:

- **Google Drive account** (`Google Drive OAuth2 API`) for the trigger and
  download nodes.
- **Google Gemini(PaLM) Api account** for **Gemini Chat Model**.
- `N8N_WEBHOOK_SECRET` in the n8n runtime environment. It must match the
  backend secret and is sent to the callback endpoint as
  `X-N8N-Webhook-Secret`.
- **Gmail account** (`Gmail OAuth2`) for the Gmail nodes in the applicable
  workflow.

The JSON contains credential references and file selections, not reusable
credentials. Re-select credentials in the target n8n instance; never copy
credential IDs or secret values into source control.

## Limitations and remaining setup

- Configure the Google Drive trigger to watch each artist's actual statement
  folder (one watcher/workflow instance per folder when needed). The workflow
  fetches the source file's parent folder ID and submits it as
  `sourceMetadata.parentFolderId`.
- Apply migration `014_create_artist_statement_folders.sql` and map each
  existing artist's folder ID in `artist_statement_folders`. A folder without
  a mapping fails closed; the legacy artist ID is used only when no folder ID
  was supplied.
- PDF files and non-empty rate tiers stop for manual review.
- Only the potential-discrepancy branch calls the audit-results endpoint.
- The dispute path sends an escalation email after its wait without checking
  for a reply or requesting approval.
- Configure the fixed escalation recipient, verify the wait duration, assign
  credentials, and align backend/n8n webhook settings before using a new n8n
  instance.
- Confirm that the target database has the existing migrations required by
  statement source metadata and idempotency. Importing the workflow does not
  apply database migrations.
- Import `royaltyguard-dispute-send.json`, re-select the configured **Gmail
  account** credential, set `ROYALTYGUARD_BACKEND_URL` to an address reachable
  from n8n, set matching `N8N_WEBHOOK_SECRET` values on both runtimes, and
  activate this workflow. The export is intentionally inactive and does not
  modify a live n8n instance.
- The supplied JSON does not specify a workflow activation state. Confirm the
  desired activation state in n8n after setup.
