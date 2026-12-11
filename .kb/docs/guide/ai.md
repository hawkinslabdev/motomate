---
title: AI assistants (MCP)
description: "Connect Claude Code, VS Code or Cursor to MotoMate through the MCP server"
---

# AI assistants (MCP)

The MCP server at `/api/mcp` connects AI clients to MotoMate through the Model Context Protocol. An AI client with access reads vehicles, maintenance, service logs, odometer readings, notes, expenses and document details. An API key with read and write access also logs services, odometer readings, notes and expenses.

The MCP server is off for every account by default.

## Turn on the MCP server

1. Go to **Settings**, **Developer**.
2. Turn on **MCP server**.

![MCP server switch off](/images/mcp-off.webp){width="576" height="84"}

The card then contains the **Allow deletes** switch, the endpoint address and a client configuration.

![MCP server switch on, with Allow deletes, endpoint and client configuration](/images/mcp-on.webp){width="576" height="685"}

## Create an API key

1. Under **API keys**, select **New key**.
2. Enter a name, for example `Mistral Code`.
3. Keep **MCP access** checked.
4. Select **Create key** and copy the key.

![New API key form with MCP access on](/images/mcp-key-create.webp){width="526" height="295"}

Keys with MCP access have an **MCP** label. To change MCP access of an existing key, open the key menu and select **Enable MCP** or **Disable MCP**.

| Key access | MCP tools |
|---|---|
| Read only | Read tools |
| Read and write | Read tools and log tools |
| Read and write, with **Allow deletes** on | Read tools, log tools and the delete tool |

List tools return 50 entries by default and 200 at most. Service logs, odometer readings, notes and expenses filter by date (`from`, `to`) and text (`query`). Documents filter by text.

## Connect a client

The client sends the API key in an `Authorization` header. Replace `garage.example.com` with the address of your installation and `<key>` with the API key.

### Claude Code

```bash
claude mcp add --transport http motomate https://garage.example.com/api/mcp --header "Authorization: Bearer <key>"
```

### VS Code

Add the server to `.vscode/mcp.json`:

```json
{
  "servers": {
    "motomate": {
      "type": "http",
      "url": "https://garage.example.com/api/mcp",
      "headers": { "Authorization": "Bearer <key>" }
    }
  }
}
```

### Cursor

Add the server to `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "motomate": {
      "url": "https://garage.example.com/api/mcp",
      "headers": { "Authorization": "Bearer <key>" }
    }
  }
}
```

Clients that sign in with OAuth connect through [single sign-on](#sign-in-with-single-sign-on).

## Sign in with single sign-on

AI clients with OAuth support sign in with the identity provider of [single sign-on](integrations#single-sign-on), without an API key. Single sign-on for MCP is off by default.

1. Configure [single sign-on](integrations#single-sign-on) and set `MCP_OIDC=true`.
2. In the identity provider, add the redirect URL of the AI client to the MotoMate client.
3. Sign in to MotoMate with single sign-on once. This links the account.
4. Turn on **MCP server** in **Settings**, **Developer**.
5. Add `https://garage.example.com/api/mcp` to the AI client without a header. If the client asks for a client ID and secret, enter `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET`.

| Requirement | Value |
|---|---|
| Access token | A JWT signed by `OIDC_ISSUER`, with a `scope` or `scp` claim. ID tokens are refused. |
| Audience (`aud` or `azp`) | `OIDC_CLIENT_ID` or `https://garage.example.com/api/mcp`. `MCP_OIDC_AUDIENCE` replaces both values. |
| Access | Read and write. **Allow deletes** applies. |

With `MCP_OIDC=true`, some clients ignore a configured `Authorization` header and start the OAuth sign-in. Use an API key in those clients with `MCP_OIDC` off.

## Example prompts

The AI client combines MotoMate tools with files, other MCP servers or command output in the same conversation.

::: details Check what needs attention
```text
Which maintenance is overdue or due soon on my bikes? Sort by urgency.
```
:::

::: details Log a workshop invoice
```text
Here is the invoice from my garage (invoice.pdf). Log the service on the Vespa with the date, odometer reading and total cost, and link it to the matching maintenance tasks. Add the parts list as a note.
```
:::

::: details Import odometer readings from an OBD2 logger
```text
Read trips.csv from my OBD2 logger. Log the last odometer reading of each week for the CB500F. Skip weeks that already have a reading.
```
:::

::: details Import fuel receipts
```text
Read the fuel receipts in fuel-2026.csv from my fuel app. Add each receipt as a fuel expense on the Ténéré with the date and amount.
```
:::

::: details Sync with garage software
```text
List the service logs of the Vespa since January. Compare them with the work orders in the garage software and tell me which jobs are missing in MotoMate. Do not log anything yet.
```
:::

::: details Plan a trip
```text
I ride 1,800 km on the Ténéré next month. Which maintenance falls due before or during the trip?
```
:::

## Allow deletes

**Allow deletes** adds a tool that deletes service logs, odometer readings, notes and expenses. Deleted entries cannot be restored. **Allow deletes** is off by default. Turning off **MCP server** also turns off **Allow deletes**.

## Safeguards

- An odometer reading more than 5,000 km, 3,000 mi or 200 hours above the latest reading requires confirmation from the user.
- A service, odometer reading or expense with the same date and values as an existing entry on that date is not logged twice.
- One API key logs, changes or deletes at most 300 entries in 15 minutes.
- The server log contains one line for each entry an AI client logs or deletes.
- Demo installations do not allow MCP access.

## Agent guide

`/llms.txt` and `/llms-full.txt` contain the instructions for AI clients: workflows, rules, error codes and every tool with its input schema. Both files are public and contain no account data.

## Turn off the MCP server for all accounts

Set `MCP_ENABLED=false`. `/api/mcp`, `/llms.txt`, `/llms-full.txt` and `/.well-known/oauth-protected-resource` then return "not found", and **Settings**, **Developer** contains no MCP settings.
