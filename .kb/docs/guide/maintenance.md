---
title: Maintenance
description: "Set service intervals and log services"
---

# Maintenance

A maintenance task has a name and an interval, such as "oil and filter every 6,000 km or 12 months". Each logged service resets the interval of that task.

## Add a task

Open the vehicle, go to **Maintenance** and select **Add task**. Set the interval as a distance, a number of months, or both. With both set, the task is due at whichever limit is reached first.

> [!TIP]
> The manual specifies an oil change every 6,000 km or 12 months. At 2,000 km per year, the task is due after 12 months.

## Log a service

Select **Log service** on the task. The date defaults to today and the reading defaults to the latest odometer reading. The cost is optional and is added to **Spending**.

To log several tasks from one workshop visit, such as oil and the air filter, select the other tasks in the same form.

## Due and overdue

| Label | Meaning |
|---|---|
| *(no label)* | Not due |
| <Badge type="warning">due</Badge> | Within the warning window |
| <Badge type="danger">overdue</Badge> | Past the interval |

Due and overdue tasks are also displayed on the dashboard.

The warning window is set under **Settings**, **Preferences**, **Due soon warning**:

| Setting | Warning starts at |
|---|---|
| Close to the due point | 10% of the interval left, at most 250 km or 7 days |
| Balanced | 20% left, at most 500 km or 14 days |
| Well in advance | 30% left, at most 1,000 km or 30 days |

## Forecast and history

**Forecast** estimates the due date of each task from your recent riding. **History** contains every logged service in a table.

## Service report

The vehicle **Settings** contain a PDF download with the complete service history, for example for the buyer of the vehicle.
