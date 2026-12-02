import { Injectable } from "@nestjs/common";
import { AppError } from "@yongi/shared";
import { z } from "zod";
import type { LlmToolDef } from "../llm/llm-provider";
import { isAllowedTool } from "./tool-names";
import type { AgentTool } from "./tool";

/**
 * 도구 등록부. 모듈이 도구를 등록하고 agent 루프가 이름으로 찾는다.
 * 허용 목록(`tool-names.ts`) 밖 이름은 등록 자체가 안 된다 (agent-runtime.md "이 목록 밖 도구는 없다"). 이름이 겹쳐도 안 된다.
 */
@Injectable()
export class AgentToolRegistry {
  private readonly tools = new Map<string, AgentTool>();

  register(tool: AgentTool): void {
    if (!isAllowedTool(tool.name)) throw new AppError("INTERNAL", "허용 목록에 없는 도구는 등록할 수 없다: " + tool.name);
    if (this.tools.has(tool.name)) throw new AppError("INTERNAL", "이미 등록된 도구: " + tool.name);
    this.tools.set(tool.name, tool);
  }

  /** 모델이 부른 이름으로 찾는다. 허용 목록 밖이거나 등록 안 된 이름은 undefined (루프가 거절한다). */
  get(name: string): AgentTool | undefined {
    return isAllowedTool(name) ? this.tools.get(name) : undefined;
  }

  names(): string[] {
    return [...this.tools.keys()];
  }

  /** 모델에 알려 주는 도구 목록 (입력 스키마는 zod에서 만든 JSON Schema). */
  defs(allowed?: ReadonlySet<string>): LlmToolDef[] {
    return [...this.tools.values()].filter((t) => allowed === undefined || allowed.has(t.name)).map((t) => {
      const { $schema: _omit, ...schema } = z.toJSONSchema(t.input, { io: "input" }) as Record<string, unknown>;
      return { name: t.name, description: t.description, inputSchema: schema };
    });
  }
}
