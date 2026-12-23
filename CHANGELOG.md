# Changelog

## 0.9.1

- Security: Failed logins from one address no longer block other accounts, and successful logins no longer count towards the limit
- Security: Invalid sign-in link requests no longer block valid sign-in links
- Fix: An invalid language or currency setting no longer stops notifications and maintenance checks
- Chore: Updated dependencies

## 0.9.0

- Odometer reminders repeat with a doubling gap up to every 90 days until a new reading is entered
- Log services directly from the dashboard 'Log' button
- Attach files or link existing documents to service logs on the maintenance page
- Add search on the finance page
- Insights: average monthly distance, cost per km, spending by category, and previous-period totals
- Open vehicle Insights by clicking its odometer reading
- Download maintenance reports as CSV with selectable period, including from Insights
- Fix: Maintenance report options use switches instead of checkboxes
- Fix: Entry option buttons on the vehicle timeline no longer cover the add and filter menus (#132)
- Fix: Insights display every month in the selected period and distribute distance between readings across intervening months
- Fix: Multi-vehicle Insights convert miles to kilometres and exclude hour meters
- Fix: Clicking a notification or push message opens the matching tracker, document, or odometer form
- Fix: Repeated reminders for the same vehicle or document update the existing notification instead of creating new ones
- Fix: Clicking Log on vehicle overview pre-selects the tracker and fills its name as the note
- Fix: Dashboard attention items use simpler list rows showing task, vehicle, and status
- Fix: Clicking "Not set" for purchase price on the finance page focuses that field
- Fix: Finance filters open from a filter button
- Fix: Consistent chip styling for category, document type, archived, and planned labels
- Fix: Consistent height and corner radius for buttons and inputs
- Fix: Compact spacing on mobile views
- Fix: Translated link editor and document rename buttons
- Fix: Paperless sync skips documents already archived and retries documents that failed to upload
- Security: Stricter CSP allowing only approved page scripts and blocking unauthorized inline scripts
- Security: Updated dependencies

## 0.8.2

- Security: Notes hide links and images that use `//` to point to another site
- Fix: Downloaded files keep backslashes and quotes in their names

## 0.8.1

- Added: Appearance page in Settings with theme, dark mode, accent colour, text size, density and animation options
- Minor: Softer default dark mode, with a Black option
- Minor: Smaller headings and spacing on phones
- Minor: Notification count shows 99+ above 99
- Fix: Remove unused descriptions in Settings, Developer and on the finance page

## 0.8.0

- Added: MCP server for AI clients at `/api/mcp`, enabled per account in Settings, Developer (`MCP_ENABLED=false` disables it per instance)
- Added: MCP sign-in with the single sign-on provider (`MCP_OIDC=true`)
- Added: API v1 endpoints for service logs, odometer readings, expenses, notes and documents accept the `from`, `to` and `q` filters
- Added: due soon warning and session length preferences in Settings, Preferences (#12, #39)
- Added: insurance as a document type and spending category (#58)
- Added: swipe down to close sheets on phones (#97)
- Added: `motomate` command for account management from the server shell: list, create, reset password, change email and sign out sessions
- Minor: onboarding has two steps, a Skip for now option and an optional last oil change
- Minor: due and overdue tasks show a coloured label next to their name
- Minor: refreshed dark mode, tooltips, dropdowns, mobile tabs, login on phones and spending totals
- Minor: MCP access on new API keys and archiving maintenance reports in paperless use switches
- Minor: error messages close after 10 seconds
- Fix: prevent zoom on iOS devices when opening the document pin widget
- Fix: onboarding shows save errors and creates tasks with the displayed intervals
- Fix: note document links display correctly on tablets, and the log form scrolls into view on phones
- Fix: map tiles load without a referrer warning in Firefox
- Fix: the container exits on SIGTERM

## 0.7.1

- Fix: scale PDF attachments to A4 in maintenance reports (#126)
- Fix: show an error ID on the error page and log unexpected errors (#124)
- Fix: replace iOS-native emoji icons in notifications, including the iPhone install prompt
- Security: Bump various dependencies

## 0.7.0

- Added Progressive Web App (PWA) support for home screen/desktop installation without offline mode (#115)
- Added an Install app option to the account menu on Android, iPhone and iPad
- Added Home Screen instructions to push notification settings on iPhone and iPad
- Updated Node.js from v24 to v26.14.0 LTS
- Updated DiceBear from v10 to v11 (#117)
- Updated SvelteKit to v3.5 and Svelte to v5.60
- Fix: require re-entering the Paperless API token when changing the Paperless URL
- Fix: block webhooks, Home Assistant, Paperless, and S3 from reaching link-local and cloud metadata addresses
- Fix: escape HTML in GPX waypoint names and descriptions on the travel map
- Fix: escape HTML in vehicle, task, and document names in notification emails
- Fix: restrict push notifications to HTTPS browser push endpoints
- Fix: remove unsubscribed devices from push notification targets
- Fix: scope notification rules to evaluate only vehicles owned by the creator of that rule
- Fix: require email confirmation when setting a notification email that differs from the account email
- Fix: encrypt webhook authorization headers and hide them in notification settings
- Fix: require re-entering the webhook authorization header when changing the webhook URL
- Fix: evaluate calendar and expiry rules using the user's local timezone date
- Fix: resend expiry notifications when a document's expiry date is updated
- Fix: add missing German, Spanish, French, and Portuguese translations in notification settings
- Fix: display the next workflow rule run in the user's local timezone and align its cooldown with scheduled checks
- Fix: open the existing MotoMate window when tapping a notification
- Fix: load pages from the server and clear old service worker caches
- Fix: show a warning in notification settings when the browser does not support push
- Fix: show the correct empty garage text after onboarding
- Security: Bump various dependencies

## 0.6.5

- Fix: maintenance notifications are sent once per due or overdue crossing
- Fix: a service log during notification dispatch resets the next reminder
- Fix: setup creates one vehicle per account on repeat submits
- Fix: notification settings display an error if browser push registration fails
- Fix: restoring an API key enforces the key limit
- Fix: rotating an API key replaces it in one transaction
- Fix: identity confirmation applies to the confirming session
- Fix: sign-in links are single use

## 0.6.4

- Minor: choose a number format under Settings, Preferences, or keep Automatic to follow the browser region
- Minor: migrate to SvelteKit 3
- Minor: all vehicle tabs share one layout: header, add button, search and filter bar, view switch and row menu
- Minor: the Developer settings page shows when each API key expires, with key actions in a menu
- Minor: the favourite vehicle is listed first on the dashboard
- Minor: archiving a vehicle moved to the danger zone, and the unit of measurement to settings
- Minor: the travel map follows dark mode
- Minor: labels use normal capitalisation instead of all caps
- Minor: on phones, Maintenance search and sort sit behind a filter button
- Minor: leaving settings or the vehicle edit page with unsaved changes asks for confirmation
- Minor: every server log line starts with the date, time and source
- Fix: some keystrokes were blocked upon creating a new note
- Fix: numbers in the PDF report and notifications use the selected number format
- Fix: the app and `npm run db:migrate` create the database folder when it is missing
- Fix: remove extra scroll area in demo mode
- Fix: demo mode says a change is disabled instead of pretending it was saved
- Fix: more labels, tooltips and notification times are translated
- Fix: service costs and maintenance expenses show as one category in Spending
- Fix: dates from other years show the full year
- Fix: setup shows which required field is missing
- Fix: sort and filter dropdowns, the theme button and charts work better with screen readers and the keyboard
- Fix: grey and status text has enough contrast to read in both themes
- Fix: switches, back links and small toggles are easier to tap, and switches work with screen readers
- Fix: tapping a search or filter field no longer zooms in on iPhone
- Fix: new maintenance tasks no longer start out overdue
- Fix: opening Maintenance no longer lowers a vehicle's mileage
- Fix: deleting your account requires typing your email address, copy and paste are blocked
- Fix: dismissing an alert keeps the notification menu open
- Fix: failed webhook and Home Assistant tests show an error
- Fix: the webhook authorization header is masked
- Fix: the setup Continue button is no longer hidden on phones
- Fix: restoring an archived vehicle clears its sale price
- Security: update dependencies
- Security: changing or deleting a maintenance task checks that the vehicle is yours
- Security: documents, tasks and pinned documents only link to items in your own account

## 0.6.3

- Security: update markdown-it and various dependencies
- Security: rebuild on Node.js 24.22.1 (undici 7.30.1)
- Security: outbound connections no longer trust the eMudhra emSign root CA (CVE-2026-114406)

## 0.6.2

- Minor: the authentication pages have been redesigned
- Minor: generated profile avatars look different after the DiceBear 10 update
- Minor: hide vehicle tabs per vehicle
- Minor: the pinned document is redesigned and available on mobile
- Minor: empty states are redesigned with shorter text
- Minor: the document upload area is redesigned and it'll show a drop hint when you drag a file
- Fix: pinning a document or changing a vehicle avatar no longer resets the vehicle type and odometer unit
- Fix: scheduled reminders, such as a missing mileage update, now wait until morning in your timezone instead of arriving at night (override with `NOTIFY_QUIET_HOURS` with a range `22-8` or  `off` to disable)
- Fix: form fields and primary buttons have higher contrast, and the authentication pages have better keyboard and screen reader support (WCAG 2.2 AA)
- Security: various api actions actions now require a vehicle parameter
- Security: vehicle edit form no longer accepts a cover image key from the request
- Security: push subscription endpoint registered by another account is rejected
- Security: the login locale ignores prototype keys
- Security: local storage rejects file keys that resolve outside the upload folder
- Security: hardened sign-in and account settings
- Security: update various dependencies

## 0.6.1

- Minor: auto-configure vapid keys on launch, enabling browser push notifications if preferred
- Fix: insights mileage chart could overcount distance past the actual odometer
- Fix: added a missing documents API endpoint to list a vehicle's documents
- Fix: the OpenAPI specification now shares enums and thresholds with server-side code
- Fix: insights mileage calculation ignored odometer readings from service entries
- Fix: bottom navigation had empty space above it, and the add button could clip off-screen on some mobile devices
- Fix: mobile text scaled down globally on top of tuned component sizes
- Fix: garage icon in bottom navigation appeared smaller than other icons
- Fix: maintenance view toggle and vehicles page action buttons could overflow screen in some languages
- Fix: search and filter bars on documents, notes, travels, and maintenance pages now scale consistently on mobile
- Fix: fixed sub-44px touch targets and non-full-width fields on the add-vehicle form
- Fix: dashboard odometer and cost figures no longer render in a mismatched monospace font
- Fix: removed duplicate GitHub link in settings menu
- Fix: keep theme preference after setting cookie
- Fix: remove unnecessary items in the mobile menu for an improved visual experience on mobile
- Fix: remove unreleased version information in /changelog page
- Fix: insights vehicle filter pills had unreadable hover text and overflowed the page with many vehicles
- Fix: vehicle avatars on insights didn't show images, and "other" type vehicles defaulted to the wrong emoji
- Fix: resolve subdependency conflict after pinning @tiptap/starter-kit
- Security: reject invalid `limit` and `offset` values on the API
- Security: the notifications endpoint now rejects invalid `limit` values, matching the rest of the API
- Security: download link verification now uses a constant-time comparison
- Security: an unconfigured deployment no longer allows credentialed cross-origin requests from any origin
- Security: added rate limiting to data export, download links, push subscriptions, and test notifications
- Security: update various dependencies

## 0.6.0

**Breaking change**: The application will refuse to start on a default `AUTH_SECRET`. A secret under 32 bytes will prevent a fresh install from starting, though existing installs will only show a warning you should take seriously. Generate a new key with: `openssl rand -hex 32`, beware that this will invalidate your stored S3 and paperless credentials!

- You can now use your favorite OIDC provider (e.g. Authelia, Authentik, Pocket ID). See examples [here](https://github.com/hawkinslabdev/motomate/blob/main/docker-compose.yml) (#99)
- Your OIDC provider can now create accounts by itself with `OIDC_ALLOW_SIGNUP`, so single sign-on works while public registration stays closed (#101)
- Added a search box to the login screen for easier language selection
- Renaming a document will push that new document name to Paperless-ngx for consistency
- Photos and PDFs now open in a preview tab instead of downloading first, while formats no browser can render, like Office-documents, still download as before
- Fix: amount fields no longer round costs off (e.g. showed 500,0 instead of 500,00)
- Fix: a magic link now lets you set a new password without entering the old one to allow password recovery
- Fix: an account created through OIDC can now set a password from a magic link, as a way back in when the provider is unavailable
- Fix: opening a magic link without a token returned a server error instead of the invalid link page
- Fix: with no SMTP configured, magic links are written to the server log instead of attempting to mail it
- Fix: when using the magic link feature, the message will now clearly show when registration is either enabled or disabled
- Fix: when clicking a linked document, the scroll should now work
- Fix: editing, backdating, or deleting a past service entry no longer resets tracker progress to that entry date
- Fix: translate notification messages to Italian (contribution by @albanobattistella) #100
- Fix: the notification channel settings were still shown in English in German, Spanish, French and Portuguese
- Fix: restore the umlauts in German and the accents in Portuguese, which were written as plain ASCII in the integrations and notification text
- Fix: add the missing magic link page title to five languages, and drop a stray Italian key
- Fix: document `ADDRESS_HEADER` and `XFF_DEPTH` in the docker compose config and `.env.example`, so rate limits bucket per client instead of per proxy behind a reverse proxy
- Fix: `PUBLIC_APP_URL` was read from the wrong place and always ignored, so magic link emails pointed at localhost, the OIDC redirect fell back to the request host, and the API answered any origin on installs that set it without `PUBLIC_APP_ORIGINS`
- Security: uploaded files are now served only to a logged-in owner, instead of allowing anyone access the (though secure and signed) url
- Security: refuse to start on a default `AUTH_SECRET` even when users already exist
- Security: require a verified email from your OIDC provider, and match accounts on the provider's user id instead of the email address (can be disabled with `OIDC_TRUST_UNVERIFIED_EMAIL`)
- Security: changing your password now logs out your other sessions
- Security: strip raw HTML and `javascript:` links when rendering notes
- Security: add rate limiting to the magic link and OIDC routes
- Security: remove an expensive hash from the magic link page that could be triggered without logging in
- Security: prevent SVG injection via the unescaped rotate option in DiceBear avatars
- Security: the magic link form no longer reveals whether an email address has an account
- Security: the API keys now authenticate the REST API only, so a key can no longer drive a page route or a form action
- Security: a read-only API key is refused on every write generally, instead of checking this on each endpoint

## 0.5.5

- Fix: tracker edit now re-use sheet for consistent UI-experience (#94)
- Fix: add missing i18n keys to frontend
- Security: bump various dependencies

## 0.5.4

- Fix: some containers refused to start due to missing dependency (warning).

## 0.5.3

- This release is a performance-focused maintenance release that updates the Docker base image from `node:20-slim` to `node:24-alpine`.

## 0.5.2

- Fix: purchase/sold price ignores its recorded currency, causing a mismatch with expenses (reported by @NJBodey) #90
- Fix: OSM-markers (e.g. Pin for start-location) can now be loaded again
- Fix: demo instance couldn't load assets since these were not copied in Dockerbuild (#89)

## 0.5.1

- Fix: downloading GPX travel files could fail with an error
- Fix: map tiles failing to load no longer show a confusing error
- Fix: Paperless-ngx and S3 sync no longer creates duplicate documents on filename changes

## 0.5.0

- Add your own document storage destinations from your profile page! Save a copy of your documents on a S3-compatible server or in Paperless-ngx
- You can now convert an existing vehicle between kilometers and miles (not compatible with hours, ofcourse)
- Your account currency and distance preferences are now applied consistently across, while each entry keeps the currency it was originally recorded in
- Spending totals now group by currency when a vehicle has entries in more than one currency, instead of adding different currencies into a single incorrect total
- Your notifications in the notification-tray now have a click-action, a new 'Clear all' button and show 5 items (instead of 3)
- OpenAPI specification has been upgraded from 3.1 to 3.2.0 with webhooks support
- Fix: resolve origin trust failures for plain form submissions behind reverse proxy (#85 by @NJBodey)
- Fix: new vehicles now default to your account distance unit
- Fix: the theme selector no longer resets to 'system' after saving your profile
- Fix: the measurement unit toggle in profile settings now switches on click and saves correctly
- Fix: the maintenance page heading now matches the size used on the other vehicle pages
- Fix: show last fired time for workflow rules (instead of returning an invalid date/object map)
- Fix: show finance tally on the dashboard for all financial entries (instead of only finance entries made from finance-tab)
- Fix: reuse drawer on various pages
- Fix: reuse document reads during sync instead of reading off the disk twice
- Fix: remove the `BODY_SIZE_LIMIT` variable in the default docker compose config, it now defaults to 20 MB
- Fix: bundle the map stylesheet instead of loading it from a CDN, so travel maps render without internet access
- Fix: replacing a vehicle photo or profile avatar now shows the new image right away, instead of the old one sticking around for up to an hour
- Fix: vehicle photos and documents are no longer re-downloaded on every visit, so pages open quicker and use less data on mobile
- Security: Verify ownership before deleting an object/file
- Security: Close registration by default (except during onboarding)
- Security: Add SSRF protection to fetch calls via shared URL validation
- Security: Add rate limiting keyed on the account
- Security: Add a Content Security Policy (CSP)
- Security: Refuse to start on a default or too short `AUTH_SECRET`, existing installs log a warning instead so an upgrade never fails to boot
- Security: Reject changes coming from an untrusted/missing origin, rather than allowing them when `PUBLIC_APP_ORIGINS` is unset
- Security: Scope push notification unsubscribes to the account that owns them

## 0.4.0

- Added an 'Insights' view showing how far you've ridden and what you've spent. You can filter by vehicle and time range, toggle between monthly and cumulative costs, and see service events directly on your mileage chart
- Added a 'Notes' page for your vehicles, allowing you to add custom notes in Markdown (and reference uploaded documents)
- Added server-side drafts for unfinished entries for specific vehicles, so you never lose your progress
- Updated the new entry workflow to open a sidebar instead of a modal
- Updated the 'Finance' feature, renaming it to 'Spending' across all supported languages (though the API remains unaffected)
- Updated the dashboard's recent activity feed to display your most recent entry for each vehicle
- Updated the vehicle settings page by moving the measurement unit section to the odometer section
- Updated the mobile top menu by moving the settings page under the profile icon
- Fix: the backdrop no longer scrolls when using the mobile quick add menu
- Fix: the current vehicle is now correctly pre-selected in the mobile menu when logging a new odometer or maintenance entry
- Security: updated dependencies to address vulnerabilities related to cookie handling and the dev server

## 0.3.3

- Fix: new locales are now properly recognized in the frontend

## 0.3.2

- Romanian (ro) locale is now available, contributed by @gg64nou (#46)
- Fix: theme selector in profile settings is now in the main section instead of a separate tab
- Fix: toast notifications no longer overflow or stack incorrectly when multiple fire in quick succession (#47)

## 0.3.1

- New mobile navigation bar at the bottom of the screen with tabs for dashboard and garage, and a floating + button to quickly log entries
- Notification panel in the top bar now shows your three most recent notifications, with dismiss and swipe-to-dismiss support
- Light, dark, and system theme can now be selected from Settings > Profile
- Fix: toast notifications no longer repeat for the same event

## 0.3.0

- Added 'Developer' tab in the profile page, allowing you to setup access keys for the REST API
- Added 'Finance' data to the pdf export functionality, meaning you can export financial data in the printable maintenance report
- You can now set your name in your profile, which should make the experience a tad more personal
- You can now pin a document for quick-reference per vehicle, e.g. allowing you to pin your vehicles manual
- Fix: odometer reminder workflow no longer fires daily once stale, cooldown now matches the configured interval
- Fix: odometer staleness now checks the last logged odometer entry, not the last time the vehicle record was edited
- Fix: workflow rules with multiple vehicles now notify each vehicle independently instead of blocking after the first
- Fix: when multiple documents are expiring, you now get a notification for each one instead of only the first
- Fix: normalized errors on the login/register forms, these are now translated (#40)
- Fix: dashboard now shows which vehicle has overdue/upcoming maintenance when more than three items are waiting and forwards on click to right vehicle
- Fix: due and overdue maintenance cards now stack correctly on small screens, keeping the action button reachable
- Fix: activity details on the dashboard no longer clip on narrow screens
- Fix: workflow last-run dates can now be tapped to expand on small screens
- Fix: vehicle cover images are now only accessible to the vehicle's owner
- Fix: the server now requires AUTH_SECRET to be set at startup and warns if open registration is left enabled on an active instance
- Fix: the pdf export for vehicles now has less dependencies, uses proper (number) formatting and consistent styling
- Security: `AUTH_SECRET` is now required as environment variable and thus no longer optional

## 0.2.5

- The registration pages are now secured with [Altcha](https://altcha.org/) (a privacy-first, local reCAPTCHA-alternative)
- Fix: the tab-menu for the vehicles became unresponsive in specific scenario's
- Fix: during onboarding the shown tab name was incomplete
- Fix: add safeguard for magic link when smtp is not configured
- Fix: improve handling of stored theme settings

## 0.2.4

- You can now disable public sign-up by setting `AUTH_ALLOW_REGISTRATION=false`
- The changelog is now accessible from your profile settings
- Fix: Magic link sign-in no longer creates new accounts when registration is disabled

## 0.2.3

- Maintenance trackers can now be set to reminder-only. You can get notified when service is due without polluting your timeline
- Fix: reminder entries are now correctly saved alongside your service logs
- Fix: filters on the maintenance view no longer reset when you navigate away from the page
- Fix: reminders are now properly scheduled with cron (#33)
- Fix: alerts like odometer reminders no longer repeat every day once they have already been sent (#35)
