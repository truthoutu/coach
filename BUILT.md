# COACH 1 — Complete Build Documentation

## Overview
A premium fashion ecommerce storefront built with Next.js 16, React 19, TypeScript, Tailwind CSS v4, Prisma, and Framer Motion. The design language is restrained, editorial, image-driven — inspired by global luxury fashion houses.

**Dev server:** http://localhost:3000

---

## 1. Design System (`src/app/globals.css`)

### Color Tokens (`@theme inline`)
| Token | Value | Usage |
|-------|-------|-------|
| `--color-ink` | `#2e2e2e` | Primary text, backgrounds |
| `--color-ink-soft` | `#4a4a4a` | Secondary text |
| `--color-muted` | `#757575` | Tertiary text, placeholders |
| `--color-hairline` | `#d8d8d8` | Borders, separators |
| `--color-paper` | `#ffffff` | White backgrounds |
| `--color-canvas` | `#f5f5f5` | Light editorial backgrounds |
| `--color-plp` | `#f3f3f3` | Product listing backgrounds |
| `--color-sale` | `#CC0000` | Sale pricing |
| `--color-alert` | `#a8231a` | Errors, destructive actions |
| `--color-onyx` | `#303030` | Charcoal header bar |
| `--color-onyx-deep` | `#000000` | Promo band, "Sign Up" button |
| `--color-shop` | `#efefef` | Homepage sheet ground (pagination strip, product band, category band) |
| `--color-line` | `#dcdcd8` | Footer + consent hairlines |

### Typography Tokens
| Token | Value | Usage |
|-------|-------|-------|
| `--font-sans` | Helvetica Neue stack | UI, navigation, body |
| `--font-serif` | Georgia / Times stack | Editorial headlines, wordmark |
| `--tracking-nav` | `0.12em` | Navigation items |
| `--tracking-label` | `0.16em` | Buttons, labels, eyebrows |

### Border Radius

| Class | Value | Where |
|-------|-------|-------|
| `.brand-tab` | `0` + two 12px concave fillets | Active brand tab, bottom corners |
| `.brand-tab[data-active="true"]` | `8px 8px 0 0` | Active brand tab, top corners |

The brand tab is the one place the system inverts a radius: the white plank meets
the charcoal bar's bottom edge through **negative (concave) corners**. Each
corner is a 12×12 pseudo-element holding a radial gradient centred on the corner
*away* from the tab — the gradient's arc is the fillet. Replacing the older
`box-shadow` hack keeps the arc crisp and antialiased at every scale.

### Full-Bleed Composition

The homepage is one continuous surface, not a stack of framed panels. Two
utilities in `globals.css` enforce that, and every band on `/` opts in.

| Class | Effect | Where |
|-------|--------|-------|
| `.sheet` | `width: 100%`, `max-width: none`, `background: var(--color-shop)` | Hero, product band, category band |
| `.image-tile` | strips plate/border/radius/shadow/margin, `background: transparent` | Every tile `<li>` in both bands |
| `.image-tile--merge` | `mix-blend-mode: multiply` on the image | Opt-in, packshots only (see below) |

Rules that follow from it:

- **One ground.** Hero photo → pagination strip → product band → category band
  all paint `--color-shop`. No container, gutter or page background may
  reintroduce a second colour between them.
- **No gutters.** Grids use `gap: 0` and run edge to edge (`grid-cols-2` →
  `lg:grid-cols-4`), so a photograph always meets its neighbour, never a frame.
- **No plates.** Tile labels sit straight on the ground. A white label plate is
  the single biggest source of "card" boundaries and is never used.
- **Images fill their tile.** `object-cover` on a fixed `aspect-[3/4]` box means
  the photograph occupies 100% of the tile, so it has no visible background of
  its own to clash with the ground.

**On baked-in image backgrounds.** CSS cannot re-key a photograph: if a JPEG/PNG
carries its own backdrop, that backdrop is part of the pixels. There are only
two honest options, and the catalog uses both:

1. **Crop it away** — `object-cover` at a fixed aspect ratio. This is what every
   tile does today; the catalog is environmental/lifestyle photography, so there
   is no flat backdrop to fight.
