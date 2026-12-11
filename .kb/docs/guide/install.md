---
title: Install
description: "Run MotoMate with Docker Compose"
---

# Install

MotoMate runs as one Docker container. The steps below start it on port `3000`.

## 1. Create a folder and a secret

```bash
mkdir motomate && cd motomate
echo "AUTH_SECRET=$(openssl rand -hex 32)" > .env
```

> [!WARNING]
> Back up the `.env` file. A different secret makes saved S3 and Paperless-ngx passwords unreadable.

## 2. Create `docker-compose.yml`

```yaml [docker-compose.yml]
services:
  motomate:
    image: ghcr.io/hawkinslabdev/motomate:latest
    ports:
      - "3000:3000"
    volumes:
      - ./data:/app/data
      - ./uploads:/app/uploads
    environment:
      - TZ=Europe/Amsterdam
      - PUBLIC_APP_URL=http://localhost:3000
      - PUBLIC_APP_ORIGINS=http://localhost
      - AUTH_SECRET=${AUTH_SECRET}
    restart: unless-stopped
```

Set `TZ` to your time zone. For access from other devices, replace `localhost` with the address of the server.

## 3. Start

```bash
docker compose up -d
```

Open `http://localhost:3000` and create your account. The first account can always register. Registration for further accounts is closed by default (`AUTH_ALLOW_REGISTRATION`).

After sign-up, the app asks for your first vehicle and the maintenance tasks to track. Both can be changed later.

## Next steps

For a domain with HTTPS, set the [address and cookies](configuration#address-and-https). For email reminders, set up [email](configuration#email).
