---
title: Configuration
description: "Address, email, registration and reminder settings"
---

# Configuration

Settings are environment variables in the `environment` section of `docker-compose.yml`. The [example file](https://github.com/hawkinslabdev/motomate/blob/main/docker-compose.yml) lists the common ones. Most installations need the address and email settings. Apply a change with:

```bash
docker compose up -d
```

## Address and HTTPS

| Variable | Value |
|---|---|
| `PUBLIC_APP_URL` | The address of the app, for example `https://garage.example.com`. Links in emails use this address. |
| `PUBLIC_APP_ORIGINS` | The same address. Separate several addresses with commas. |
| `AUTH_COOKIE_SECURE` | `true` for HTTPS. |

For a reverse proxy, also set `ADDRESS_HEADER=x-forwarded-for` and `XFF_DEPTH` to the number of proxies.

### Optional hardening

With HTTPS through a reverse proxy on the same server, these settings limit cookies to HTTPS and close port `3000` to other devices:

```yaml [docker-compose.yml]
    ports:
      - "127.0.0.1:3000:3000"
    environment:
      - AUTH_COOKIE_SECURE=true
```

## Email

Email is required for email reminders, sign-in links and password reset. Use the SMTP details of your mail provider.

```yaml [docker-compose.yml]
      - SMTP_HOST=smtp.example.com
      - SMTP_PORT=587
      - SMTP_USER=you@example.com
      - SMTP_PASS=your-password
      - SMTP_FROM=garage@example.com
```

## Registration

| Variable | Default | Effect |
|---|---|---|
| `AUTH_ALLOW_REGISTRATION` | `false` | `true` allows anyone with the address to create an account. |

<div class="tip custom-block">

With registration open, a magic link request for an unknown email address creates an account for that address. Without [SMTP](#email), the link is written to the server log.

</div>

To create an account with registration closed, use the [account commands](troubleshooting#other-account-commands).

## Reminders

| Variable | Default | Effect |
|---|---|---|
| `CRON_INTERVAL_HOURS` | `1` | Hours between reminder checks |
| `NOTIFY_QUIET_HOURS` | `22-8` | Hours without notifications |

## Uploads

`BODY_SIZE_LIMIT` is the maximum upload size in bytes. The default is `20971520` (20 MB).

## MCP server

| Variable | Default | Effect |
|---|---|---|
| `MCP_ENABLED` | `true` | `false` turns off `/api/mcp`, `/llms.txt`, `/llms-full.txt` and the MCP settings. See [AI assistants (MCP)](ai). |
| `MCP_OIDC` | `false` | `true` accepts access tokens from the single sign-on provider on `/api/mcp`. See [Sign in with single sign-on](ai#sign-in-with-single-sign-on). |
| `MCP_OIDC_AUDIENCE` | `OIDC_CLIENT_ID` and `<address>/api/mcp` | Accepted token audiences, separated by commas. |

## Single sign-on

See [Integrations](integrations#single-sign-on).