2. **`.image-tile--merge`** — for a packshot shot on white, `mix-blend-mode:
   multiply` resolves the baked white to the exact sheet colour (verified: a
   white swatch over `#efefef` renders `239,239,239`, while the unblended twin
   renders `255,255,255`). It is opt-in per tile and **must stay that way**:
   multiply can only darken, so it requires a backdrop *lighter* than the ground
   and a darker subject. On a dark or environmental photo it greys the whole
   image instead of revealing the ground. It also must not sit inside an
   ancestor that creates a stacking context (a `fixed`/`z-index`/`isolation`
   wrapper blends against transparency and silently does nothing).

Anything beyond those two — a shot on a colour that is neither transparent nor
lighter than the ground — is an **asset problem**: it needs a transparent
PNG/WebP, a re-shoot on the ground colour, or a different ground. No CSS fixes
it.

---

## 2. Layout Components (`src/components/layout/`)

### AnnouncementBar.tsx
- Pure-black Black Friday promo band (`--color-onyx-deep`), rendered directly
  beneath the dark brand bar so the white COACH tag overlaps its top edge
- Bold serif headline, offer line, two ruled links, uppercase fine print
- Scrolls away with the page

### Navbar.tsx
- **Fixed charcoal bar** (`--color-onyx` `#303030`, **59px**, CSS flexbox):
  `BrandSwitcher` on the left, bag + combined menu/search glyph on the right
- A spacer reserves the bar's height (`59px`); the bar is `fixed`, so it persists
  through scroll
- `< lg` the menu/search glyph opens the navigation drawer (which carries its own
  search row); `≥ lg` the same glyph opens the full search overlay, because the
  category row is already visible
- Mounts the `CartDrawer` and `SearchOverlay` once; both are Framer Motion panels
- **Category row** sits below the promo band and is `sticky top-[59px]`, so it
  pins under the brand bar once the band has scrolled away

### BrandSwitcher.tsx
- COACH / COACH OUTLET as a real tab pair, styled by `.brand-tab` in `globals.css`
- The **active** brand is a white 49px plank with 8px top corners whose bottom
  corners **invert outward** into the bar (concave fillets, 12px, painted by two
  radial-gradient pseudo-elements) — an integrated tab, not a floating button
- The **inactive** brand is transparent with a white logotype (dims to 72% on
  hover); each plank's own padding forms the gap between the two words
- Active state derives from `usePathname()` (`/category/outlet` → outlet tab), so
  switching is a real navigation that survives reloads and deep links
- Type scale 12 → 13 → 16 → 21px (`base`, `420px`, `sm`, `md`), 200ms ease-out
  colour transitions, visible focus ring


### DesktopNav.tsx
- Centred category navigation (10 items, 10.5px tracked uppercase)
- Hover/focus dropdown panels

### MobileMenu.tsx
- Full-screen slide-in drawer
- Search row under the drawer header — closes the drawer and opens `SearchOverlay`,
  so the header's single menu/search icon reaches both surfaces on small screens
- Accordion sub-menus for each category
- Account, wishlist, shopping bag links
- Customer care + policies
- Smooth Framer Motion animation

### SearchOverlay.tsx
- Full-screen overlay (Framer Motion)
- Search input with autofocus
- Escape key to close
- Instant results (client-side fetch to `/api/products`)
- Empty state with browse columns
- Trending + quick category links
- Keyboard accessible

### CartDrawer.tsx
- Slide-in bag panel (Framer Motion, `x: 100% → 0`, 380ms ease-out) opened by the
  header bag icon; backdrop, Escape and the close button all dismiss it
- Line items with thumbnail, quantity stepper and remove control, all driven by
  `CartContext` so the panel and `/cart` never disagree
- Subtotal footer with `Checkout` (`/checkout`) and `View Bag` (`/cart`)
- Empty state: serif "Your bag is empty." + Continue Shopping

### ShoppingBagButton.tsx
- Inline SVG bag (rounded body, handle arching above it) + count inside the body
- Count renders only when the bag is non-empty; `tone="dark"` for the brand bar
- `onOpen` renders a `<button>` that opens the slide-in `CartDrawer`; without it
  the icon stays a plain `Link` to `/cart`
- 150ms ease-out press feedback (`active:scale-95`) plus a hover fade

### LocaleSelector.tsx
- Flag emoji + country code + chevron
- Compact, elegant trigger

