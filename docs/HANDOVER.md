# StaySutra — handover

Architecture, deployment, restore, secrets and who to call for what.

This document is written to be enough on its own. Any competent Next.js
developer should be able to take the repository and this file and run the site
without speaking to anyone.

For the people who use the dashboard day to day there is a separate, shorter
guide: `docs/DASHBOARD-GUIDE.md`.

---

## 1. What you own

| Thing | Where | On whose account |
|---|---|---|
| Domain | Registrar | **Client** |
| Server | Hostinger KVM 2, Ubuntu 24.04, Mumbai | **Client** |
| Source code | GitHub — `kedar2812/StaySutra` | Transferred to the client at close |
| Database | Postgres 16, in a container on that server | **Client** |
| Uploaded media | `/var/staysutra/uploads` on that server | **Client** |
| Analytics | Google Analytics 4 | **Client's Google account** |
| Search Console | Google Search Console | **Client's Google account** |

It is standard Next.js and PostgreSQL. There is no proprietary framework and no
licence tied to the developer. Kedar's collaborator access to GitHub, Analytics
and Search Console can be removed at any time without anything breaking.

---

## 2. Architecture

```
                    ┌──────────────────────────────────┐
   Internet ──443──▶│  caddy      automatic TLS,       │
                    │             security headers,    │
                    │             www → apex redirect  │
                    └───────────────┬──────────────────┘
                                    │ :3000
                    ┌───────────────▼──────────────────┐
                    │  app        Next.js 15 standalone│
                    │             React 19, TypeScript │
                    └───────────────┬──────────────────┘
                                    │ :5432
                    ┌───────────────▼──────────────────┐
                    │  db         Postgres 16          │
                    └──────────────────────────────────┘

   /var/staysutra/uploads   bind mount, originals, outside the web root
   /var/staysutra/backups   nightly pg_dump + uploads tarball
```

Three containers on one box. No separate database bill, no object storage bill,
no vendor lock-in. 8 GB RAM handles 50+ properties and this traffic profile
comfortably.

### Stack

| Layer | Choice |
|---|---|
| Framework | Next.js 15, App Router, React 19, TypeScript strict |
| Styling | Tailwind CSS v4 + CSS custom properties for the design tokens |
| Animation | Motion (`motion/react`) for springs, Lenis for smooth scroll |
| Database | PostgreSQL 16 |
| ORM | Prisma 6 — migrations committed, `prisma migrate deploy` in the deploy step |
| Validation | Zod on every route handler, `react-hook-form` on the client |
| Fonts | Self-hosted with `next/font/local`. **No Google Fonts CDN request** |
| Hosting | Hostinger KVM 2, Ubuntu 24.04 LTS |
| Process | Docker Compose: `app` + `db` + `caddy` |

### Repository layout

```
staysutra/
├─ app/
│  ├─ (site)/            Public site — every page in DPR §7
│  ├─ dashboard/         The dashboard, one folder per screen
│  ├─ login/             Sign in, set a password
│  ├─ api/               enquiry, owner-submission, review, health, admin/*
│  ├─ fonts/             Self-hosted woff2
│  ├─ globals.css        The website's styles. Tokens in base.css
│  ├─ admin.css          The dashboard's design tokens
│  ├─ layout.tsx  sitemap.ts  robots.ts  not-found.tsx  error.tsx
├─ components/
│  ├─ primitives/        Button, Chip, Field, Frame, Icon, Plate, Rule, Sheet, Skeleton
│  ├─ site/              Public composites (Header, Footer, cards, forms, gallery)
│  │  └─ home/           The homepage sections, one file each
│  ├─ admin/             Everything the dashboard's screens share
│  └─ motion/            Reveal, Parallax, MaskLines, SmoothScroll
├─ lib/                  content, prose, pricing, phone, seo, site, validation
│  └─ server/            Database, sign-in, email, uploads, backups, videos
├─ content/              What a new database is filled with — JSON + stories
├─ prisma/               schema.prisma, migrations/, seed.ts
├─ docs/                 This file, CONTENT-GAPS.md, KEYWORD-MAP.md, the DPR
└─ docker-compose.yml  Caddyfile  Dockerfile  .env.example
```

### Where content comes from

