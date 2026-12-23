# Meet Assistant

Meeting recording upload korle Gemini summary, decision ar ke kon kaj korbe tar list banay.
User account khule ghonta-r package kine. Recording kaj sesh holei delete hoy. Free user-er summary 24 ghonta por
delete hoy, paid user-er ta thake.

## VPS-e chalano: PM2 (Docker chara)

Lagbe: Node 22+, PM2, PostgreSQL 13+, ffmpeg, nginx. Onno project thakle somossa nai: ei app shudhu
`meetassistant-web` ar `meetassistant-worker` naam-e chole.

```
sudo apt install -y ffmpeg postgresql
sudo -u postgres createuser -P meetassistant          # ekta password dao, sudhu letter ar number
sudo -u postgres createdb -O meetassistant meetassistant

cd /var/www
git clone https://github.com/nrshagor/meet-assistant.git meetassistant && cd meetassistant
cp .env.example .env && nano .env
bash deploy/pm2.sh
pm2 save
```

`.env`-e: `DATABASE_URL` (samner # muche oi password bosao), `APP_SECRET` (`openssl rand -hex 24`), `PORT=3010`,
`APP_URL=https://meetassistant.nrshagor.com`, `GEMINI_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ADMIN_EMAIL`.
`POSTGRES_PASSWORD` PM2-te lage na.

- **Update:** `git pull && bash deploy/pm2.sh`. Notun version na cholle purono-ta nije ferot ashe.
- **`.env` bodlale:** abar `bash deploy/pm2.sh`.
- **Log:** `pm2 logs meetassistant-worker`
- **Server restart-er por nije chalu:** `pm2 startup` age kora thakle ar kichu lagbe na, na thakle oita chalao.
- **Node purono (`node -v` 22-er kom), ar onno project-er oita-i lage:** Node 24 alada folder-e rakho, tarpor deploy-er shomoy shudhu oita dao:
  ```
  sudo mkdir -p /opt/node24 && curl -fsSL https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt | grep -o 'node-v24.*-linux-x64.tar.xz' \
    | xargs -I{} curl -fsSL https://nodejs.org/dist/latest-v24.x/{} | sudo tar xJ -C /opt/node24 --strip-components=1
  PATH=/opt/node24/bin:$PATH bash deploy/pm2.sh
  ```
- **Admin (Google login chara):** `node --env-file=.env run/make-admin.mjs tomar@email.com`
- **Database backup:** `sudo -u postgres pg_dump meetassistant | gzip > meetassistant-$(date +%F).sql.gz`

Domain ar HTTPS-er jonno niche **Reverse proxy > Nginx** dekho, Google login-er jonno **Google login**.

## VPS-e chalano: Docker

Docker ar Docker Compose lagbe. RAM 2 GB hole bhalo.

1. `cp .env.example .env`, tarpor `.env`-e bosao:
   - `GEMINI_API_KEY`: https://aistudio.google.com theke
   - `POSTGRES_PASSWORD` ar `APP_SECRET`: duita alada `openssl rand -hex 24`
   - `APP_URL`: site-er address, jemon `https://meeting.example.com`
2. `docker compose up -d --build` (prothom bar koyek minute lage)
3. Reverse proxy diye domain set koro. App shudhu `127.0.0.1:3000`-e khola thake.

4. `.env`-e `ADMIN_EMAIL` dewa thakle oi email diye Google login korlei admin hobe. Google login na thakle
   site-e account khule nijeke admin banao:
   `docker compose exec worker node make-admin.mjs tomar@email.com`
5. **Admin > Settings**-e bKash/Nagad number ar support contact dao. Number na dile keu kinte parbe na.
   Shekhanei server, marketing ar nijer beton mile **monthly costs** dao, tahole Overview-te asol lav dekhabe.

## Google login

1. https://console.cloud.google.com > **APIs & Services > OAuth consent screen**: External, app-er naam ar email dao, tarpor **Publish app**.
   Publish na korle shudhu test user-ra login korte parbe.
2. **Credentials > Create credentials > OAuth client ID > Web application**
3. **Authorized redirect URIs**-e eta dao (nijer domain diye):
   - `https://meeting.example.com/api/auth/google/callback`
   - nijer PC-te test-er jonno `http://localhost:3000/api/auth/google/callback`
4. Client ID ar secret `.env`-er `GOOGLE_CLIENT_ID` ar `GOOGLE_CLIENT_SECRET`-e bosao, tarpor `docker compose up -d`.

`APP_URL` ar redirect URI-r domain ek hote hobe. Khali rakhle Google button dekhabe na, email login cholbe.
Kono email-e age password account thakle ar pore Google diye dhukle, purono password bondho hoye jay
(email-ta asole kar ta Google proman kore). Account page theke notun password deya jay.

## Reverse proxy

**Caddy** (HTTPS nije nije hoy):

```
meeting.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

**Nginx**: `deploy/nginx.conf`-e domain ar port milao, tarpor:

```
sudo cp deploy/nginx.conf /etc/nginx/sites-available/meetassistant
sudo ln -s /etc/nginx/sites-available/meetassistant /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d meetassistant.nrshagor.com
```

Cloudflare proxy (orange cloud) use korle free plan-e 100 MB-er boro upload atke jay, ar shob user-er IP
Cloudflare-er IP hishebe dekhay. Shei subdomain-e "DNS only" rakho.

Docker update: `docker compose up -d --build`. Log: `docker compose logs -f worker`.

## Taka ar ghonta

- Package kinle ghonta jog hoy, 30 din por sesh. Nije theke renew hoy na. Je ghonta age sesh hobe seta age khoroch hoy.
- User taka pathiye TrxID dey, tumi **Admin > Payments**-e approve korle ghonta jog hoy. Age nijer bKash/Nagad app-e TrxID ar amount milao.
- Meeting-er asol length onujayi shomoy kata jay. Summary na hole shomoy ferot jay.
- Package, dam, coupon, free minute shob admin panel-e bodlano jay. Purono order-e er probhab pore na.
- Paid shomoy sesh howar 30 din por summary-te 7 din-er delete timer shuru hoy.
- Free shomoy bondho (0 minute). Dite chaile **Admin > Settings > Free minutes**.
- Password bhule gele: **Admin > Users > user > Make password reset link**, link-ta user-ke pathao.

## Free theke paid

Google project-e billing on kore `.env`-e `GEMINI_TIER=paid` koro, ar `GEMINI_DAILY_LIMIT` barao.
`GEMINI_TIER` shudhu page-er warning bodlay; asol paid/free thik hoy Google project-er billing diye.

Free tier-e Google audio nijer product improve korte use korte pare ar manush dekhte pare.
Tai customer-er meeting free key diye chalabe na.

## Kivabe kaj kore

- `app/`: page ar upload API. File shorashori disk-e jay.
- `worker/`: ek ekta kore meeting ney, ffmpeg diye choto MP3 banay, Gemini-te pathay, tarpor recording delete kore.
  User transcript chaile summary-r por alada vabe seta banay, tarpor recording delete kore. Transcript shoho Gemini
  khoroch ghontay prai $0.17 (`USD_PER_HOUR`, `lib/billing.ts`). Ekta-i worker chalabe.
- `lib/db.ts`: PostgreSQL table. `expires_at` null thakle summary delete hoy na.
- `lib/billing.ts`: package, coupon, order ar shomoy-er hisab. `lib/auth.ts`: account ar login.
- Meeting shudhu tar malik dekhte pare. Admin panel meeting-er content dekhay na.

Limit gula `.env.example`-e ase.

## Test

`npm test`, `npm run typecheck` ar `npm run test:db` (billing, Docker lage). Puro flow, nokol Gemini diye (key lage na): `bash test/e2e.sh`

## Backup

Account ar payment-er hisab database-e, tai protidin backup nao:
`docker compose exec -T db pg_dump -U meeting meeting | gzip > backup-$(date +%F).sql.gz`
