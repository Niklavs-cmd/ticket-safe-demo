# Durable local execution

Status: accepted.

The application module owns ordered reads, commands, scheduled settlement and durable completion. HTTP parsing and account authentication happen outside that queue, so an incomplete request body cannot hold up the marketplace.

The local EVM still executes the real contract. A versioned journal records signed transactions, their block times and results, deployment identity, descriptive event metadata, customer wallet identifiers and completed request IDs. Recovery replays those transactions from the recorded genesis time and checks transaction hashes and receipts. A runtime fingerprint rejects incompatible saved activity without overwriting it.

A command is acknowledged only after the new journal has been written to a temporary file, synchronized and renamed over the previous file. A failed save rolls back the EVM and metadata. If restoration fails, the process refuses further work until restart. This is local process recovery, not a guarantee against every filesystem or hardware failure.

One SQLite exclusive transaction holds the data-directory lock for the process lifetime. The operating system releases it after a crash. This avoids races when deleting stale process-ID lock files.

Browser mutations carry a request ID. Retrying that same command returns its saved result and current state; reusing the ID for different arguments is rejected. Passwords and login requests never enter this journal. The client keeps unresolved commands under the signed-in identity and provides an explicit result-check action.

The file adapter is bounded to 16 MiB and intended for small demonstrations. Tests can use an ephemeral application without file persistence. A production marketplace would need transactional storage, retention, migrations, backups and indexing beyond this design.