Postgres. The dashboard writes to it and the website reads it through
`lib/content.ts`, which caches the result until the next save. Without
`DATABASE_URL` (a fresh checkout, or the Vercel demo) the same file falls back to
`/content/*.json`. `prisma/seed.ts` loads that JSON into a new database once.

---

## 3. Local development

```bash
git clone https://github.com/kedar2812/StaySutra.git
cd StaySutra
npm install
cp .env.example .env          # every value can stay empty for the public site
npm run dev                   # http://localhost:3000
```

The public site runs with no database and no environment variables at all. For
the dashboard, `npm run db:dev` starts a Postgres of its own; put its address and
`DASHBOARD_ENABLED=true` in `.env.local`, then `npm run db:deploy` and
`npm run user:create`.

```bash
npm run typecheck   # tsc --noEmit, zero errors expected
npm run lint        # eslint, clean expected
npm run build       # production build
npm test            # unit tests
```

---

## 4. Environment variables

Every value is handed over in the separate credentials document. Nothing is
hardcoded; nothing is committed. `.env.example` in the repo carries the shape
with empty values.

| Variable | What it is | Needed for |
|---|---|---|
| `DATABASE_URL` | Postgres connection string | Everything |
| `CRON_SECRET` | Random bytes, `openssl rand -base64 32` | The manual calendar-sync address |
| `UPLOAD_DIR` | `/var/staysutra/uploads` | Media, submissions |
| `NEXT_PUBLIC_SITE_URL` | Canonical origin, **no trailing slash** | Canonicals, sitemap, OG. **Also gates robots.txt — see §8** |
| `NEXT_PUBLIC_WHATSAPP_NUMBER` | Country code, no `+` or spaces: `917715073653` | Every WhatsApp deep link |
| `RESEND_API_KEY` | Resend API key | Notification email |
| `ENQUIRY_NOTIFY_EMAIL` | Where enquiries land. Empty = the email address in Dashboard → Settings | Notification email |
| `ENQUIRY_FROM_EMAIL` | Sender. Empty = Resend's test sender, which only delivers to the address that owns the Resend account | Notification email, once staysutra.in is verified at Resend |
| `NEXT_PUBLIC_GA4_ID` | Leave empty. The Analytics ID is set in Dashboard → Settings → Business details, and takes effect without a rebuild | Google Analytics |

Compose additionally needs `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`,
`DOMAIN`, `ADMIN_DOMAIN`, `STAGING_DOMAIN`, `ACME_EMAIL`, `STAGING_USER`,
`STAGING_PASSWORD_HASH`.

### Rotating a secret

1. Change it in `/opt/staysutra/.env` on the server
2. `docker compose up -d --force-recreate app`
3. Update the credentials document

Dashboard sessions live in the database, so no secret signs them. To put someone
out at once, open Team in the dashboard, choose them and press Sign out
everywhere, or switch their account off.

---

## 5. Server setup (one time)

```bash
# As root, immediately after provisioning
adduser --disabled-password --gecos "" deploy
rsync --archive --chown=deploy:deploy ~/.ssh /home/deploy

# SSH by key only, for root too. 00- so it wins over the cloud-init drop-in.
printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\n' \
  > /etc/ssh/sshd_config.d/00-staysutra.conf
sshd -t && systemctl reload ssh

ufw default deny incoming && ufw default allow outgoing
ufw allow 22/tcp && ufw allow 80/tcp && ufw allow 443 && ufw enable

apt update && apt install -y fail2ban unattended-upgrades
dpkg-reconfigure --priority=low unattended-upgrades

curl -fsSL https://get.docker.com | sh
usermod -aG docker deploy

install -d -o deploy -g deploy /opt/staysutra /var/staysutra /var/staysutra/backups
# The app container writes uploads as uid 1001 (nextjs in the Dockerfile)
install -d -o 1001 -g 1001 /var/staysutra/uploads
install -m 644 -o deploy -g deploy /dev/null /var/log/staysutra-backup.log
```

Then, as `deploy`:

```bash
git clone https://github.com/kedar2812/StaySutra.git /opt/staysutra
cd /opt/staysutra
cp .env.example .env && nano .env          # fill in every value
docker compose run --rm caddy caddy hash-password   # for STAGING_PASSWORD_HASH
docker compose up -d --build
docker compose run --rm seed     # migrations + content + first owner (SEED_OWNER_* in .env)
```

