# Running locally and deploying

Part 1 shows how to start the app on your own computer. Part 1b does the same with Docker, in one command. **Part 3 puts it online on a server with Docker, HTTPS and your own domain; Part 4 does the same from your own computer through Cloudflare Tunnel, with no server.** Part 2 shows the same without Docker (Nginx, Supervisor, cron), for reference.

## What has to run

The app is more than a web server. Four things work together:

| Piece | What it does | Locally | On a real server |
|---|---|---|---|
| Web server | Serves the React pages and the `/api/v1` API | `php artisan serve` | Nginx + PHP-FPM |
| Queue worker | Sends emails and notifications in the background | `php artisan queue:work` | Supervisor keeps `queue:work` running |
| Scheduler | SLA checks every 5 min, Automatic Closure hourly, Recurring Problems and Health Scores at 01:00 | `php artisan schedule:work` | Cron runs `schedule:run` every minute |
| Database | Stores everything, including the queue, cache and sessions | MariaDB | MariaDB |

Without the queue worker no email is sent, including set-password links. Without the scheduler, SLA breaches, Automatic Closure and Health Scores never happen.

---

## Part 1: Local (WSL)

### Keep the project on the Linux disk

Work in `~/ITT626-app`, not in `/mnt/c/...`. WSL reads Windows folders very slowly: Laravel took 5.9 s to start from `/mnt/c` and 0.27 s from the Linux disk. That difference is what made every page slow.

To open the project in VS Code:

```bash
cd ~/ITT626-app && code .
```

### First-time setup

Follow **Setup** in `README.md` once (create the databases, `composer setup`, `composer demo`).

### Step 1: Start MariaDB

WSL clears `/run` each time it restarts, so MariaDB can fail to start with `/run/mysqld: Directory nonexistent`. Start it like this:

```bash
sudo install -d -o mysql -g mysql /run/mysqld && sudo service mariadb start
```

To fix this permanently (run once), tell Linux to recreate the folder at every boot:

```bash
echo "d /run/mysqld 0755 mysql mysql -" | sudo tee /etc/tmpfiles.d/mysqld.conf
```

Check that it works with `php artisan migrate`. It should say `Nothing to migrate`.

### Step 2: Pick a mode

#### A. Demo mode (fast, for presenting)

Build the frontend once and cache Laravel's settings. Open **four terminals**:

```bash
# Terminal 1: web server
cd ~/ITT626-app
npm run build                              # build React into public/build
php artisan optimize                       # cache config, routes, views
PHP_CLI_SERVER_WORKERS=4 php artisan serve # 4 workers = several requests at once
```

```bash
# Terminal 2: queue worker
cd ~/ITT626-app && php artisan queue:work
```

```bash
# Terminal 3: scheduler
cd ~/ITT626-app && php artisan schedule:work
```

```bash
# Terminal 4: email catcher (inbox at http://127.0.0.1:8025)
mailpit
```

#### B. Development mode (for editing code)

Changes show up as soon as you save, but pages load a little slower.

```bash
cd ~/ITT626-app
php artisan optimize:clear   # remove the demo-mode caches, or your changes won't show
composer dev                 # server + queue:listen + log viewer + Vite, in one terminal
```

In a second terminal, run `php artisan schedule:work`. In a third, run `mailpit`.

> When you go from demo mode back to editing, always run `php artisan optimize:clear` first. Cached config and routes hide your changes.

### Step 3: Open the app

Open **<http://127.0.0.1:8000>**. Use `127.0.0.1`, not `localhost`, because on this machine `localhost` resolves to IPv6 first.

Demo accounts (password `demo-password`):

| Role | Email |
|---|---|
| Resident | `resident@demo.test`, `resident2@demo.test` |
| Manager | `manager@demo.test` |
| Technician | `technician@demo.test` |
| Administrator | `administrator@demo.test` |

### Optional: make PHP faster with OPcache

OPcache keeps compiled PHP in memory. It's off by default for `artisan serve`. Turn it on once, then restart the server:

```bash
echo "opcache.enable_cli=1" | sudo tee /etc/php/8.4/cli/conf.d/99-opcache-cli.ini
```

### Email

Set `MAIL_MAILER=smtp` in `.env` (the defaults `MAIL_HOST=127.0.0.1` and `MAIL_PORT=1025` already point at Mailpit). With `MAIL_MAILER=log`, password links end up in `storage/logs` in plain text. After you change `.env`, run `php artisan optimize` again (demo mode) and restart the queue worker.

