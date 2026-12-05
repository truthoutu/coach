# 🧪 Proxy Testing Strategy - Free First, Spend Last

**DO NOT spend money on proxies until you've exhausted all free options.**

---

## 🎯 Goal: Distinguish Between Two Failure Modes

### Mode 1: BLOCKED (needs proxy)
- ❌ 403 Forbidden on most/all requests
- ❌ 429 Too Many Requests on nearly every page
- ❌ Cloudflare/Akamai challenge HTML instead of product page
- ❌ `extract failed` on 100% of jobs
- ❌ Coach.com actively blocking your IP

### Mode 2: JUST SLOW (needs tuning, NOT proxy)
- ✅ Pages load successfully
- ⚠️ Some take 6-10 seconds
- ⚠️ A few fail (maybe 2-3 out of 15)
- ✅ Most products extract correctly

**Only Mode 1 justifies spending money on proxies.**

---

## 🧪 Test 1: Your Own Connection (FREE - Start Here)

### Why Test This First?

**Nigerian residential/mobile IPs are EXACTLY what Akamai trusts.**

- Akamai sees: "Normal consumer browsing from Lagos"
- Not flagged as datacenter/cloud IP
- Not on shared proxy lists
- Natural ISP rotation as your IP changes

**This is better than most paid datacenter proxies!**

### A. Configure Safe Limits

Edit `workers/.env`:

```env
# Conservative limits for testing
SCRAPE_MAX_PER_RUN=15
SCRAPE_DELAY_MS=6000
SCRAPE_CONCURRENCY=1
HEADLESS=1
PROXY_URL=  # Leave blank - test direct first
```

### B. Run Scout Locally

```powershell
cd e:\coach-main\coach-main\workers

# Make sure Playwright is installed
npx playwright install chromium

# Run scout
npm run scout
```

### C. Expected Timeline

- **15 products**: ~2-3 minutes total
- **6 seconds between requests**: polite and safe
- **Single concurrent request**: mimics human browsing

### D. Watch the Logs

```
[scout] INFO discovered 15 URLs
[scout] INFO queued 15 entries
[scout] INFO created: 15, skipped: 0
```

✅ **If this works** (12+ out of 15 succeed):
- **YOU DON'T NEED A PROXY!**
- Your home connection is perfect
- Skip to "Hybrid Deployment Strategy" below

❌ **If you see Mode 1 failures** (blocked):
- Move to Test 2 (free datacenter proxies)

⚠️ **If you see Mode 2 failures** (just slow):
- Increase `SCRAPE_DELAY_MS` to 7000-8000
- Keep testing on your own connection
- Don't waste money on proxies

### E. Test Writer Too

```powershell
npm run writer
```

Watch for:
- ✅ Products extracting successfully
- ✅ Images downloading
- ✅ DRAFT products created

**If both Scout + Writer work on your home connection → You're DONE testing! No proxy needed!**

---

## 🧪 Test 2: Webshare Free Plan (FREE - If Test 1 Failed)

### Why This One?

- **Free 10 datacenter proxies**
- **No credit card required**
- **Quick test** to see if datacenter IPs work at all
- **If this fails**, you know you need residential (more expensive)

### A. Sign Up

1. Go to: https://www.webshare.io/
2. Sign up for free account
3. Get 10 datacenter proxy endpoints

### B. Get Proxy URL

Dashboard → Proxy → Download → Copy one proxy line:

```
username:password@proxy.webshare.io:1234
```

### C. Configure

Edit `workers/.env`:

```env
PROXY_URL=http://username:password@proxy.webshare.io:1234
SCRAPE_MAX_PER_RUN=15
SCRAPE_DELAY_MS=6000
SCRAPE_CONCURRENCY=1
```

### D. Run Scout Again

```powershell
npm run scout
```

### E. Results Analysis

✅ **If 12+ of 15 succeed**:
- Datacenter proxies work for coach.com!
- You can use cheap datacenter proxies ($5-10/month for 100+ IPs)
- Skip residential proxies (expensive)

❌ **If still getting 403/429**:
- Coach.com blocks datacenter IPs
- You need residential proxies (more expensive)
- Move to Test 3

---

## 🧪 Test 3: Residential Proxy (PAID - Only If Tests 1 & 2 Failed)

### ⚠️ WARNING: Only Do This If:

1. ❌ Your home connection blocked (Test 1 failed with Mode 1)
2. ❌ Webshare datacenter blocked (Test 2 failed with 403s)
3. ✅ You confirmed it's BLOCKING, not just SLOW

### Residential Proxy Providers (with Free Trials)