Then turn on automatic deploys and the nightly backup (as root):

```bash
cp /opt/staysutra/scripts/systemd/staysutra-autodeploy.* /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now staysutra-autodeploy.timer
echo '0 3 * * * /opt/staysutra/scripts/backup.sh >> /var/log/staysutra-backup.log 2>&1' | crontab -u deploy -
```

Then, as root, `/opt/staysutra/scripts/security/harden.sh`. Sign in at `https://admin.<domain>`, open **Calendar** and connect
Airbnb (docs/CALENDAR-SYNC.md). Invite the rest of the team from **Team**.

---

## 6. Deploying a change

**Push to `main`. That is the whole deploy.** A systemd timer on the server
(`staysutra-autodeploy.timer`, every two minutes) runs `scripts/autodeploy.sh`,
which does nothing unless `origin/main` has moved, and otherwise runs
`deploy.sh`. Follow it with `journalctl -u staysutra-autodeploy -f`.

To deploy by hand instead, over SSH (key only; the server is `191.215.58.46`,
user `deploy`, or `root` for system changes):

```bash
ssh deploy@191.215.58.46
cd /opt/staysutra && ./deploy.sh
```

There is no FTP. Copy files with `scp` or `rsync` over the same SSH key. Never
edit tracked files on the server: `deploy.sh` refuses to run on a dirty tree.

`deploy.sh` pulls, builds, runs `prisma migrate deploy`, restarts, waits for
`/api/health`, and **rolls back to the previous image if the health check
fails**. Read it before you run it — it is thirty lines and it is the whole
deployment story.

Manual equivalent:

```bash
git pull
docker compose build app seed
docker compose run --rm seed npx prisma migrate deploy
docker compose up -d app
curl -f https://<domain>/api/health
```

### Checking a change

`npm test` runs the unit tests. `npm run test:e2e` walks the five journeys that
matter in a real Chrome: a guest enquires, a guest filters the stays, an owner
sends a property, a wrong password is refused, and the owner approves, finishes
and publishes. They write test data, so they refuse to run against anything but
localhost. Start a local copy first, then:

```bash
E2E_URL=http://localhost:3000 E2E_EMAIL=... E2E_PASSWORD=... npm run test:e2e
```

### Adding a migration

```bash
# Locally, against a local Postgres
npx prisma migrate dev --name what_changed
git add prisma/migrations && git commit && git push
# Then deploy — deploy.sh runs `migrate deploy` for you
```

**Never** run `prisma migrate dev` or `prisma db push` against production.
`migrate dev` can drop data. `deploy.sh` uses `migrate deploy`, which only
applies committed migrations and never resets.

**Rule (DPR §0.3):** migrations must be additive. No migration
may drop or rename a Phase 1 column.

---

## 6a. Security

**The dashboard lives at `https://admin.staysutra.in`** and nowhere else. On the
public site `/dashboard` and `/login` answer 404. Both `Caddyfile` and
`middleware.ts` enforce this (`ADMIN_DOMAIN` in `.env`), so the session cookie
is never sent to the public website.

| Layer | What it does | Where |
|---|---|---|
| Edge | Refuses scanners, attack tools, scripted clients and scrapers; caps request sizes; drops slow connections | `Caddyfile` |
| Bans | Blocks an address at the firewall for probing, password guessing, hammering forms or flooding. Repeat offenders get longer bans, up to four weeks | `scripts/security/harden.sh` |
| Sign-in | Argon2id, 12-character minimum, guessable passwords refused, limits per address and per account, sessions end after 7 idle days or 30 in total | `lib/server/auth.ts`, `lib/password.ts` |
| Containers | Read-only disk, no privileges, memory and process limits. The database has no route to the internet | `docker-compose.yml` |
| Server | SSH by key only, firewall, automatic security patches with a restart at 04:30 if one needs it | `scripts/security/harden.sh` |

Search engines, WhatsApp and Instagram previews, and AI assistants are allowed
on the public site on purpose. Without them nobody would find it.

```bash
fail2ban-client status staysutra-scan     # who is banned (also -login, -abuse, -flood)
fail2ban-client unban 1.2.3.4             # let someone back in
/opt/staysutra/scripts/security/harden.sh # re-apply after editing it (as root)
```

