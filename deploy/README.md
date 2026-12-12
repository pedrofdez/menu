# Deploying

One Node process behind Caddy on the Hetzner VPS. No Docker.

## Once, as root

`$DEPLOY_USER` is whoever runs `scripts/deploy.sh` over SSH: they own the
releases, and the `plan` service user only reads them.

```sh
useradd --system --home /var/lib/plan --shell /usr/sbin/nologin plan
install -d -o plan -g plan -m 750 /var/lib/plan
install -d -o "$DEPLOY_USER" -g "$DEPLOY_USER" -m 755 /srv/plan /srv/plan/releases
install -d -m 700 /etc/plan
install -m 600 deploy/env.example /etc/plan/env   # then edit it
install -m 644 deploy/plan.service /etc/systemd/system/plan.service
systemctl daemon-reload && systemctl enable --now plan
```

## Caddy, one file per site

This box may serve other things on other subdomains, so the app does not own
the Caddyfile. Once, as root:

```sh
install -d -m 0755 /etc/caddy/sites
printf '\nimport /etc/caddy/sites/*.caddy\n' >> /etc/caddy/Caddyfile
```

Then install `deploy/Caddyfile.snippet` as `/etc/caddy/sites/<domain>.caddy`
with the real domain in it, and:

```sh
caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy
```

Every other site on the box is another file in that directory; nothing here
touches them. The rest of the app is namespaced the same way: the `plan` user,
`/srv/plan`, `/var/lib/plan`, `/etc/plan`, the `plan*` units, and an API that
listens on 127.0.0.1 only.

## Every release

`scripts/deploy.sh` builds, copies, flips the `current` symlink and checks
`/healthz`, rolling back if it fails.

## The first launch on the phone

1. Open `https://plan.<domain>/` in Safari and add it to the Home Screen.
2. Open the app from the Home Screen, then the one-time link
   `https://plan.<domain>/?setup=<SETUP_TOKEN>` **inside it** — a Home Screen
   web app has its own storage, separate from Safari, so the passkey has to be
   created there.
3. Create the passkey with Face ID. Registration closes as soon as it exists;
   rotate `SETUP_TOKEN` in `/etc/plan/env` and restart to open it again.
