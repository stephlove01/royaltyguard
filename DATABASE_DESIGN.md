# RoyaltyGuard — Database Design

All monetary amounts and rates in seed/demo data are **fictional** for the capstone demo.

## 1. Database

**Database:** MySQL

The database is the persistent system of record for RoyaltyGuard.

## 2. Core Relationships

```text
User
  │
  └── Artist
        │
        └── Statement
              │
              └── Track/Royalty Row
                    │
                    └── Audit
                          │
                          └── Discrepancy
                                │
                                └── Dispute
```

## 3. Core Tables

### users

| Column | Type | Notes |
|---|---|---|
| id | BIGINT | PK |
| email | VARCHAR | Unique |
| password_hash | VARCHAR | Required for capstone JWT auth |
| name | VARCHAR | User name |
| created_at | DATETIME | Required |
| updated_at | DATETIME | Required |

### artists

| Column | Type | Notes |
|---|---|---|
| id | BIGINT | PK |
| user_id | BIGINT | FK → users |
| name | VARCHAR | Artist name |
| created_at | DATETIME | Required |
| updated_at | DATETIME | Required |

### artist_statement_folders

Maps each configured Google Drive statement folder to one existing artist.
Folder IDs are unique; one artist may have multiple statement folders.

| Column | Type | Notes |
|---|---|---|
| folder_id | VARCHAR(255) | Google Drive folder ID; PK |
| artist_id | BIGINT | FK → artists |
| created_at | DATETIME | Mapping creation time |

Migration `014_create_artist_statement_folders.sql` creates this table.
n8n submits the file's actual `parentFolderId`; the backend never accepts an
artist ID from the workflow and never creates an artist from a folder.

### statements

| Column | Type | Notes |
|---|---|---|
| id | BIGINT | PK |
| artist_id | BIGINT | FK |
| platform | VARCHAR | Simulated source (e.g. Spotify, Apple Music, YouTube Music, Amazon Music, Audiomack) |
| file_name | VARCHAR | Original file name |
| file_type | VARCHAR | csv/pdf/etc. |
| statement_period | VARCHAR | Period represented |
| storage_location | TEXT | Local path or source URI (e.g. Google Drive) |
| source_metadata | JSON | Optional source file ID, MIME type, location, and timestamps |
| source_file_id | VARCHAR(255) NULL | Unique Google Drive idempotency key for n8n-created statements |
| status | VARCHAR | Processing status |
| created_at | DATETIME | Required |
| updated_at | DATETIME | Required |

### royalty_rows

| Column | Type | Notes |
|---|---|---|
| id | BIGINT | PK |
| statement_id | BIGINT | FK |
| track_name | VARCHAR | Track |
| plays | BIGINT | Eligible units |
| territory | VARCHAR | Territory |
| tier | VARCHAR | Optional |
| actual_payout | DECIMAL | Reported royalty from statement (demo) |
| created_at | DATETIME | Required |

### royalty_rates

Stores **configurable demo rates** for capstone audits (not official platform payout rates).

| Column | Type | Notes |
|---|---|---|
| id | BIGINT | PK |
| platform | VARCHAR | Simulated platform name |
| territory | VARCHAR | Optional territory |
| rate | DECIMAL | Demo rate (e.g. Spotify 0.004) |
| currency | VARCHAR | Currency |
| effective_from | DATE | Start |
| effective_to | DATE | Optional end |
| source | VARCHAR | e.g. `demo_seed` |
| created_at | DATETIME | Required |

Suggested demo seed values: Spotify 0.004, Apple Music 0.006, YouTube Music 0.003, Amazon Music 0.005, Audiomack 0.002.

### audits

| Column | Type | Notes |
|---|---|---|
| id | BIGINT | PK |
| statement_id | BIGINT | FK |
| status | VARCHAR | pending/completed/failed |
| total_expected | DECIMAL | Expected |
| total_actual | DECIMAL | Actual |
| total_difference | DECIMAL | Difference |
| created_at | DATETIME | Required |
| updated_at | DATETIME | Required |

`statement_id` has a unique key so retries update one audit per statement.

### discrepancies

| Column | Type | Notes |
|---|---|---|
| id | BIGINT | PK |
| audit_id | BIGINT | FK |
| royalty_row_id | BIGINT | FK |
| expected_amount | DECIMAL | Expected |
| actual_amount | DECIMAL | Actual |
| difference | DECIMAL | Difference |
| threshold | DECIMAL | Applied threshold |
| status | VARCHAR | Open/resolved/etc. |
| created_at | DATETIME | Required |

`(audit_id, royalty_row_id)` has a unique key so retries update one
discrepancy per royalty row.

### disputes

| Column | Type | Notes |
|---|---|---|
| id | BIGINT | PK |
| discrepancy_id | BIGINT | FK |
| recipient | VARCHAR | Recipient |
| subject | VARCHAR | Email subject |
| body | TEXT | Draft/sent content |
| status | VARCHAR | Draft/sending/send_failed/send_uncertain/sent/responded/escalated |
| approved_at | DATETIME | Historical manual-approval time, retained for existing records |
| send_attempted_at | DATETIME | Time the backend submitted the idempotent request |
| provider_message_id | VARCHAR | Gmail message identifier returned by n8n |
| provider_thread_id | VARCHAR | Gmail thread identifier returned by n8n |
| send_receipt | JSON | Verified n8n/Gmail delivery receipt |
| sent_at | DATETIME | Optional |
| response_at | DATETIME | Optional |
| follow_up_at | DATETIME | Optional |
| created_at | DATETIME | Required |
| updated_at | DATETIME | Required |

## 4. Constraints

- Foreign keys must be enforced.
- Emails should be unique where appropriate.
- Monetary fields use DECIMAL.
- Required relationships must not be nullable.
- Status fields should use controlled values.
- Add indexes to common lookup fields.

## 5. Important Indexes

Suggested:
- `users.email`
- `artists.user_id`
- `statements.artist_id`
- `statements.status`
- `royalty_rows.statement_id`
- `audits.statement_id`
- `discrepancies.audit_id`
- `discrepancies.status`
- `disputes.status`
- `disputes.follow_up_at`

## 6. Migration Policy

Schema changes must be versioned through migrations.

Do not manually change production tables without recording the migration.