Run `npm audit --omit=dev` monthly and update Next.js promptly when it appears
there. Anyone who can push to `main`, or sign in to Hostinger, controls the
site: both accounts need a strong password and two-step verification.

---

## 6b. Property videos

Properties → a stay → Photos & video. MP4, MOV or WebM, up to 1 GB, 10 minutes
and 8 per stay. The app converts each one with ffmpeg (in the Docker image) to a
1080p MP4 with a cover picture, strips its location, and deletes the original.
One at a time, at low priority; a deploy halfway only restarts that one. The
code is `lib/server/video.ts`; files are in `uploads/media/videos`.

### Setting a dashboard password from the server

`ssh -t staysutra /opt/staysutra/scripts/set-password.sh` asks for a new
password for the owner account, or for the email given after it.

## 7. Backups, and restoring one

A nightly cron writes a `pg_dump` and an uploads tarball to
`/var/staysutra/backups`, keeps 14 days on disk, and copies weekly to the
client's Google Drive.

```cron
0 3 * * * /opt/staysutra/scripts/backup.sh >> /var/log/staysutra-backup.log 2>&1
```

### From the dashboard

Settings → Backups (owners only, password asked each time) exports one zip with
every record and photo, and imports one back. An import never deletes: it adds
what is missing and asks what to do with anything that is already here but
different. It saves a safety copy of the records first. Accounts and passwords
are never in the zip. The last three exports and five safety copies stay in
`/var/staysutra/uploads/private/backups`, which the nightly backup leaves out.

A new database table must be added to `lib/server/backup/tables.ts`; a test
fails until it is.

Videos are in the zip too, except one still being converted.

### Restoring the whole server

```bash
cd /opt/staysutra
docker compose stop app                       # stop writes first

gunzip -c /var/staysutra/backups/db-2026-09-03.sql.gz \
  | docker compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"

tar -xzf /var/staysutra/backups/uploads-2026-09-03.tar.gz -C /

docker compose start app
curl -f https://<domain>/api/health
```

**An untested backup is not a backup.** A restore is performed and verified once
before handover, and the result is in the handover pack. Repeat it once a quarter.

---

## 8. Staging vs production

Staging sits at `staging.<domain>` behind HTTP basic auth and sends
`X-Robots-Tag: noindex, nofollow` on every response. Both guards are in the
`Caddyfile` and both are non-negotiable — an indexed staging copy is a
duplicate-content problem that takes weeks to unwind.

There is a **third** guard in code. `app/robots.ts` returns `Disallow: /` unless
`NEXT_PUBLIC_SITE_URL` is set and contains neither `staging.` nor `localhost`.
Consequence worth knowing: **if you forget `NEXT_PUBLIC_SITE_URL` in production,
the whole site is disallowed from crawling.** That failure is deliberate — it is
the safe direction to fail in. Check `https://<domain>/robots.txt` after any
deploy that touched environment variables.

---

## 9. Common tasks

### Forms, and what happens when something is down

Two emails can be switched on or off in Dashboard → Settings → Business details:
one for each new message, and a summary once a day after nine in the morning.

An enquiry is saved to the database under a reference such as `SS-1226-0143`. If
that number is taken another is drawn (`lib/server/ref.ts`). If the database
cannot be reached, the form is written to `ENQUIRY_LOG_PATH` and saved the next
time the app starts (`lib/server/intake.ts`). Emails are tried three times; if
they still fail, the dashboard says so on its overview. No email problem ever
costs an enquiry.

Owner requests work the same way. Their files sit in
`UPLOAD_DIR/submissions/<reference>` and are only served by
`/api/admin/submissions/<id>` to signed-in owners and managers.

### Addresses that change

Renaming the web address of a live stay, destination or story leaves a permanent
redirect (`SlugRedirect`, `lib/server/redirects.ts`).

### Ratings

They come only from published reviews. Never put one in by hand: an invented
rating risks a penalty from Google, and the proposal rules it out.

### The map on a stay's page

Google Maps, pinned to the latitude and longitude in the property's Location
tab, or the village when they are empty. It works without a key. To use the
official Maps Embed API, put a key restricted to `staysutra.in` in
`NEXT_PUBLIC_GOOGLE_MAPS_KEY` and redeploy.

### Change the WhatsApp number

