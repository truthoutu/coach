# 🚀 Deployment Guide

## Critical: Database Seeding Required

Your Vercel deployment is live but the database is **empty**. You need to seed it with initial products and campaigns.

## ✅ What's Already Done

- ✅ GitHub repository connected to Vercel
- ✅ Environment variables set in Vercel
- ✅ WhatsApp number configured: https://wa.me/15058006451
- ✅ Bitcoin address configured: bc1qjs86eudh7t00de2f9e94zy6p8pcznjhyqqh3w8
- ✅ Database schema deployed
- ⚠️ **Database is EMPTY** - needs seeding

## 🔴 What Needs to Be Done

### Option 1: Seed via Vercel CLI (Recommended)

1. **Install Vercel CLI** (if not already installed)
```bash
npm install -g vercel
```

2. **Login to Vercel**
```bash
vercel login
```

3. **Link your project**
```bash
vercel link
```

4. **Pull environment variables**
```bash
vercel env pull .env.production.local
```

5. **Run the seed script**
```bash
npm run db:seed
```

This will populate your database with:
- 4 initial products (Tabby Shoulder Bag, Willow Saddle Bag, Soft Tabby Hobo, Studio Shoulder Bag)
- 2 initial campaigns (Shoulder Bags, New Shoes)

### Option 2: Seed via Admin Panel

1. Visit your deployed site at: `https://your-vercel-domain.vercel.app/admin`
2. Manually add products and campaigns through the admin interface
3. Upload images using Cloudinary integration

### Option 3: Seed via Direct Database Connection

If you have access to the Neon dashboard:

1. Go to your Neon console
2. Open the SQL Editor
3. Run the following queries:

```sql
-- Insert Products
INSERT INTO "Product" (id, name, price, image, category, "isNew", description, "createdAt", "updatedAt")
VALUES 
  (gen_random_uuid(), 'Tabby Shoulder Bag 26', '$450.00', 'https://images.unsplash.com/photo-1584916201218-f4242ceb4809?q=80&w=1915&auto=format&fit=crop', 'Handbags', true, 'A modern take on an archival 1970s Coach design, the structured Tabby shoulder bag is crafted of polished pebble leather.', NOW(), NOW()),
  (gen_random_uuid(), 'Willow Saddle Bag', '$395.00', 'https://images.unsplash.com/photo-1591561954557-26941169b49e?q=80&w=1974&auto=format&fit=crop', 'Handbags', false, 'Not too big, not too small, Willow is the perfect carry-it-all tote with space for all of your daily essentials.', NOW(), NOW()),
  (gen_random_uuid(), 'Soft Tabby Hobo', '$495.00', 'https://images.unsplash.com/photo-1590874103328-eac38a683ce7?q=80&w=1938&auto=format&fit=crop', 'Handbags', true, 'The Soft Tabby reimagines our structured take on an archival 1970s Coach design with a relaxed feel.', NOW(), NOW()),
  (gen_random_uuid(), 'Studio Shoulder Bag', '$450.00', 'https://images.unsplash.com/photo-1548036328-c9fa89d128fa?q=80&w=2069&auto=format&fit=crop', 'Handbags', false, 'A timeless style featuring our Signature push-lock closure, the Studio bag is crafted of smooth glove-tanned leather.', NOW(), NOW());

-- Insert Campaigns
INSERT INTO "Campaign" (id, title, subtitle, image, link, "isFeatured", "displayOrder", "createdAt", "updatedAt")
VALUES 
  (gen_random_uuid(), 'Shoulder Bags', 'Iconic silhouettes built for daily luxury', '/shoulder-bags.png', '#', true, 1, NOW(), NOW()),
  (gen_random_uuid(), 'New Shoes', 'Step into modern elegance', 'https://images.unsplash.com/photo-1549298916-b41d501d3772?q=80&w=2012&auto=format&fit=crop', '#', false, 2, NOW(), NOW());
```

## 🔍 Verification

After seeding, verify everything is working:

1. **Check Products API**
   - Visit: `https://your-vercel-domain.vercel.app/api/products`
   - Should return JSON array with 4 products

2. **Check Campaigns API**
   - Visit: `https://your-vercel-domain.vercel.app/api/campaigns`
   - Should return JSON array with 2 campaigns

3. **Check Homepage**
   - Visit: `https://your-vercel-domain.vercel.app/`
   - Should see products and campaign banners

4. **Test Live Chat (Tawk.to)**
   - Global Tawk widget should load in the bottom corner (position/style controlled in the Tawk dashboard)
   - Official owner credentials are baked in (property `6aa17322094d073447a182b4`, widget `1k23ajhur`); no env setup required
   - Footer WhatsApp support link still opens wa.me/15058006451

5. **Test Checkout**
   - Add items to cart
   - Go to checkout
   - Select Bitcoin payment
   - Should see address: `bc1qjs86eudh7t00de2f9e94zy6p8pcznjhyqqh3w8`

## 🐛 Troubleshooting

### "Can't reach database server"
- Your local machine might not have access to the Neon database
- Use Option 1 (Vercel CLI) to seed from Vercel's environment
- Or use Option 3 (Direct SQL) from Neon dashboard

### "Prisma Client not found"
```bash
npm run postinstall
```

### Environment variables not loading
```bash
vercel env pull
```

### Three different credentials — they are not interchangeable

Almost every "the password stopped working" report is one of these names being
confused with another. Only the first one unlocks `/admin`:

| Variable | Header | Who uses it | Unlocks |
| --- | --- | --- | --- |
| `STORE_ADMIN_PASSWORD` | `Authorization: Basic admin:<value>` | the human dashboard at `/admin` | `/admin`, `/admin/agents`, and every `/api/admin/*` route |
| `ADMIN_PASSWORD` | same as above | accepted **alias** for the dashboard | same routes — used only when `STORE_ADMIN_PASSWORD` is empty |
| `AGENT_API_KEY` | `x-agent-key: <value>` | the six bots in `workers/` | catalogue writes (`/api/products`, `/api/upload`, …) |
| `ADMIN_API_KEY` | `x-admin-key: <value>` | endpoints called by hand | whatever sits behind `adminGuard()` |

The alias exists because a value saved under a name nothing reads is
indistinguishable from no value at all — that failure is invisible from outside
and cost real debugging time here. `src/lib/adminAuth.ts` resolves the password
for **both** gates (`src/proxy.ts` for pages, `src/lib/agentAuth.ts` for route
handlers), so the two can never disagree: `STORE_ADMIN_PASSWORD` wins if it has
a value, otherwise `ADMIN_PASSWORD` is used. Set `STORE_ADMIN_PASSWORD` as the
canonical name; the alias is a safety net, not a second password.

The username in the Basic header is always `admin` and cannot be configured.

### What to set in Vercel, exactly

Vercel → the project connected to the `truthoutu/coach` repo → **Settings →
Environment Variables**:

| Name | Value | Environments |
| --- | --- | --- |
| `STORE_ADMIN_PASSWORD` | your password, e.g. `r_G9zlJcc2ZcB519HrfaaElc` | **Production** (tick Preview too if you want it there) |

Generate a value with `node -e "console.log(require('crypto').randomBytes(18).toString('base64url'))"`.
Paste it with **no surrounding quotes and no trailing newline**. Save, then
**Deployments → ⋯ → Redeploy** and untick *Use existing build cache* — a new
deployment is the only thing that picks up the change.

Then sign in at `https://www.worldcoach.online/admin`: username `admin`,
password exactly what you pasted.

### "Administrator sign-in required" on `/admin`

The username is **always `admin`** (hard-coded contract of the dashboard); the
password comes from `STORE_ADMIN_PASSWORD`, or from `ADMIN_PASSWORD` when the
first is empty. Two different faults look similar, so read the response the
server gives you:

| Status | Body | Meaning | Fix |
| --- | --- | --- | --- |
| `503` | `Administrator sign-in is not configured…STORE_ADMIN_PASSWORD and ADMIN_PASSWORD are empty` | Neither variable reached this deployment. **No password can work.** | Set one in Vercel for the **Production** environment, then **redeploy** |
| `401` | `Administrator sign-in required.` | A password *is* configured, but it does not match what was sent | Re-check the value (see below) |

When the `503` fires the server also writes one line to the Vercel runtime log —
names only, never values — so the deployment states what it actually received:

```
[admin-auth] sign-in blocked, no password configured. STORE_ADMIN_PASSWORD=missing ADMIN_PASSWORD=missing AGENT_API_KEY=set ADMIN_API_KEY=missing
```

Read that line in **Vercel → your project → Logs** while loading `/admin`. Trimming
the name you see `set` to the one you just created in the dashboard is the fastest
way to prove scope, spelling, or "saved but never redeployed".

Check from a terminal — the status code is the diagnosis:

```bash
curl -s -o /dev/null -w '%{http_code}\n' -u admin:YOUR_PASSWORD https://www.worldcoach.online/admin
```

Why a correct-looking password still returns `401`:

- **Environment scope.** Vercel scopes variables per environment. A value saved for
  *Preview*/*Development* is invisible to the production deployment.
- **No redeploy.** Next.js reads `process.env` at runtime, but Vercel injects the
  environment into a *deployment*; editing a variable changes nothing until a new
  deployment is created. A restart is not enough, and a redeploy that reuses the
  build cache may reuse the old snapshot — redeploy **without** cache.
- **Invisible whitespace or quotes.** A trailing newline or a value pasted as
  `"secret"` becomes part of the password. The app trims leading/trailing
  whitespace, but internal spaces and wrapping quote characters still count.
- **Cached older credentials.** Browsers remember Basic credentials per origin and
  retry them without prompting. After changing the password, open a private window
  or clear the site's saved sign-in.
- **Non-ASCII characters.** Basic auth encodes bytes; an emoji or smart quote pasted
  on one side only will never match. Prefer `A–Z a–z 0–9 - _` for this secret:
  ```bash
  node -e "console.log(require('crypto').randomBytes(18).toString('base64url'))"
  ```

`AGENT_API_KEY` is a separate credential for the bots (`x-agent-key` header) and does
not unlock `/admin`.

### Database schema out of sync
```bash
npx prisma db push
```

## 📊 Current Configuration

### Vercel Environment Variables (Already Set)
- ✅ `DATABASE_URL`
- ✅ `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` = "ol5yhqvr"
- ✅ `NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET` = (configured)

### Contact Information (Already Configured)
- ✅ WhatsApp: https://wa.me/15058006451
- ✅ Bitcoin: bc1qjs86eudh7t00de2f9e94zy6p8pcznjhyqqh3w8

## 🎯 Next Steps

1. **Seed the database** using one of the options above
2. **Test the site** to ensure products and campaigns are showing
3. **Add more products** via the admin panel at `/admin`
4. **Customize content** as needed

## 📞 Need Help?

If you encounter any issues:
1. Check Vercel deployment logs
2. Check Neon database logs
3. Verify all environment variables are set correctly in Vercel
4. Contact support via WhatsApp: https://wa.me/15058006451
