import { z } from "zod";
import { wonToAokrw } from "@yongi/shared";
import raw from "./fixtures/fares.json";

const FileSchema = z.object({
  seatClasses: z.array(z.object({ id: z.string().min(1), unitWon: z.string().regex(/^(0|[1-9][0-9]*)$/) })),
});

export const FARES: ReadonlyMap<string, bigint> = new Map(
  FileSchema.parse(raw).seatClasses.map((c) => [c.id, wonToAokrw(BigInt(c.unitWon))] as const),
);