Dashboard → Settings → Business details. It takes effect everywhere on save.

### Change a colour, a font size, or the spacing rhythm

`app/globals.css`. Every token is defined there once and nowhere else. **No
component uses a raw hex value** — keep it that way, or the design system stops
being a system.

### Turn the announcement bar on

Dashboard → Settings → Business details. It is off by default.

### Check what content is still a placeholder

`docs/CONTENT-GAPS.md`. Every developer-drafted record is listed with what is
needed to close it.

### The dashboard's look, light and dark

The dashboard has its own design language, separate from the website's. Every
colour is a token in `app/admin.css` (imported by `globals.css`), with a light
block and two identical dark blocks — one for "Dark", one for "Auto" while the
device is dark. Change a colour in all three. The appearance each person picks
lives in the `ss_theme` cookie, so the server renders the right one first and
nothing flashes. Components use only the semantic utilities (`bg-panel`,
`text-fg-2`, `ring-line` …), never a raw colour.

Named type sizes (`text-callout`, `text-subhead` …) are registered with
tailwind-merge in `lib/utils.ts`. Add any new one there too, or `cn()` will
silently drop the text colour sitting next to it.

### Studio (Dashboard → Studio, page /studio)

The owner's photography as a portfolio. Photographs uploaded from Dashboard →
Studio are kept at up to 4096px, quality 90 (site photos stop at 2400px), so
the full-screen viewer on `/studio` can zoom. The grid loads compressed AVIF or
WebP renditions; opening a photograph loads the original. Right-click, drag
and long-press save are switched off on the page — nothing on the web can stop
a screenshot. Until the first photograph is added, the page shows a placeholder
set (`content/studio.json`).

### Reviews (Dashboard → Reviews)

A confirmed enquiry gets an "Ask for a review" button: it makes a private,
single-use link (60 days) and a WhatsApp message with it. The guest's review
lands under "To read" and goes on the stay's page only when someone publishes
it. Reviews left on Airbnb, Google and elsewhere can be added by hand, with
their source shown. Publishing updates the stay's rating (card stars, the stay
page, structured data). Featured reviews form the homepage band "From our
guests", which hides itself until there is at least one.

### Contact details

The official number is +91 77150 73653 (calls and WhatsApp), the email
staysutrain@gmail.com, the location Mumbai, India. They live in Dashboard →
Settings → Business details; every page reads them from there.
`NEXT_PUBLIC_WHATSAPP_NUMBER` in the server's `.env` is only a fallback — set
it to `917715073653` too.

### Analytics (Dashboard → Analytics)

First-party and cookieless: the website sends a small beacon per page view to
`/api/collect` (`components/site/SiteAnalytics.tsx`), and WhatsApp taps and
enquiries are recorded on the server. Rows live in the `SiteHit` table
(migration `site_analytics`, applied by `deploy.sh` like any other). No IP is
stored — a visitor is a daily-rotating hash — so no consent banner is needed.
Bots, the dashboard itself and signed-in team members are not counted. Rows
older than about 25 months are pruned automatically.

Counting starts on the day this ships; there is no history before it. Owners
and managers see the page; editors do not (`analytics.view`).

---

## 10. Design and motion rules that are load-bearing

Read `docs/StaySutra_DPR.md` §4 before changing anything visual. In particular:

- **Gold appears on at most three elements per viewport.** Primary CTA, one
  active state, one data highlight. A fourth means one of the three is wrong.
- **Never stack glass on glass.** A glass modal over the glass header means one
  of them becomes solid.
- **Feedback on pointer-down, not on release.** Every button and card carries
  the `.press` class for this reason.
- **Two pinned scroll moments on the whole site** — the homepage "Made for the
  Road" pillars and the property gallery. More reads as a scroll-jacking demo.
- **Reveals are applied at section and group level, never per element.** Ten
  staggered reveals per screen is the single most common way a site announces it
  was generated rather than designed.
- **`prefers-reduced-motion`, `prefers-reduced-transparency` and
  `prefers-contrast` are all honoured** and are tested as part of QA. Reduced
  motion is not "no feedback" — it is a gentler, non-vestibular equivalent.
- **No emoji as icons, ever.** One SVG set, `components/primitives/Icon.tsx`,
  24px grid, 1.5px stroke.

