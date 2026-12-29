# Put CineAI Studio on a server

One private app, for one person, behind one password. Your own computer still works as before with `start.bat`; there it asks for no password.

## You need

- A Linux server (Ubuntu 24.04) with about 4 processor cores, 8 GB of memory and 100 GB of disk. A smaller one works, but Reels take longer.
- A domain name, with an **A record** pointing to the server's address.
- Docker on the server: https://docs.docker.com/engine/install/ubuntu/
- Only ports 22, 80 and 443 open to the internet.

## First time

```bash
git clone https://github.com/ptkarthik/quickflix.git
cd quickflix/hosting
cp .env.example .env
nano .env                      # the address, a password, a secret, your keys
mkdir -p storage/prisma storage/data storage/uploads storage/certificates
sudo chown -R 1000:1000 storage/prisma storage/data storage/uploads
docker compose up -d --build   # the first time takes a while
docker compose logs -f backend # Ctrl+C stops watching, not the app
```

If the password, secret or address isn't good enough, the backend says so in its log and doesn't start.

### Bring your posts

1. On your computer: **Settings → Backups → Download my backup**.
2. Copy the ZIP to the server, for example with `scp cineai-backup-….zip user@server:`.
3. Before the first start (or after `docker compose stop backend`), in `quickflix/hosting`:

```bash
unzip -o ~/cineai-backup-*.zip -d storage
sudo chown -R 1000:1000 storage/prisma storage/data storage/uploads
docker compose up -d
```

This replaces the posts that are on the server. The two are separate copies: work done on one doesn't appear on the other.

## A newer version

```bash
git pull && docker compose up -d --build
docker image prune -f          # removes the old build
```

## Backups

The app saves a checked copy of the posts every day in `storage/data/backups`. Those are on the same server, so also download your own backup now and then, or turn on the hosting company's snapshots.

To go back to a daily copy:

```bash
docker compose stop backend
cp storage/prisma/dev.db storage/prisma/dev.db.before
gunzip -c storage/data/backups/posts-….db.gz > storage/prisma/dev.db
sudo chown 1000:1000 storage/prisma/dev.db
docker compose up -d
```

## Password

Change `ADMIN_PASSWORD` in `.env`, then `docker compose up -d`. Everyone who was signed in has to sign in again. After 8 wrong passwords an address waits 15 minutes.

The links behind "Send to phone" and "From my phone" work without the password: they are long secret links, so don't pass them on.

## What can differ from your own computer

- Some video sites refuse downloads to rented servers, so a trailer may have to be uploaded instead.
- Seeing the phone's camera live on the computer needs a direct connection between them; on some networks only the finished recording arrives.
- The extra-strong voice cleaning and the graphics card are only used on Windows; the normal cleaning is used here.
