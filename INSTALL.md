# CineAI Studio — install & run guide

CineAI Studio is a personal tool for an Instagram movie page. It runs on your own computer:

- **OTT Desk / Cinema Desk / World Movies & Series** – verified release data, approval queues, post editor, carousels
- **Reels** – from post slides or trailer clips (auto-pick), with music, voice-over and webcam
- **Posting** – Instagram (photos, carousels, Reels), Facebook Page, YouTube Shorts — always behind a confirm step
- **On this day**, **Trending now** (Tamil Nadu / India news), **Growth & analytics**, **Watch Free site**

It has two parts that run side by side:

| Part | Folder | Address | Built with |
|---|---|---|---|
| Backend (data, posting, video) | `backend/` | http://localhost:3000 | NestJS 11, Prisma 5, SQLite, ffmpeg |
| Frontend (the app you click) | `frontend/` | http://localhost:3001 | Next.js 16, React 19, Tailwind 4 |

---

## The short version (Windows)

| You want to | Do this |
|---|---|
| Set it up on a **new computer** | Get the code (step 1), then double-click **`install.bat`** |
| **Open the app**, any day | Double-click **`start.bat`** (or the desktop shortcut) |
| **Close** the app | Close the "CineAI Studio" window |
| Get a **newer version** | `git pull`, then double-click **`start.bat`** |

The rest of this page explains each step, how to bring your data along, and what to do when something goes wrong.

---

## 1. Set it up on a new computer (Windows 10 / 11)

**You need:** 8 GB memory (16 GB is better for Reels), 10 GB free disk space, internet, and Chrome or Edge.
Everything else is installed for you. You don't need Docker, Python, ffmpeg or a database program.

### Step 1: get the code

**Without Git (easiest):**

1. Open https://github.com/ptkarthik/quickflix
2. Click the green **Code** button, then **Download ZIP**.
3. Right-click the ZIP, choose **Extract All**, and put it somewhere short, such as `C:\CineAI`.
   Don't start anything from inside the ZIP itself.

