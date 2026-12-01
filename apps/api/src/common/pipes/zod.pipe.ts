import type { PipeTransform } from "@nestjs/common";
import { AppError } from "@yongi/shared";
import type { z } from "zod";

/** 요청 본문, 경로, 질의를 shared의 zod 스키마로 파싱한다. 틀리면 VALIDATION(field 포함). 스키마는 경로 정의에서 가져다 쓴다. */
export class ZodPipe<S extends z.ZodType> implements PipeTransform<unknown, z.infer<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.infer<S> {
    const parsed = this.schema.safeParse(value);
    if (parsed.success) return parsed.data as z.infer<S>;
    const first = parsed.error.issues[0];
    const field = first && first.path.length > 0 ? first.path.map(String).join(".") : undefined;
    throw new AppError("VALIDATION", first?.message ?? "입력이 올바르지 않다", field === undefined ? {} : { field });
  }
}
