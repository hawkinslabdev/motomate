---
title: Integrations
description: "API, AI assistants, Home Assistant, S3, Paperless-ngx and single sign-on"
---

# Integrations

All integrations are optional. Uploaded files are always stored on your own server first.

## API

Create an API key under **Settings**, **Developer**. A key is read-only or read and write.

```bash
curl -H "Authorization: Bearer <key>" https://garage.example.com/api/v1/vehicles
```

The API reference is available at `/api/docs` on your installation.

## AI assistants

AI clients such as Claude Code, VS Code and Cursor connect through the MCP server. See [AI assistants (MCP)](ai).

## Home Assistant

1. In Home Assistant, create an automation with a **Webhook** trigger and copy the webhook URL.
2. Go to **Settings**, **Notifications**, enable **Home Assistant** and paste the URL.
3. Select **Send test**.

## S3 copy of uploads

Uploads are copied to S3-compatible storage, such as AWS S3, Backblaze B2 or MinIO. Enter the endpoint, region, bucket and keys under **Settings**, **Integrations**, **S3**.

## Paperless-ngx

Uploaded documents are sent to a Paperless-ngx server. Enter the URL and an API token under **Settings**, **Integrations**, **Paperless-ngx**. **Also archive maintenance reports** includes the PDF service reports.

## Single sign-on

Sign-in through Authentik, Keycloak, Pocket ID or another OpenID Connect provider requires these variables in `docker-compose.yml`:

```yaml [docker-compose.yml]
      - OIDC_ISSUER=https://idp.example.com
      - OIDC_CLIENT_ID=motomate
      - OIDC_CLIENT_SECRET=your-secret
      - OIDC_NAME=SSO
```

The redirect URL in the provider is the app address followed by `/oidc/callback`. `OIDC_ALLOW_SIGNUP=true` creates an account at the first sign-in.
