# Security policy

Please report vulnerabilities privately through GitHub Security Advisories on this repository (Security tab, Report a vulnerability), not in a public issue. Include steps to reproduce. Expect an acknowledgement within a few days.

Secrets (endpoint secrets, `JWT_SECRET`, `ENCRYPTION_KEY`) must never be committed. Use `.env`, which is git-ignored.
