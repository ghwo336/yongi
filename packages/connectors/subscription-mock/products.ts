import { z } from "zod";
import { wonToAokrw } from "@yongi/shared";
import raw from "./fixtures/products.json";

const FileSchema = z.object({
  products: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      unitWon: z.string().regex(/^(0|[1-9][0-9]*)$/),
      schedule: z.string().min(1),
    }),
  ),
});

export type Product = { id: string; name: string; unitAokrw: bigint; schedule: string };

export const PRODUCTS: readonly Product[] = FileSchema.parse(raw).products.map((p) => ({
  id: p.id,
  name: p.name,
  unitAokrw: wonToAokrw(BigInt(p.unitWon)),
  schedule: p.schedule,
}));

export function findProduct(id: string): Product | undefined {
  return PRODUCTS.find((p) => p.id === id);
}
