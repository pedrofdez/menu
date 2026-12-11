# Deploying

One Node process behind Caddy on the Hetzner VPS. No Docker.

## Once, as root

```sh
useradd --system --home /var/lib/plan --shell /usr/sbin/nologin plan
install -d -o plan -g plan -m 750 /var/lib/plan
install -d -o root -g root -m 755 /srv/plan /srv/plan/releases
install -d -m 700 /etc/plan
install -m 600 deploy/env.example /etc/plan/env   # then edit it
install -m 644 deploy/plan.service /etc/systemd/system/plan.service
systemctl daemon-reload && systemctl enable --now plan
```

Add `deploy/Caddyfile.snippet` to the Caddyfile (adjusting the domain) and
`systemctl reload caddy`.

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