### Stopping

Press `Ctrl+C` in each terminal.

### Troubleshooting

| Problem | Fix |
|---|---|
| `SQLSTATE[HY000] [2002] Connection refused` | MariaDB isn't running. See Step 1. |
| Pages load slowly | Check you are in `~/ITT626-app`, not `/mnt/c/...`. Use demo mode. |
| Code changes don't appear | Run `php artisan optimize:clear`. In demo mode, also run `npm run build` again. |
| Page is blank or styles are missing | Run `npm run build`. If `public/hot` exists but Vite isn't running, delete it. |
| No emails arrive | The queue worker and Mailpit must both be running, and `MAIL_MAILER=smtp`. |
| `Address already in use` on port 8000 | A server is already running. Use it, or stop it first. |
| Photo upload fails for large photos | Raise the PHP upload limits (see **Requirements** in `README.md`). |

---

## Part 1b: Local with Docker

Docker runs the same four pieces (plus Mailpit) in containers, so you don't need PHP, MariaDB or Node installed and you don't need four terminals. It's good for demos. For editing code, Part 1's development mode is faster, because Docker only picks up code changes when you rebuild.

| Container | Runs |
|---|---|
| `app` | Migrations and reference seed on start, then `php artisan serve` on port 8000 |
| `queue` | `php artisan queue:work` |
| `scheduler` | `php artisan schedule:work` |
| `mariadb` | MariaDB 11.8, data kept in the `db-data` volume |
| `mailpit` | Email catcher, inbox on port 8025 |

`app`, `queue` and `scheduler` share one image, built by `Dockerfile`. `queue` and `scheduler` wait until `app` is healthy (its migrations are done).

### Setup (once)

