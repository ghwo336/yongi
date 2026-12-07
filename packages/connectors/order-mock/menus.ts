import { z } from "zod";
import { wonToAokrw } from "@yongi/shared";
import raw from "./fixtures/menus.json";

const WonString = z.string().regex(/^(0|[1-9][0-9]*)$/);
const MenuFileSchema = z.object({
  shopName: z.string().min(1),
  menus: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      /** 세는 말 (시안 Confirm "김밥 2줄"). 없으면 "개" */
      unit: z.string().min(1).optional(),
      unitWon: WonString,
      options: z.array(z.object({ id: z.string().min(1), label: z.string().min(1), priceWon: WonString })),
    }),
  ),
});

export type Menu = {
  id: string;
  name: string;
  unit: string;
  unitAokrw: bigint;
  options: { id: string; label: string; priceAokrw: bigint }[];
};

const parsed = MenuFileSchema.parse(raw);
export const SHOP_NAME: string = parsed.shopName;
export const MENUS: readonly Menu[] = parsed.menus.map((m) => ({
  id: m.id,
  name: m.name,
  unit: m.unit ?? "개",
  unitAokrw: wonToAokrw(BigInt(m.unitWon)),
  options: m.options.map((o) => ({ id: o.id, label: o.label, priceAokrw: wonToAokrw(BigInt(o.priceWon)) })),
}));

export function findMenu(id: string): Menu | undefined {
  return MENUS.find((m) => m.id === id);
}