| Provider | Free Trial | Price After | Sticky Sessions | Quality |
|----------|------------|-------------|-----------------|---------|
| **Bright Data** | 7 days, $5 credit | $500/month minimum | ✅ Yes | ⭐⭐⭐⭐⭐ |
| **Oxylabs** | 7 days, $1 trial | $300/month | ✅ Yes | ⭐⭐⭐⭐⭐ |
| **Smartproxy** | 3 days, $7 trial | $75/month (5GB) | ✅ Yes | ⭐⭐⭐⭐ |
| **Decodo** | 14 days free | $49/month (2GB) | ✅ Yes | ⭐⭐⭐ |

### Critical Configuration

**ALWAYS use sticky sessions (10 minutes):**

This ensures a single product page + all its sub-requests (images, CSS, JS) come from **one IP**, so Akamai doesn't see "IP hopping" which triggers blocks.

Example URL format:
```
http://username-session-abc123:password@proxy.com:12345
```

Where `session-abc123` is a sticky session ID.

### Test With Trial First

```env
PROXY_URL=http://username-session-abc123:password@residential-proxy.com:12345
SCRAPE_MAX_PER_RUN=15
SCRAPE_DELAY_MS=6000
```

```powershell
npm run scout
```

✅ **If 15 of 15 succeed**: Residential works, buy smallest plan  
❌ **If still blocked**: Coach.com is using advanced fingerprinting

---

## 🚨 Hard Rule: DO NOT SPEND ₦5,000+ Before Local Test

**If your home connection gets 12 of 15 pages successfully:**
- ✅ You don't need ANY proxy
- ✅ Save your money
- ✅ Use hybrid deployment (see below)

**Spending money on proxies when your own IP works is wasteful.**

---

## 🏗️ Deployment Strategies Based on Test Results

### Strategy A: Home Connection Works (Test 1 Passed)

**Cost: ₦0 (FREE!)**

**Setup:**
1. Run **Scout bot** on your Windows PC (cron via Task Scheduler)
2. Run **other 5 bots** on GitHub Actions (free tier: 2000 minutes/month)
3. Shared Postgres on Neon

**Architecture:**
```
Your PC (Nigeria) → Scout → ScrapeQueue (Neon)
                              ↓
GitHub Actions → Writer/pSEO/Indexer/Merchant/Closer → Products (Neon)
```

**Advantages:**
- ✅ FREE (zero cost)
- ✅ Your Nigerian IP trusted by Akamai
- ✅ GitHub Actions has 2000 free minutes/month
- ✅ No proxy costs
- ✅ Scout runs 24/7 on your PC

**Setup Scout Cron on Windows:**

```powershell
# Create scheduled task
$action = New-ScheduledTaskAction -Execute "node" -Argument "e:\coach-main\coach-main\workers\dist\bots\scout.js" -WorkingDirectory "e:\coach-main\coach-main\workers"
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 20)
Register-ScheduledTask -TaskName "CoachScout" -Action $action -Trigger $trigger
```

**Setup Other Bots on GitHub Actions:**

Create `.github/workflows/bots.yml`:

```yaml
name: Coach Bots
on:
  schedule:
    - cron: '*/5 * * * *'   # Writer every 5 min
    - cron: '15 3 * * *'    # pSEO daily at 3:15 AM
    - cron: '40 * * * *'    # Indexer hourly
    - cron: '0 */6 * * *'   # Merchant every 6h
    - cron: '10 * * * *'    # Closer hourly

jobs:
  writer:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
      - run: cd workers && npm ci && npm run writer
    env:
      DATABASE_URL: ${{ secrets.DATABASE_URL }}
      AGENT_API_KEY: ${{ secrets.AGENT_API_KEY }}
      CLOUDINARY_API_KEY: ${{ secrets.CLOUDINARY_API_KEY }}
      CLOUDINARY_API_SECRET: ${{ secrets.CLOUDINARY_API_SECRET }}
```

---

### Strategy B: Datacenter Proxy Works (Test 2 Passed)

**Cost: $5-10/month**

**Use:**
- Webshare Pro: $5/month for 100 datacenter proxies
- Or IPRoyal: $7/month for 50 proxies

**Deploy to:**
- Fly.io free tier (1GB RAM VM)
- Or GitHub Actions (all 6 bots)

**Set in .env:**
```env
PROXY_URL=http://username:password@datacenter-proxy.com:1234
```

---

### Strategy C: Residential Proxy Required (Tests 1 & 2 Failed)

**Cost: $50-75/month minimum**

**Use:**
- Smartproxy: $75/month (5GB residential)
- Or Decodo: $49/month (2GB residential)

