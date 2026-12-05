import { PrismaClient } from "@prisma/client";
import { NewArrivalSlot } from "./types";

export async function selectNewArrivals(prisma: PrismaClient): Promise<NewArrivalSlot[]> {
  const products = await prisma.product.findMany({
    where: {
      status: "ACTIVE",
      isNew: true,
      inventory: { gt: 0 },
    },
    select: { id: true, name: true, isNew: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 12,
  });

  return products.map((product, index) => ({
    rank: index + 1,
    productId: product.id,
    productName: product.name,
    isNew: product.isNew,
    createdAt: product.createdAt,
  }));
}