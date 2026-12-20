MotoMate is a self-hosted maintenance journal for riders and enthusiasts, not a managed or enterprise service. We do not advise public (Internet-facing) exposure—only use properly secured environments behind additional OIDC, tunnels, or private VPNs, and keep authentication enabled whenever required.

Only submit security vulnerabilities if protected resources can be accessed without authentication when it is required.

**Considerations** <br>
What we don't consider as security vulnerabilities:
- Your public-facing instance of MotoMate without Authentication was defaced by malicious actors.
- A malicious actor has breached your server, accessed your database and reversed the password hashes of MotoMate users.
- A malicious actor has breached your server and replaced the Root User's Username and Password hashes with his own.
- Malware installed on your browser via extensions have injected malicious code (i.e.: clickjacking).

What we do consider as security vulnerabilities:
- Records data being accessed and modified by unauthenticated or unauthorized users.
- Malicious code that has found its way into the repository.

**Reporting a vulnerability** <br>
Do not open a public issue for security reports. Use GitHub's private vulnerability reporting (Security Advisories) on this repository if enabled, or contact the maintainer directly.

Include:
- Affected version or commit
- Steps to reproduce and impact
- Any relevant config or environment notes (with secrets redacted)

Expect a best-effort response from from the project maintainers.
