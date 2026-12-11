---
title: Troubleshooting
description: "Fix common problems and recover an account"
---

# Troubleshooting

## Common problems

| Problem | Fix |
|---|---|
| The container stops with `AUTH_SECRET is not set` | Create the `.env` file as described in [Install](install). |
| A form does not save | Add the address of the app to `PUBLIC_APP_ORIGINS`. |
| Sign-in fails without an error | Use HTTPS, or set `AUTH_COOKIE_SECURE=false`. |
| Too many sign-in attempts | Wait 15 minutes, or restart the container. |
| No push notifications | Use HTTPS. On iPhone and iPad, add the app to the Home Screen. |

The container log contains the error details:

```bash
docker compose logs motomate
```

## Forgotten password

With [email](configuration#email) set up, select **Forgot password?** on the sign-in page.

Without email, reset the password on the server:

```bash
docker compose exec motomate motomate user reset-password you@example.com
```

> [!NOTE]
> The command prints the new password one time and signs the account out on all devices.

## Other account commands

The `motomate` command manages accounts on the server. It requires no email and no sign-in.

| Command | Result |
|---|---|
| `motomate user list` | All accounts |
| `motomate user create <email>` | A new account with a generated password |
| `motomate user set-email <email> <new-email>` | A new sign-in email |
| `motomate user revoke-sessions <email>` | The account signed out on all devices |

Prefix each command with `docker compose exec motomate`. Add `--help` for all options.
