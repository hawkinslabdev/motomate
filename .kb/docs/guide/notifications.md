---
title: Notifications
description: "Reminders by email, push notification or Home Assistant"
---

# Notifications

MotoMate sends a reminder before a service is due, and again if the service is overdue.

## Choose a channel

Go to **Settings**, **Notifications**, enable one or more channels, and select **Send test**.

| Channel | Requirement |
|---|---|
| Inbox (bell icon) | None, always enabled |
| Email | Email settings on the server, see [Configuration](configuration#email) |
| Push notification | The app installed on your phone, see below |
| Home Assistant | A Home Assistant webhook, see [Integrations](integrations#home-assistant) |
| Webhook | A URL that accepts JSON |

## Choose the timing

The default reminders are sent 500 km or 14 days before a service is due, and on the day a service becomes overdue. A separate reminder is sent after 30 days without a new odometer reading.

Edit these values, or disable a reminder, under **Settings**, **Workflows**. No notifications are sent between 22:00 and 08:00.

## Install the app on your phone

The installed app opens in its own window and receives push notifications. Push notifications require HTTPS on the server.

- **Android:** open the account menu and select **Install app**.
- **iPhone and iPad:** open the app in Safari, select **Share**, then **Add to Home Screen**.
