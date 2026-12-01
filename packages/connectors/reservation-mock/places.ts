import { z } from "zod";
import { wonToAokrw } from "@yongi/shared";
import raw from "./fixtures/places.json";

const FileSchema = z.object({
  places: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      areas: z.array(z.string().min(1)),
      slots: z.array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)),
      depositWon: z.string().regex(/^(0|[1-9][0-9]*)$/),
      confirmBy: z.enum(["online", "call"]),
    }),
  ),
});

export type Place = {
  id: string;
  name: string;
  areas: string[];
  slots: string[];
  depositAokrw: bigint;
  confirmBy: "online" | "call";
};

export const PLACES: readonly Place[] = FileSchema.parse(raw).places.map((p) => ({
  id: p.id,
  name: p.name,
  areas: p.areas,
  slots: p.slots,
  depositAokrw: wonToAokrw(BigInt(p.depositWon)),
  confirmBy: p.confirmBy,
}));

export function findPlace(id: string): Place | undefined {
  return PLACES.find((p) => p.id === id);
}
