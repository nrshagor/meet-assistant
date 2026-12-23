# Meet Assistant

Meeting recording upload korle Gemini summary, decision ar ke kon kaj korbe tar list banay.
User account khule ghonta-r package kine. Recording kaj sesh holei delete hoy. Free user-er summary 24 ghonta por
delete hoy, paid user-er ta thake.

## VPS-e chalano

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

Update: `docker compose up -d --build`. Log: `docker compose logs -f worker`.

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