**Deploy to:**
- Fly.io (needs 1GB RAM for Playwright)

**Set in .env:**
```env
PROXY_URL=http://username-session-sticky:password@residential.com:12345
```

---

## 📊 Cost Comparison Summary

| Strategy | Proxy Cost | Hosting Cost | Total/Month | Speed | Reliability |
|----------|------------|--------------|-------------|-------|-------------|
| **A: Home Connection** | ₦0 | ₦0 (GitHub Actions free) | **₦0** | ⭐⭐⭐⭐ | ⭐⭐⭐⭐⭐ |
| **B: Datacenter Proxy** | $5-10 | $0 (Fly.io free) | **$5-10** | ⭐⭐⭐⭐⭐ | ⭐⭐⭐⭐ |
| **C: Residential Proxy** | $50-75 | $0 (Fly.io free) | **$50-75** | ⭐⭐⭐⭐ | ⭐⭐⭐⭐⭐ |

**Start with Strategy A. Only move down if you MUST.**

---

## 🧪 Testing Checklist

### Before Spending Any Money:

- [ ] Run Test 1 (home connection) with 15 products
- [ ] Check logs: Mode 1 (blocked) vs Mode 2 (slow)?
- [ ] If slow, increase delay to 7000ms and retry
- [ ] If 12+ succeed, STOP - use Strategy A (free)

### Only If Test 1 Failed:

- [ ] Sign up for Webshare free (no credit card)
- [ ] Run Test 2 with datacenter proxy
- [ ] If 12+ succeed, use Strategy B ($5-10/month)

### Only If Tests 1 & 2 Failed:

- [ ] Sign up for residential proxy FREE TRIAL
- [ ] Configure sticky sessions (10 min)
- [ ] Run Test 3 with residential proxy
- [ ] If works, buy smallest plan available

---

## 🎓 Learning From Results

### Your Home Connection Probably Works Because:

1. **Nigerian IPs are trusted** by Akamai
2. **Not on datacenter blacklists** (AWS, Azure, etc.)
3. **Natural ISP behavior** (dynamic IP, mobile, residential)
4. **Low volume from your IP** (not shared with 1000 scrapers)

### Datacenter Proxies Might Fail Because:

1. **Akamai blocks datacenter IP ranges** (AWS, DigitalOcean, etc.)
2. **Shared IPs** used by many scrapers
3. **ASN flagged** (Autonomous System Number)

### Residential Proxies Work Because:

1. **Real home/mobile IPs** from ISPs
2. **Rotating through millions of IPs**
3. **Looks like normal consumer traffic**

---

## 🚀 Recommended Path

### Day 1: Test Home Connection (15 minutes)
```powershell
cd e:\coach-main\coach-main\workers
# Edit .env: SCRAPE_MAX_PER_RUN=15, SCRAPE_DELAY_MS=6000, PROXY_URL=
npm run scout
npm run writer
```

**If this works → DONE! Use Strategy A (free).**

### Day 2: Only If Blocked - Test Webshare Free (30 minutes)
```powershell
# Sign up Webshare (no card)
# Edit .env: PROXY_URL=http://user:pass@proxy.webshare.io:1234
npm run scout
```

**If this works → Use Strategy B ($5-10/month).**

### Day 3: Only If Still Blocked - Test Residential Trial (30 minutes)
```powershell
# Sign up for 7-day free trial
# Edit .env: PROXY_URL with sticky session
npm run scout
```

**If this works → Buy smallest residential plan ($50+/month).**

---

## ✅ Success Criteria

After testing, you should know:

1. ✅ Can my home connection scrape coach.com? (yes/no)
2. ✅ Do I need datacenter proxies? (yes/no)
3. ✅ Do I need residential proxies? (yes/no)
4. ✅ What's my monthly cost? (₦0, $5-10, or $50+)
5. ✅ Which deployment strategy? (A, B, or C)

**Don't deploy to Fly.io until you know your proxy strategy!**

---

## 📞 Quick Decision Tree

```
Run Test 1 (home connection, 15 products)
  ↓
  12+ succeed?
    YES → Strategy A (FREE) ✅
    NO → Is it Mode 1 (blocked) or Mode 2 (slow)?
      ↓
      Slow → Increase delay to 7000ms, retry
      Blocked → Run Test 2 (Webshare free)
        ↓
        12+ succeed?
          YES → Strategy B ($5-10/month) ✅
          NO → Run Test 3 (Residential trial)
            ↓
            Works?
              YES → Strategy C ($50+/month) ✅
              NO → Coach.com using advanced fingerprinting 😱
```

---

**Start testing now. Report results before spending any money.** 🧪