### WishlistButton.tsx
- Heart icon (Lucide)
- Toggle selected state (filled heart)
- Persists to localStorage
- Hover feedback

### AccountButton.tsx
- User icon (Lucide)
- Links to account/authentication

### FeedbackTab.tsx
- Fixed vertical black tab on right edge
- "Feedback" label, vertically oriented
- Opens FeedbackForm modal

### Footer.tsx
- Narrow centred newsletter column: boxed email field + black "Sign Up" button
- Persistent consent checkbox and serif consent copy
- Social icon row (inline SVG brand marks) plus email + iMessage support icons
- Two-column uppercase legal/navigation grid
- Centred locale line and non-affiliation trademark statement

---

## 3. Homepage Components (`src/components/home/`)

### Hero.tsx
- Full-bleed carousel (3 slides, 7s autoplay, pauses on hover/focus)
- Centred serif headline near the top, two ruled links beneath it
- Hairline chevrons at mid-height
- Pagination is a **static strip on the sheet**, not an overlay: the photograph
  ends on a clean edge and the ground continues unbroken into the product band
  (an absolutely positioned dot row left a visible seam and hid the image edge)

### HomeProductGrid.tsx
- Full-bleed "Shop Now" band directly beneath the hero
- `grid-cols-2 lg:grid-cols-4`, `gap-0`, no container, no plate — the tiles butt
  straight against each other and labels sit on the ground
- `aspect-[3/4]` + `object-cover` per tile, so each image fills its tile
- Self-fetches `/api/products` (demo catalog when no database is configured)

### CampaignBanner.tsx
- Full-bleed campaign image with top-left headline, copy and ruled link
- Soft top scrim keeps the white type legible

### CategoryStrip.tsx
- "SHOP BY CATEGORY" band on the same sheet, same rules as the product band
- `grid-cols-2 lg:grid-cols-4`, `gap-0`, centred labels on the ground

### ProductCarousel.tsx
- Horizontal scroll-snap carousel
- Left/right navigation arrows
- Edge bleed (products extend beyond container)
- Product cards: 3:4 aspect, hover-image swap, sale pricing, NEW badge

### CampaignGrid.tsx
- Large editorial image blocks
- Split layouts
- Campaign tiles with CTAs

### EditorialSection.tsx
- Fashion/lifestyle storytelling
- Large imagery + generous whitespace
- Serif headline + body + CTA
- Alternating `IMAGE | TEXT` / `TEXT | IMAGE` layouts

### ServiceSection.tsx
- Store locator, customization, product care, gifting, customer service
- Icon grid with labels

### NewsletterBand.tsx
- Clean premium newsletter signup
- Serif headline + email form

### SectionHeading.tsx
- Editorial section title (serif, tracked)

---

## 4. Product Components (`src/components/product/`)

### ProductCard.tsx
- 3:4 aspect ratio image area
- Hover second-image reveal
- Product name (small, restrained)
- Price (sale pricing in `--color-sale`)
- NEW badge (quiet, pill-shaped)
- Wishlist heart toggle
- Desktop quick-add "Add To Bag"
- Clean spacing, no borders/shadows

### ProductSwatches.tsx
- Tiny circular color swatches
- Selected state indicator
- Subtle, aligned

---

## 6. Pages (`src/app/`)

### `(storefront)/` route group
| Route | Type | Description |
|-------|------|-------------|
| `/` | Static | Homepage (Hero carousel, HomeProductGrid, CampaignBanner, CategoryStrip) |
| `/[slug]` | Dynamic | Legal/content pages (terms, privacy, etc.) |
| `/category/[slug]` | Dynamic | Category/product listing page |
| `/product/[id]` | Dynamic | Product detail page |
| `/cart` | Static | Shopping cart page |

### Standalone pages
| Route | Type | Description |
|-------|------|-------------|
| `/checkout` | Static | Premium checkout (simplified header, order summary, billing/delivery forms, payment, place order) |
| `/admin` | Static | Admin dashboard (product management, campaign management, inventory, orders) |
| `/icon.svg` | Static | Favicon |

---

