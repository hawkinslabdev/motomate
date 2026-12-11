---
title: Updates and backups
description: "Install a new version and back up your data"
---

# Updates and backups

All commands on this page run in the folder that contains `docker-compose.yml`.

## Install a new version

> [!IMPORTANT]
> Make a [backup](#back-up) before you update.

```bash
docker compose pull
docker compose up -d
```

The new version updates the database at startup. The [releases](https://github.com/hawkinslabdev/motomate/releases) page describes the changes in each version.

## Back up

The `data` folder contains the database. The `uploads` folder contains documents and photos. A backup requires both folders and the `.env` file.

> [!WARNING]
> A backup without the same `.env` file makes saved S3 and Paperless-ngx passwords unreadable.

```bash
docker compose stop
tar czf motomate-backup-$(date +%F).tar.gz data uploads .env
docker compose start
```

The app is unavailable for a few seconds during the backup.

The file name contains the date in `yyyy-MM-dd` format, for example `motomate-backup-2026-12-11.tar.gz`.

## Restore

The command below restores the newest backup:

```bash
docker compose stop
tar xzf "$(ls motomate-backup-*.tar.gz | tail -n 1)"
docker compose start
```

> [!TIP]
> To restore an older backup, replace the part in quotes with its file name, for example `motomate-backup-2026-12-11.tar.gz`.
