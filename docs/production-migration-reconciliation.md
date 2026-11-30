# Production migration history reconciliation

## Current state

The production Supabase project `stzziwphennkzqhsenlo` reports the following migration versions that are not present under `supabase/migrations/` on the production branch:

| Version | Production migration name |
| --- | --- |
| `20261127113515` | `create_specialties_catalog_staging_20261127` |
| `20261127123303` | `create_specialty_catalog_reconciliation` |
| `20261127123951` | `backup_catalog_before_official_csv_migration` |
| `20261127124148` | `load_official_csv_catalog_preserve_adra_v2` |
| `20261127124259` | `rebuild_official_catalog_prerequisite_links` |
| `20261127124342` | `canonicalize_prerequisite_display_names` |

These entries were confirmed against the live `supabase_migrations.schema_migrations` history and compared with the migration files in the `cloudflare-migration`, `feature/community-chat`, and `feature/usernames` branches.

## Why this is not being papered over

The six missing entries include catalog staging, backup, CSV import, and prerequisite reconstruction operations. The migration history stores the applied version/name records, but the available project interface does not expose the original SQL bodies. The source files were not found in the inspected repository branches.

Creating empty placeholder migrations, inserting fake history rows, or inventing replacement SQL would make a fresh database appear reproducible while silently omitting the actual data transformation. Re-running a reconstructed catalog import against production could also overwrite or duplicate user-maintained catalog data.

Therefore, this document records the drift without changing production data or migration history.

## Safe resolution required before a fresh-environment rebuild

1. Recover the exact six SQL files from the original migration source, deployment archive, or operator-controlled backup.
2. Review the catalog import against the authoritative source file and confirm its expected row count and ADRA code mapping. Do not run the import against the current production database.
3. Store the recovered files in this repository with their original version prefixes and original SQL bodies.
4. Compare their effects with the current production schema and catalog before considering any replay.
5. For a new Supabase project, apply the recovered migrations in version order and validate catalog counts, codes, categories, and prerequisite relationships.
6. Keep production migration history unchanged unless a deliberate, reviewed reconciliation procedure establishes that a specific entry is incorrect.

## Verified production snapshot at audit time

- 519 specialties
- 11 categories
- 5 levels
- 106 prerequisite links
- 0 specialties without a category
- 0 dangling prerequisite references
- 0 duplicate specialty codes
- The two `Mayordomía` entries are intentional separate records with distinct codes and categories.

This snapshot is a diagnostic reference, not a substitute for the original catalog migration or CSV.
