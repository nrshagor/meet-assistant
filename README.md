# Meet Assistant

Meeting recording upload korle Gemini summary, decision ar ke kon kaj korbe tar list banay.
Recording kaj sesh holei delete hoy. Summary 24 ghonta por auto delete hoy.

## VPS-e chalano

Docker ar Docker Compose lagbe. RAM 2 GB hole bhalo.

1. `cp .env.example .env`, tarpor `.env`-e bosao:
   - `GEMINI_API_KEY`: https://aistudio.google.com theke
   - `POSTGRES_PASSWORD` ar `APP_SECRET`: duita alada `openssl rand -hex 24`
2. `docker compose up -d --build` (prothom bar koyek minute lage)
3. Reverse proxy diye domain set koro. App shudhu `127.0.0.1:3000`-e khola thake.

**Caddy** (HTTPS nije nije hoy):

```
meeting.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

**Nginx** (HTTPS-er jonno certbot alada lagbe):

```
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    client_max_body_size 500m;
    proxy_request_buffering off;
    proxy_read_timeout 600s;
}
```

Cloudflare proxy (orange cloud) use korle free plan-e 100 MB-er boro upload atke jay, ar shob user-er IP
Cloudflare-er IP hishebe dekhay. Shei subdomain-e "DNS only" rakho.

Update: `docker compose up -d --build`. Log: `docker compose logs -f worker`.

## Free theke paid

Google project-e billing on kore `.env`-e `GEMINI_TIER=paid` koro, ar `GEMINI_DAILY_LIMIT` barao.
`GEMINI_TIER` shudhu page-er warning bodlay; asol paid/free thik hoy Google project-er billing diye.

Free tier-e Google audio nijer product improve korte use korte pare ar manush dekhte pare.
Tai customer-er meeting free key diye chalabe na.

## Kivabe kaj kore

- `app/`: page ar upload API. File shorashori disk-e jay.
- `worker/`: ek ekta kore meeting ney, ffmpeg diye choto MP3 banay, Gemini-te pathay, tarpor recording delete kore. Ekta-i worker chalabe.
- `lib/db.ts`: PostgreSQL table. `expires_at` null thakle summary delete hoy na; paid plan-er history eta diye hobe.
- Meeting-er link-tai chabi: jar kache link ase she summary dekhte ar delete korte parbe. Login ekhono nai.

Limit gula `.env.example`-e ase.

## Test

`npm test` ar `npm run typecheck`. Puro flow, nokol Gemini diye (key lage na): `bash test/e2e.sh`
