import { NextResponse } from "next/server";
import { prisma, hasDatabase } from "@/lib/prisma";
import { serializeProduct } from "@/lib/serializers";
import { DEMO_SERIALIZED_PRODUCTS } from "@/lib/demo-catalog";
import { isAdmin, isAgent, writeGuard } from "@/lib/agentAuth";
import { slugify } from "@/lib/slug";

export const dynamic = "force-dynamic";

/** Canonical live status is "ACTIVE"; "LIVE" is accepted as an alias. */
const LIVE_STATUS = ["ACTIVE", "LIVE"] as const;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const requested = searchParams.get("status");

  if (!hasDatabase()) {
    // No database configured (preview / fresh checkout): serve the demo
    // catalog so the storefront is browsable. Never used when a DB exists.
    return NextResponse.json(DEMO_SERIALIZED_PRODUCTS, { status: 200 });
  }

  // Public reads stay "live only"; the back-office views (`ALL`, `DRAFT`,
  // `ARCHIVED`) are for `/admin` and the bots. Without the auth check the whole
  // unpublished catalogue would be public at a guessable URL.
  const isLiveView = requested === null || (LIVE_STATUS as readonly string[]).includes(requested);
  if (!isLiveView && !isAdmin(request) && !isAgent(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const products = await prisma.product.findMany({
      where:
        requested === null
          ? { status: { in: [...LIVE_STATUS] } }
          : requested === "ALL"
            ? {}
            : { status: requested },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(products.map(serializeProduct));
  } catch (error) {
    console.error("Error fetching products:", error);
    return NextResponse.json({ error: "Failed to fetch products" }, { status: 500 });
  }
}

function normaliseList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((url): url is string => typeof url === "string" && url.length > 0)
    : [];
}

export async function POST(request: Request) {
  const denied = writeGuard(request);
  if (denied) return denied;

  try {
    const body = await request.json();
    const { name, price } = body ?? {};

    const imageList = normaliseList(body?.images);
    if (typeof body?.image === "string" && body.image.length > 0) {
      imageList.unshift(body.image);
    }
    const images = [...new Set(imageList)];

    if (!name || price === undefined || price === null || price === "") {
      return NextResponse.json({ error: "name and price are required" }, { status: 400 });
    }
    if (images.length === 0) {
      return NextResponse.json({ error: "at least one image URL is required" }, { status: 400 });
    }

    const numericPrice = Number(price);
    if (!Number.isFinite(numericPrice) || numericPrice < 0) {
      return NextResponse.json({ error: "price must be a non-negative number" }, { status: 400 });
    }

    const numericCompare =
      body.compareAtPrice === undefined || body.compareAtPrice === null || body.compareAtPrice === ""
        ? null
        : Number(body.compareAtPrice);
    if (numericCompare !== null && !Number.isFinite(numericCompare)) {
      return NextResponse.json({ error: "compareAtPrice must be a number" }, { status: 400 });
    }

    // Idempotency: the same scraped page (same sourceHash) must never create a
    // second row. This is the constraint that stops 400 duplicate Tabbys.
    if (body.sourceHash) {
      const existing = await prisma.product.findUnique({
        where: { sourceHash: String(body.sourceHash) },
      });
      if (existing) {
        return NextResponse.json(serializeProduct(existing), { status: 200 });
      }
    }

    const slugBase = body.slug ? slugify(String(body.slug)) : slugify(`${name} ${body.sku ?? ""}`);
    let slug = slugBase || "product";
    let n = 2;
    while (await prisma.product.findUnique({ where: { slug } })) {
      slug = `${slugBase}-${n++}`;
    }

    const product = await prisma.product.create({
      data: {
        slug,
        name: String(name),
        price: numericPrice,
        compareAtPrice: numericCompare,
        currency: body.currency || "USD",
        category: body.category || "Bags",
        subcategory: body.subcategory || null,
        gender: body.gender || "Unisex",
        collection: body.collection || null,
        images,
        sku: body.sku ? String(body.sku) : null,
        gtin: body.gtin ? String(body.gtin) : null,
        brand: body.brand ? String(body.brand) : "Coach",
        sourceUrl: body.sourceUrl ? String(body.sourceUrl) : null,
        sourceHash: body.sourceHash ? String(body.sourceHash) : null,
        agentId: body.agentId ? String(body.agentId) : null,
        lastSyncedAt: new Date(),
        inventory: body.inventory !== undefined ? parseInt(String(body.inventory), 10) || 0 : 0,
        isNew: body.isNew === undefined ? true : Boolean(body.isNew),
        isFeatured: Boolean(body.isFeatured),
        // A bot writes DRAFT; a human can post straight to ACTIVE.
        status: body.status ? String(body.status) : "DRAFT",
        description: body.description || null,
      },
    });

    return NextResponse.json(serializeProduct(product), { status: 201 });
  } catch (error) {
    console.error("Error creating product:", error);
    return NextResponse.json({ error: "Failed to create product" }, { status: 500 });
  }
}

/**
 * Bulk publish: `PATCH { ids: [...], status: "ACTIVE" }`.
 * This is the DRAFT → ACTIVE gate, and the only way a scraped row goes live
 * without a human opening /admin.
 */
export async function PATCH(request: Request) {
  const denied = writeGuard(request);
  if (denied) return denied;

  try {
    const body = await request.json();
    const ids: string[] = Array.isArray(body?.ids) ? body.ids.map(String) : [];
    const status = String(body?.status ?? "ACTIVE");

    if (ids.length === 0) {
      return NextResponse.json({ error: "ids[] is required" }, { status: 400 });
    }
    if (!["ACTIVE", "LIVE", "DRAFT", "ARCHIVED"].includes(status)) {
      return NextResponse.json({ error: "unsupported status" }, { status: 400 });
    }

    const result = await prisma.product.updateMany({
      where: { id: { in: ids } },
      data: { status },
    });
    return NextResponse.json({ updated: result.count, status });
  } catch (error) {
    console.error("Error updating products:", error);
    return NextResponse.json({ error: "Failed to update products" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const denied = writeGuard(request);
  if (denied) return denied;

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "id is required" }, { status: 400 });
    }

    await prisma.product.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting product:", error);
    return NextResponse.json({ error: "Failed to delete product" }, { status: 500 });
  }
}