1. Install Docker Desktop for Windows and turn on **Settings → Resources → WSL Integration** for your distro. Check with `docker compose version`.
2. Make sure `.env` exists and has an `APP_KEY` (Part 1's setup does this). Docker reads it, but replaces the database and mail settings so they point at the containers.

### Start

Stop any `artisan serve` and `mailpit` from Part 1 first, because they use the same ports.

```bash
cd ~/ITT626-app
docker compose up -d --build        # first build takes a few minutes
docker compose exec app composer demo   # once: demo accounts and sample Complaints
```

Open <http://127.0.0.1:8000> (app) and <http://127.0.0.1:8025> (email).

### Everyday commands

| To… | Run |
|---|---|
| Start | `docker compose up -d` |
| Watch logs | `docker compose logs -f app` (or `queue`, `scheduler`) |
| Run artisan | `docker compose exec app php artisan <command>` |
| Use new code | `docker compose up -d --build` |
| Stop (keeps data) | `docker compose down` |
| Stop and wipe database and photos | `docker compose down -v` |

After editing `.env`, run `docker compose up -d --force-recreate` so the containers read it again.

Tests still run outside Docker (`composer test`), against the local `itt626_test` database.

---

## Part 2: A real web server (production)

This assumes one Ubuntu server (for example a VPS) with a domain name such as `maintenance.example.com`. Frontend and API are served from **one HTTPS address**, the same as locally.

```
Browser ──HTTPS──▶ Nginx ──▶ PHP-FPM (Laravel)  ──▶ MariaDB
                     │                                ▲
                     └─ public/build (React files)    │
                                                      │
          Supervisor ─▶ php artisan queue:work ───────┤
          Cron (every minute) ─▶ php artisan schedule:run
```

### Why it differs from local

| Local | Production | Why |
|---|---|---|
| `php artisan serve` | Nginx + PHP-FPM | `artisan serve` is a development tool. Nginx handles many users, HTTPS and static files. |
| You start `queue:work` in a terminal | Supervisor starts it and restarts it if it crashes | Nobody watches a terminal on a server. |
| `schedule:work` in a terminal | A cron entry runs `schedule:run` every minute | Cron is the standard Linux timer. |
| `APP_DEBUG=true` | `APP_DEBUG=false` | Debug pages leak code and secrets. |
| Mailpit | A real SMTP provider | Emails have to reach real inboxes. |
| `composer demo` accounts | No demo accounts | Demo passwords are public. |

### 1. Install the software

```bash
sudo apt update
sudo apt install nginx mariadb-server supervisor \
  php8.4-fpm php8.4-mysql php8.4-gd php8.4-mbstring php8.4-xml php8.4-curl php8.4-zip php8.4-bcmath
# plus Composer, and Node.js (current LTS) for building the frontend
```

### 2. Create the database

```bash
sudo mysql -e "CREATE DATABASE itt626;
  CREATE USER 'itt626'@'localhost' IDENTIFIED BY 'a-long-random-password';
  GRANT ALL ON itt626.* TO 'itt626'@'localhost';"
```

### 3. Get the code and build it

```bash
sudo mkdir -p /var/www && cd /var/www
sudo git clone https://github.com/syardnl/ITT626.git itt626
cd itt626

composer install --no-dev --optimize-autoloader   # no test tools in production
npm ci && npm run build                           # React → public/build
cp .env.example .env && php artisan key:generate
```

### 4. Production `.env`

Change these values. Keep the real `.env` out of Git.

```dotenv
APP_ENV=production
APP_DEBUG=false
APP_URL=https://maintenance.example.com

DB_CONNECTION=mariadb
DB_DATABASE=itt626
DB_USERNAME=itt626
DB_PASSWORD=a-long-random-password

SESSION_SECURE_COOKIE=true          # cookies only over HTTPS
SANCTUM_STATEFUL_DOMAINS=maintenance.example.com

QUEUE_CONNECTION=database
CACHE_STORE=database

MAIL_MAILER=smtp                    # your email provider's details
MAIL_HOST=smtp.your-provider.com
MAIL_PORT=587
MAIL_USERNAME=...
MAIL_PASSWORD=...
MAIL_FROM_ADDRESS="office@maintenance.example.com"

LOG_LEVEL=warning
```

### 5. Prepare the database and caches

```bash
php artisan migrate --force --seed   # tables + reference data (roles, Categories, SLA Targets...)
php artisan optimize                 # cache config, routes, views
```

Don't run `composer demo` here. To create the first Administrator, use `php artisan tinker`:

```php
$u = App\Models\User::create(['property_id' => App\Models\Property::current()->id,
    'name' => 'Your Name', 'email' => 'you@example.com',
    'password' => 'a-strong-password', 'active' => true]);
$u->assignRole(App\Enums\Role::Administrator);
```

Sign in as that Administrator and create the other accounts from the app. They receive set-password links by email.

### 6. File permissions

The web server user (`www-data`) must be able to write logs, the cache and uploaded photos:

```bash
sudo chown -R www-data:www-data storage bootstrap/cache
sudo chmod -R 775 storage bootstrap/cache
```

Complaint photos stay in `storage/app/private`, outside `public/`. Laravel serves them only to users who are allowed to see them, so **don't** run `php artisan storage:link` for them.

### 7. Nginx

`/etc/nginx/sites-available/itt626`:

```nginx
server {
    listen 80;
    server_name maintenance.example.com;
    root /var/www/itt626/public;          # only public/ is reachable from the web
    index index.php;

    client_max_body_size 60M;             # five photos of up to 10 MB each

    location / {
        try_files $uri $uri/ /index.php?$query_string;
    }

    location ~ \.php$ {
        include snippets/fastcgi-php.conf;
        fastcgi_pass unix:/run/php/php8.4-fpm.sock;
    }

    location ~ /\.(?!well-known) { deny all; }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/itt626 /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

Raise PHP-FPM's upload limits too:

```bash
printf 'upload_max_filesize = 10M\npost_max_size = 60M\n' | sudo tee /etc/php/8.4/fpm/conf.d/99-itt626-uploads.ini
sudo systemctl restart php8.4-fpm
```

### 8. HTTPS

Get a free certificate from Let's Encrypt. Certbot also changes Nginx to redirect HTTP to HTTPS:

```bash
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d maintenance.example.com
```

### 9. Queue worker under Supervisor

`/etc/supervisor/conf.d/itt626-worker.conf`:

```ini
[program:itt626-worker]
command=php /var/www/itt626/artisan queue:work --sleep=3 --tries=3 --max-time=3600
user=www-data
numprocs=1
autostart=true
autorestart=true
stopwaitsecs=3600
redirect_stderr=true
stdout_logfile=/var/www/itt626/storage/logs/worker.log
```

```bash
sudo supervisorctl reread && sudo supervisorctl update && sudo supervisorctl start itt626-worker
```

### 10. Scheduler with cron

Run `sudo crontab -u www-data -e` and add this one line:

```cron
* * * * * cd /var/www/itt626 && php artisan schedule:run >> /dev/null 2>&1
```

Cron wakes Laravel every minute, and Laravel decides which tasks are due (`routes/console.php`).

### 11. Updating to a new version

```bash
cd /var/www/itt626
php artisan down                                  # maintenance page while updating
git pull
composer install --no-dev --optimize-autoloader
npm ci && npm run build
php artisan migrate --force
php artisan optimize
php artisan queue:restart                         # worker picks up the new code
php artisan up
```

Back up the database before running `migrate` (see below).

### 12. Backups and monitoring

- **Backups:** a nightly `mysqldump` of `itt626` plus a copy of `storage/app/private` (the photos), kept off the server. Test a restore now and then. The design targets losing at most 24 h of data and recovering within 4 h.
- **Watch:** `storage/logs/laravel.log`, failed jobs (`php artisan queue:failed`), disk space, and whether the scheduler is still running.

### Production checklist

- [ ] `APP_DEBUG=false`, `APP_ENV=production`, HTTPS working
- [ ] No demo accounts; first Administrator created by hand
- [ ] Queue worker running under Supervisor
- [ ] Cron entry for `schedule:run`
- [ ] Real SMTP settings; a test password email arrives
- [ ] Photo uploads work (Nginx and PHP-FPM limits raised)
- [ ] Nightly backups set up and a restore tested

---

## Part 3: Online with Docker (Azure and your own domain)

One Ubuntu server runs everything in Docker (`compose.prod.yaml`). Caddy answers on the internet, gets a free HTTPS certificate for your domain by itself and forwards to Laravel. Nothing else is reachable from outside.

```
Browser ──HTTPS──▶ Caddy ──▶ app (Laravel + React) ──▶ MariaDB
                              queue worker ───────────┤
                              scheduler ──────────────┘
                              Gmail SMTP ◀── emails     Gemini API ◀── AI suggestions
```

### 1. Create the server (Azure for Students)

1. Sign in at <https://portal.azure.com> with the Azure for Students offer.
2. **Create a resource → Virtual machine**:
   - Image: **Ubuntu Server 24.04 LTS**
   - Size: **B1s** (1 vCPU, 1 GB) is enough; B2s is faster when building.
   - Authentication: **SSH public key** (Azure creates one; download the `.pem` file and keep it).
   - Inbound ports: allow **SSH (22), HTTP (80), HTTPS (443)**.
3. After it is created, open the VM and note its **Public IP address**. In *Configuration*, set the IP to **Static** so it does not change.
4. Set a budget alert (Cost Management → Budgets) so the credit is never overspent.

### 2. Point your domain at the server

At your domain provider (for example get.tech or Namecheap), open the DNS settings and add:

| Type | Host | Value |
|---|---|---|
| A | `@` | the server's public IP |
| A | `www` | the server's public IP (optional) |

Wait until `ping your-domain.tech` shows the server's IP (minutes, sometimes an hour). Caddy can only get the HTTPS certificate after that.

### 3. Install Docker on the server (once)

From WSL, connect (replace the key file, user and IP):

```bash
chmod 600 ~/itt626-key.pem
ssh -i ~/itt626-key.pem azureuser@SERVER_IP
```

On the server:

```bash
git clone https://github.com/syardnl/ITT626.git itt626   # a private repo asks for a GitHub token as the password
cd itt626
./deploy/server-setup.sh      # Docker + 2 GB swap
exit                           # log out and in again, so Docker works without sudo
```

### 4. Fill in `.env` and start

```bash
ssh -i ~/itt626-key.pem azureuser@SERVER_IP
cd itt626
./deploy/deploy.sh            # first run: creates .env and stops
nano .env                     # replace every CHANGE_ME
./deploy/deploy.sh            # builds and starts everything (first time: 5–15 min)
```

In `.env` you set: `APP_DOMAIN` (just the domain, no `https://`), the Gmail address and app password, and the Gemini key. `deploy.sh` makes `APP_KEY` and the database passwords itself.

Open `https://your-domain.tech`. The padlock shows the certificate works.

### 5. First accounts

**Your own Administrator** (the set-password link arrives by email):

```bash
docker compose -f compose.prod.yaml exec app php artisan app:create-admin you@gmail.com --name="Your Name"
```

Sign in, then create Locations, Managers, Technicians and Residents from the app.

**Or, for a presentation, the demo data** (the same accounts and samples as locally, password `demo-password`):

```bash
nano .env                     # ALLOW_DEMO_DATA=true
./deploy/deploy.sh
docker compose -f compose.prod.yaml exec app composer demo
```

Anyone who knows `demo-password` can sign in, so after the assessment set `ALLOW_DEMO_DATA=false` and deactivate the demo accounts (Administrator → Users).

### 6. Everyday commands (on the server, in `itt626/`)

| Task | Command |
|---|---|
| Update to the latest code | `git pull && ./deploy/deploy.sh` |
| Apply a change to `.env` | `./deploy/deploy.sh` |
| See what is running | `docker compose -f compose.prod.yaml ps` |
| Read the logs | `docker compose -f compose.prod.yaml logs -f app queue` |
| Check the AI key works | `docker compose -f compose.prod.yaml exec app php artisan ai:check` |
| Stop everything | `docker compose -f compose.prod.yaml down` (data is kept) |
| Back up the database | `docker compose -f compose.prod.yaml exec mariadb sh -c 'mariadb-dump -uroot -p"$MARIADB_ROOT_PASSWORD" itt626' > backup.sql` |

### When something goes wrong

- **No padlock / certificate error:** the domain's A record does not point at the server yet, or port 80/443 is closed in Azure (VM → Networking). Fix it, then `docker compose -f compose.prod.yaml restart caddy`.
- **Build stops with "killed":** the server ran out of memory. Check that `server-setup.sh` added swap (`swapon --show`).
- **Signed in, but every page says "Unauthenticated":** `APP_DOMAIN` in `.env` does not match the address in the browser (with or without `www`).
- **No emails:** check `MAIL_*` in `.env` and `docker compose -f compose.prod.yaml logs queue`.

---

## Part 4: Online from your own computer (Cloudflare Tunnel)

No server and no open ports: the app runs in Docker on your computer, and the `cloudflared` container keeps an outgoing connection to Cloudflare. Cloudflare serves `https://your-domain` and passes each request down that connection. Free, no credit card. The site is online **only while the computer is on and Docker is running**.

```
Browser ──HTTPS──▶ Cloudflare ◀══ tunnel (outgoing) ══ cloudflared ──▶ app ──▶ MariaDB
```

### 1. Put your domain on Cloudflare (once)

1. Create a free account at <https://dash.cloudflare.com> and choose **Add a domain**. Pick the **Free** plan.
2. Cloudflare shows two **nameservers** (like `ada.ns.cloudflare.com`). At your domain provider (get.tech, Namecheap…), replace the domain's nameservers with these two.
3. Wait until Cloudflare marks the domain **Active** (minutes to a few hours; it emails you).

### 2. A separate online copy

Keep it apart from your development folder, so `composer dev` and the online copy never share a `.env` or database:

```bash
git clone https://github.com/syardnl/ITT626.git ~/itt626-online
cd ~/itt626-online
cp .env.production.example .env
nano .env        # APP_DOMAIN, Gmail, Gemini key; ALLOW_DEMO_DATA=true for a presentation
```

### 3. Connect the tunnel (once)

```bash
./deploy/tunnel-setup.sh
```

It prints a link: open it, sign in to Cloudflare and choose your domain. The script then creates the tunnel `itt626`, points the domain at it and turns the tunnel on in `.env` (`COMPOSE_FILE=…`). The tunnel's credentials stay in `deploy/cloudflared/`, outside Git and the image.

### 4. Start

```bash
./deploy/deploy.sh
docker compose exec app composer demo        # only for demo data (ALLOW_DEMO_DATA=true)
```

Open `https://your-domain`. Because `COMPOSE_FILE` is in `.env`, plain `docker compose …` commands (`ps`, `logs -f app`, `down`) work in this folder; the table in Part 3 applies without `-f compose.prod.yaml`.

After a restart of the computer, start Docker Desktop: the containers come back by themselves (`restart: unless-stopped`).

If `mariadb` stays *unhealthy* on the very first start and its log shows `certificate is not yet valid`, Docker's clock jumped during setup. While the database is still empty, start it again from scratch: `docker compose rm -sf mariadb && docker volume rm itt626_db-data && ./deploy/deploy.sh`.
