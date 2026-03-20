# Deploying to Vercel

## One-time setup

### 1. Install Vercel CLI
```bash
npm i -g vercel
```

### 2. Login
```bash
vercel login
```

### 3. Link project (run from project root)
```bash
vercel link
```

### 4. Set environment variables on Vercel
```bash
vercel env add SUPABASE_DATABASE_URL
vercel env add SESSION_SECRET
vercel env add ADMIN_EMAIL
vercel env add ADMIN_PASSWORD
```
Enter each value when prompted. Set them for **Production**, **Preview**, and **Development**.

### 5. Deploy
```bash
vercel --prod
```

---

## Environment Variables (set in Vercel Dashboard → Settings → Environment Variables)

| Variable | Value |
|---|---|
| `SUPABASE_DATABASE_URL` | `postgresql://postgres:YOUR_PASSWORD@db.avasvqqzmzqmebtzzxbe.supabase.co:5432/postgres` |
| `SESSION_SECRET` | Any random 32+ char string |
| `ADMIN_EMAIL` | `tharcs220@rmkcet.ac.in` |
| `ADMIN_PASSWORD` | `Tharun@2005` |

---

## Architecture: Why no Java?

Vercel is a **serverless** platform — each API route is a stateless function.
Java threads are replaced by **`Promise.all`** parallel batching in Node.js, which is:
- Natively supported on Vercel
- Actually faster (no JVM startup overhead)
- Equivalent to a Java thread pool: 20 LeetCode fetches fire simultaneously

The SSE stream endpoint (`/api/sync/stream`) uses an **async generator** to yield
one batch of 20 results at a time, streaming them to the browser in real time.

---

## How the live leaderboard works

```
Browser                    Vercel                     Supabase          LeetCode
   |                          |                            |                |
   |-- GET /api/sync -------->|-- SELECT top 20 ---------->|                |
   |<-- instant DB data ------|<-- rows -------------------|                |
   |   (page loads fast)      |                            |                |
   |                          |                            |                |
   |-- EventSource /stream -->|                            |                |
   |                          |-- Promise.all(batch 0) ---------------------------->|
   |                          |<-- 20 results ----------------------------------------|
   |                          |-- INSERT/UPDATE ----------->|                |
   |<-- SSE: batch 0 updated--|-- SELECT leaderboard ------>|                |
   |   (leaderboard animates) |<-- updated rows ------------|                |
   |                          |                            |                |
   |                          |-- Promise.all(batch 1) ---------------------------->|
   |<-- SSE: batch 1 updated--|   (background, no wait)    |                |
   |   (more rows animate)    |                            |                |
   |          ...             |          ...               |                |
   |<-- SSE: complete --------|                            |                |
```