If an animation costs a performance budget, **the budget wins**.

### Where the build deliberately departs from the DPR

A design audit in October 2026 (every page at 375×667, 390, 768, 1024, 1440
and 1920 on a production build) changed these on purpose. They supersede the
DPR on these points only — do not "restore" them from the document.

- **Uppercase is for display XL only** — the hero, page openers set at `lg`,
  the final call. Section and card headings are sentence case. With every
  heading in 800-weight capitals the page had no hierarchy left.
- **The homepage is eight sections, stays first:** hero + search, featured
  stays, Made for the Road, destinations, stories, more for riders, owners,
  final call. Categories, the five-column "Why book" strip and the separate
  Rider Passport section were cut — the same four promises were being made
  three times, and the page ran nineteen phone screens.
- **Primary nav:** Stays, Destinations, Rider-friendly, Stories, About,
  Contact. Rider Passport and For riders live in the footer and the homepage.
  The owner CTA is an outline button at desktop and sits in the drawer on a
  phone. Desktop nav starts at 1024px.
- **Pinning only where it fits.** The `pin` variant in `globals.css` is a
  ≥1024px-wide, ≥720px-tall, motion-allowed window. Anywhere else the same
  markup stacks.
- **Overlay scroll lock goes through `lib/scroll-lock.ts`.** `overflow:
  hidden` alone does not stop Lenis. Scrollable regions inside an overlay need
  `data-lenis-prevent`.
- **Floating WhatsApp** hides over the first screen, while you scroll down,
  near anything marked `data-wa-hide`, and under any open overlay. On property
  pages the docked price bar carries WhatsApp below desktop width instead.
- **Demo galleries show only a property's own photo.** No borrowing from
  other listings to fill frames.
- **Date fields use `components/primitives/DateInput.tsx`** — the native
  control underneath, our type on top.

The dashboard differs from the document in these ways:

- **Only drafts save themselves.** On a live page, saving every 20 seconds would
  put half-written sentences in front of guests, so a live page waits for Save.
- **Stories are written in plain text with a small toolbar**, not Tiptap. The
  preview is drawn by the same component as the website, and nothing pasted from
  Word can break the page.
- **Property descriptions** use the same small toolbar as stories.
- **Lists are reordered with arrows**, which also work on a phone and a keyboard.
- **Reviews, videos, the Studio, calendar sync and visitor analytics** are extra
  to the proposal.
- **No two-step sign-in**, at the client's request.

---

## 11. Performance budgets

Enforced on mobile, throttled 4G, Moto G-class device.

| Metric | Target |
|---|---|
| Lighthouse Performance | ≥ 90 |
| Lighthouse Accessibility | ≥ 95 |
| Lighthouse Best Practices | 100 |
| Lighthouse SEO | 100 |
| LCP | < 2.0s |
| CLS | < 0.05 |
| INP | < 200ms |
| Total JS on homepage | < 200 KB gzipped |
| Largest single image | < 250 KB |

Check the homepage JS figure in the `next build` output before every release.

---

## 12. Troubleshooting

| Symptom | Look here |
|---|---|
| Site down | `docker compose ps`, `docker compose logs app --tail 100` |
| 502 from Caddy | The app container is unhealthy. `docker compose logs app` |
| TLS certificate not renewing | `docker compose logs caddy`. Ports 80 and 443 must be open — Let's Encrypt validates over 80 |
| Deploy failed | `deploy.sh` rolled back. Check its output, fix, re-run |
| Enquiries not arriving by email | Check `RESEND_API_KEY` and the SPF/DKIM records. **The enquiry is still saved** — email failure never fails a submission |
| Images not loading | `ls -la /var/staysutra/uploads`, and check the bind mount in `docker-compose.yml` |
| Disk full | `docker system prune -a`, and check `/var/staysutra/backups` rotation |
| Everything deindexed | `curl https://<domain>/robots.txt` — see §8 |

---

## 13. Support

Two months from handover sign-off, per Plan B: bug fixes, small changes,
priority WhatsApp response, two Search Console health checks, one refresher
training call.

After that, optional and never required for the site to keep running: ₹4,999/month
retainer, cancel any time, or ad-hoc per request.

**Kedar Gurav** — Web Developer
+91 88058 95066 · kgurav678@gmail.com · Viman Nagar, Pune