## 7. API Routes (`src/app/api/`)

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/products` | GET | Fetch products (supports `?search=`, `?category=`, `?limit=`) |
| `/api/campaigns` | GET | Fetch campaign/editorial content |
| `/api/orders` | POST | Create new order |
| `/api/newsletter` | POST | Newsletter subscription |
| `/api/feedback` | POST | Feedback form submission |
| `/api/upload` | POST | File upload |

---

## 8. Context & State (`src/context/`)

### CartContext.tsx
- `useCart()` hook
- `addToCart()`, `removeFromCart()`, `updateQuantity()`, `clearCart()`
- `totalItems`, `totalPrice`
- Persists to localStorage (`coach_coke_cart`) — but only **after** the stored
  bag has been read back on mount. The first render always starts from an empty
  array, so writing on every `cart` change would wipe a saved bag before it is
  restored (React re-runs mount effects twice in development, which put the wipe
  between the two reads and emptied the bag on navigation).
- Bag count syncs across components

---

## 9. Library & Utilities (`src/lib/`)

### nav.ts
- `NAV_ITEMS` — Shared navigation model (Women, Men, New, Bags, Shoes, Wallets, Sale, Discover)
- `LOCALES` — Country/currency list (US, GB, CA, AU, FR, DE, AE, NG)
- `SEARCH_QUICK_LINKS` — Quick category links for search overlay
- Wishlist functions: `getWishlist()`, `isWishlisted()`, `toggleWishlist()`, `wishlistCount()`
- `WISHLIST_EVENT` — Custom event name for wishlist updates

### prisma.ts
- `hasDatabase()` — Checks if `DATABASE_URL` is configured
- Prisma client singleton
- Graceful degradation when DB is unavailable


---

## 11. Configuration

### next.config.ts
- Image domains: `images.unsplash.com`, `plus.unsplash.com`
- Turbopack enabled
- React strict mode

### tsconfig.json
- Path alias: `@/*` → `src/*`
- Target: ES2017
- Strict mode enabled

### package.json
| Dependency | Version | Usage |
|------------|---------|-------|
| `next` | 16.3.0 | Framework |
| `react` | 19.2.0 | UI |
| `react-dom` | 19.2.0 | DOM rendering |
| `typescript` | 5.9.3 | Type safety |
| `tailwindcss` | 4.1.12 | Styling |
| `@tailwindcss/postcss` | 4.1.12 | PostCSS plugin |
| `@tailwindcss/node` | 4.1.12 | Node plugin |
| `@prisma/client` | 6.19.3 | Database client |
| `prisma` | 6.19.3 | ORM CLI |
| `framer-motion` | 12.29.0 | Animations |
| `lucide-react` | 0.567.0 | Icons |

---

## 12. Image Assets (`public/`)

| File | Usage |
|------|-------|
| `hero-season-ahead.jpg` | Editorial hero image |
| `hero-tabby-street.png` | Tabby collection hero |
| `shoulder-bags.png` | Category/editorial imagery |

---

## 13. Verification Results

| Check | Result |
|-------|--------|
| `npx next build` | ✅ Compiled in 20.9s, 9/9 static pages |
| `npx tsc --noEmit` | ✅ Zero errors |
| Production server | ✅ Ready in 1.5s |
| `GET /` | ✅ 200 (64KB) |
| `GET /cart` | ✅ 200 |
| `GET /checkout` | ✅ 200 |
| `GET /admin` | ✅ 200 |
| `GET /terms` | ✅ 200 |
| `GET /product/does-not-exist` | ✅ 404 |
| Homepage markers | ✅ All 10 found (COACH, New Arrivals, Just In, Shop, Tabby, Sale, Feedback, Women, Men, Discover) |

---

## 14. Key Design Decisions

1. **No SaaS styling** — No excessive rounded cards, shadows, gradients, glassmorphism
2. **Restrained palette** — White, near-white, black, near-black, with subtle grays
3. **Typography hierarchy** — Serif for editorial/wordmark, sans-serif for UI
4. **Hairline borders** — Used sparingly for separators, form fields, selected states
5. **Rectangular buttons** — Primary (black), Outline (hairline), no pills
6. **Generous whitespace** — Large vertical breathing room between sections
7. **Image-first** — Large product images, 3:4 aspect ratio, no distortion
8. **Data-driven** — No hardcoded products, counts, prices, or categories
9. **Graceful degradation** — Works without a database (API routes return `[]`)
10. **Accessibility** — Semantic HTML, keyboard nav, focus states, aria labels, reduced motion support

---

## 15. To Go Live

1. Create `.env` with your real `DATABASE_URL`
2. Run `npx prisma migrate deploy` — applies the agent migration (`20261205000000_agents`) that adds the full bot layer and missing `Product` columns. Previously this step was blocked because tables didn't exist in Neon.
3. Run `npx prisma db seed` to seed sample data
4. Run `npm run build && npm start` for production

### money.ts
- `formatMoney()` — Formats prices with currency symbol
- `formatPriceRange()` — Formats price ranges

### serializers.ts
- `serializeProduct()` — Converts Prisma product to JSON-safe object
- `serializeProducts()` — Batch serialization

---

## 10. Database Schema (`prisma/schema.prisma`)

### Models
| Model | Description |
|-------|-------------|
| `Product` | id, name, slug, description, price, salePrice, images (JSON), colors (JSON), sizes (JSON), category, tags (JSON), inventory, isNew, isFeatured, isSoldOut, isBestseller, isAlmostGone, createdAt, updatedAt |
| `Campaign` | id, title, slug, description, image, ctaLabel, ctaHref, isActive, sortOrder, createdAt |
| `Order` | id, email, firstName, lastName, address, city, zip, country, phone, items (JSON), subtotal, shipping, total, status, createdAt |
| `Newsletter` | id, email, subscribedAt |
| `Feedback` | id, email, message, createdAt |


### ProductDetailClient.tsx
- Large image gallery + vertical thumbnails
- Breadcrumbs (Home / Bags / Product Name) — the single canonical trail, placed
  above the gallery and marked `data-pdp-breadcrumbs`; the last crumb carries
  `aria-current="page"` and truncates with an ellipsis only when it would
  otherwise wrap (there is no second/footer breadcrumb strip)
- Product title (serif)
- Rating row + review count
- Price (sale pricing)
- Color selector with swatches
- Quantity selector
- Add to Bag + Buy Now buttons (`data-pdp-add` wraps the in-page controls)
- Accordions: Shipping & Returns, Product Details, Measurements, Materials, Strap, Features, Editor's Notes
- Editorial `IMAGE | TEXT` / `TEXT | IMAGE` blocks
- Related products carousel
- JSON-LD structured product data
- Scroll chrome: `StickyProductHeader` (`data-pdp-header`) and
  `FixedPurchaseBar` (`data-pdp-bar`) stay mounted for the slide transition but
  are `inert` + `aria-hidden` while off-screen, so they are unreachable by
  keyboard and assistive tech until they appear

---

## 5. Category Components (`src/components/category/`)

### CategoryGrid.tsx
- Editorial category header + breadcrumbs
- "View All · N Products" count (from database)
- Pill filters: Color, Material, Price, Category
- Filter popovers with apply/clear/done
- Sort dropdown: Best Matches, Newest, Price Low-High, Price High-Low
- Mixed product + editorial grid tiles
- Load More pagination
- Empty state
- Responsive: 4-col desktop → 2-col mobile

### EditorialGridTile.tsx
- Image + eyebrow + headline + description + CTA
- Configurable grid span
- Belongs visually to the product grid

- Newsletter signup

### NewsletterForm.tsx
- Email input + submit button
- Posts to `/api/newsletter`
- Success/error states

### FloatingChat.tsx
- Fixed chat button (bottom-right)
- Chat widget interface

### SecurityGuard.tsx
- Security monitoring component

| Token | Value | Usage |
|-------|-------|-------|
| `--radius-pill` | `999px` | Filter pills, swatch rings |

### CSS Helper Classes
- `.font-serif` — Serif font family
- `.text-label` — 11px tracked uppercase label
- `.headline-serif` — Editorial serif headline
- `.wordmark` — COACH wordmark (serif, uppercase, tracked)
- `.link-underline` — Animated underline on hover
- `.btn-primary` — Rectangular black button, white text
- `.btn-outline` — Hairline outline button
- `.hide-scrollbar` — Hide scrollbar but keep scroll
- `.rounded-pill` — Pill-shaped container

### Accessibility
- `:focus-visible` — 2px black outline with 2px offset
- `::selection` — Black background, white text
- `prefers-reduced-motion` — Disables all transitions/animations