**With Git** (better if you want updates later; get it from https://git-scm.com):

```powershell
git clone https://github.com/ptkarthik/quickflix.git C:\CineAI
```

### Step 2: double-click `install.bat`

Windows may say **"Windows protected your PC"**, because the file came from the internet. Click **More info**, then **Run anyway**.

It does all of this, and asks before installing any program:

1. **Node.js**: installed if it's missing (say Y; Windows may ask for permission).
2. **Microsoft Visual C++ Runtime**: only if it's missing. The Library's face finder needs it.
3. **Packages** for the backend and frontend, including ffmpeg, which makes the videos. This takes a few minutes.
4. **Your settings file**, `backend\.env`, from the template.
5. **An empty database**, `backend\prisma\dev.db`.
6. **Your TMDB key**: paste it when asked. It's free and the only key you must have:
   sign up at https://www.themoviedb.org, open **Settings → API**, and copy the **API Key** (32 letters and numbers).
   The installer checks that it works. You can press Enter to add it later.
7. **A desktop shortcut**, if you want one.
8. Offers to start the app.

If it stops halfway (no internet, for example), just run it again. It continues with what's missing and never touches your data.

### Step 3: the first start

- Your browser opens http://localhost:3001 by itself when the app is ready.
- If **Windows Firewall** asks about Node.js, tick **Private networks** and allow it. Your phone needs this to scan the QR code and get your videos. The phone must be on the same Wi-Fi.
- The lists are empty at first. The app fetches ratings (about 250 MB) and film data in the background, which takes from a few minutes to an hour. You can use it meanwhile.

**Moving from another computer?** Do section 2 before you start the app.

---

## 2. Bring your data from the old computer

GitHub has only the program. Your titles, approvals, keys and library are **not** there, so copy them yourself (USB stick or cloud drive):

| Copy this | What it is | If you don't |
|---|---|---|
| `backend\.env` | Your keys and settings | You enter every key again |
| `backend\prisma\dev.db` | Titles, approvals, posts, history | You start with an empty app |
| `backend\data\` (whole folder) | Your library cuts, own sounds, Reel templates, growth numbers, plus downloads | The downloads come back by themselves; your own items don't |
| `backend\uploads\` | Pictures you uploaded | They're missing from old posts |
| `backend\.instagram-token.json` (if it's there) | Instagram login for analytics | You connect Instagram again |

1. Close the app on **both** computers.
2. On the new one, run `install.bat` first (answer **N** to "Start the app now?").
3. Copy the files into the same places and replace what's there.
4. Double-click `start.bat`. If the database is from an older version, it's updated and a safety copy is kept.

Not moved: things your **browser** remembers, such as Reel drafts, favourite themes and your brand settings.

> Never send anyone `backend\.env` or `.instagram-token.json`, and never put them on GitHub. They hold your keys. Git already ignores them.

**Backups:** close the app and copy the same files somewhere safe now and then. `dev.db` and `.env` matter most.

---

## 3. Open the app every day

Double-click **`start.bat`**. Each time it:

1. opens the app straight away if it's already running;
2. closes an old copy that got stuck;
3. installs new packages and updates the database if you've pulled a newer version;
4. clears the frontend's cache when it grows over 4 GB (it can fill a disk);
5. starts both halves, waits until they really answer, and opens the browser. This usually takes under a minute.

Keep the **CineAI Studio** window open while you work. Closing it stops the app.
If something goes wrong, the window stays open and says what. Everything the two halves print is in `logs\backend.log` and `logs\frontend.log`.

---

## 4. Update to a newer version

**With Git:** close the app, then in the project folder:

```powershell
git pull
```

Double-click `start.bat`. It does the rest. Before changing your database it saves a copy as `backend\prisma\dev.db.backup-before-update`.

**With a ZIP:** download and extract the new one into a **new** folder, then follow section 2 to bring your data over.

---

## 5. By hand (macOS, Linux, or if you prefer a terminal)

Install Node.js **20.11 or newer** (tested on 24), get the code, then in the project folder:

```bash
node scripts/app.js install   # the first time
node scripts/app.js start     # every day; Ctrl+C stops it
```

Or every step yourself:

```bash
cd backend
npm ci
cp .env.example .env          # then put your TMDB_API_KEY in it
npx prisma db push            # makes or updates the database
npm run start:dev             # terminal 1: http://localhost:3000

cd frontend
npm ci
npm run dev                   # terminal 2: http://localhost:3001
```

`docker-compose.yml` is from an older version and isn't used.

---

## 6. Keys — what's free and what each unlocks

| Setting in `backend/.env` | Cost | Unlocks | Where |
|---|---|---|---|
| `TMDB_API_KEY` | Free | **Required** — titles, posters, release dates, trailers | themoviedb.org → Settings → API |
| `OMDB_API_KEY` | Free (~1,000/day) | Rotten Tomatoes & Metacritic scores, plot, awards | omdbapi.com/apikey.aspx |
| `MDBLIST_API_KEY` | Free | Letterboxd, Trakt, RT audience ratings | mdblist.com/preferences |
| `GEMINI_API_KEY` | Free for text; **paid** for AI posters | "Write with AI" captions / one-liners, AI posters (click-only) | aistudio.google.com/apikey |
| `IG_ACCESS_TOKEN`, `IG_USER_ID` | Free | Optional, read-only: your handle + Growth analytics (the app never posts) | see 6.1 |
| `YT_API_KEY` | Free | Watch Free site — scanning official YouTube channels | Google Cloud Console → API key (YouTube Data API v3) |

After changing `backend/.env`, close the app and start it again.

### 6.1 Instagram (analytics only — optional)

The app never posts for you: every post, Reel, Short and Story goes to your phone with **Send to phone** (after a rules check), and you post it from the Instagram / YouTube app. Connecting Instagram only lets the app read your handle and your posts' insights.

1. Make your Instagram account a **Professional (Creator or Business)** account and link it to a **Facebook Page**.
2. Create an app at **developers.facebook.com** (type: Business).
3. Open **Graph API Explorer**, select your app, and add these permissions:
   `instagram_basic`, `instagram_manage_insights`, `pages_show_list`, `pages_read_engagement`, `business_management` (no publishing permission is needed).
   (`instagram_manage_insights` is what the **Growth & analytics** page needs for reach, views, sends, saves and watch time.)
4. **Generate Access Token**, then in the Access Token Debugger click **Extend Access Token** (long-lived, ~60 days).
5. Find your Instagram account id: in the Explorer run `me/accounts?fields=instagram_business_account` and copy the `instagram_business_account.id`.
6. In `backend/.env`:
   ```
   IG_ACCESS_TOKEN=the_long_lived_token
   IG_USER_ID=the_instagram_business_account_id
   IG_GRAPH_HOST=graph.facebook.com
   ```
7. Restart the backend. Your handle fills in by itself, and **Growth & analytics** shows your numbers.

Facebook-login tokens last about 60 days — when analytics says the token expired, repeat steps 3–4 and replace it.

---

## 7. Troubleshooting

| Problem | Fix |
|---|---|
| "Windows protected your PC" | Click **More info → Run anyway**. It appears for files downloaded from the internet. |
| The window closes by itself, or your antivirus warns about `start.bat` | Allow the project folder in your antivirus (such as 360 Total Security or Defender), then start again. |
| "Port 3000 (or 3001) is taken by …" | Another program, or a second copy of the app in another folder, is using it. Close that one. The number shown is its PID in Task Manager → Details. |
| "The backend stopped" / "didn't start in 5 minutes" | The last lines are shown in the window. The full text is in `logs\backend.log`. Usually starting again is enough. |
| The app opens, but pages show "Failed to fetch" | The backend stopped. Double-click `start.bat` again; it repairs this. |
| Packages can't be installed | Check the internet connection and that 3 GB is free, then run `install.bat` again. Still stuck: delete `backend\node_modules` and `frontend\node_modules`, and run it once more. |
| "ffmpeg could not be downloaded" | Reels need it. Start the app again with a working connection. |
| "The database couldn't be updated" | Nothing was removed. Your copy from before the last update is `backend\prisma\dev.db.backup-before-update`. |
| No films, or "TMDB_API_KEY is missing" | Run `install.bat` and paste your TMDB key. |
| The phone can't open the QR code | Use the same Wi-Fi on both, and allow Node.js on **Private networks** in Windows Firewall. |
| "Not set up (missing …)" on a page | Add the named key to `backend\.env` (section 6) and start the app again. |
| The disk is getting full | Start the app once: it clears its cache over 4 GB. Old `backend\prisma\dev.db.backup-…` files can also be deleted if you no longer need them. |
| Reel making fails with "malloc failed" / runs out of memory | Close other heavy apps (many Chrome tabs), then try again. |
| Webcam / mic not working in Make Reel | Use Chrome or Edge on `http://localhost:3001` and allow camera/microphone (icon in the address bar). |
| Instagram: "token is invalid or expired" | Generate a new long-lived token (section 6.1). |
| Instagram analytics in "Basic mode" | The token lacks `instagram_manage_insights` — regenerate it with that permission. |

---

## 8. Project map

```
backend/
  prisma/schema.prisma      database tables
  src/ott, src/cinema       OTT & theatrical release data + Instagram posting
  src/world                 World movies & series (TMDB + IMDb daily files)
  src/extras                one-liners, ratings, critics' reviews
  src/reels                 Reel rendering (slides, trailer cuts, auto-pick, voice-over)
  src/publish               Facebook & YouTube
  src/onthisday, src/trends, src/growth, src/watch
  .env.example              all settings, explained
frontend/
  src/app/…                 pages (ott, cinema, world, on-this-day, trends, growth, watch-free …)
  src/components/…          editors, Reel maker, pickers
  src/lib/…                 API calls, themes (349), headlines (206)
start.bat                   open the app (one click)
install.bat                 set up a new computer
scripts/app.js              what both of them run
logs/                       what the two halves print (made on start)
```

---

## 9. Data sources & licences

- Movie / TV data and images: **TMDB** (attribution required — "This product uses the TMDB API but is not endorsed or certified by TMDB").
- IMDb ratings: IMDb's official datasets — **personal and non-commercial use only** (set `IMDB_DATASETS=false` to switch off).
- Free music library: Kevin MacLeod (incompetech.com), **CC BY 4.0** — the app adds the required credit to captions.
- News & reviews: headlines and links belong to their outlets; the app groups and links them. Use your own words and your own photos in posts.
- Nothing is posted automatically — every Instagram / Facebook / YouTube post needs your click and a confirmation.
