# Local accounts and administrative access

Status: accepted.

Customers register with a name, email and password. Passwords are stored as salted scrypt hashes in a local SQLite database. Session cookies hold random bearer tokens; the database stores only token hashes and expiration times. Sessions expire after eight hours and are revoked on logout. The cookie is HTTP-only and same-site strict. Local HTTP does not use a Secure cookie; public deployment requires HTTPS and a revised deployment configuration.

The first launch creates one administrator. An optional environment password can be supplied before that launch; otherwise the application generates a password and prints it in the local terminal. Later launches never silently change the stored password. Registration never grants administrative access.

The HTTP interface derives customer roles from the session. A supplied role cannot let a customer or administrator spend as another fan. Only an administrator can invoke gate checks, refund decisions and event setup. Clock advancement and reset are grouped separately under collapsed testing controls.

Each registered fan gets a distinct deterministic local test wallet funded by an ordinary recorded transaction. These wallets are controlled by the local application and use public development key material. They must never hold real assets. Identity records and password hashes are separate from transaction recovery data; names, email addresses and passwords do not enter the contract.

This establishes real local account separation without introducing an external identity provider. Email verification, password recovery, account deletion, MFA and public-service abuse controls are not implemented. They remain requirements before a public pilot.
