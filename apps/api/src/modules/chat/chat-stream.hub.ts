import type { OnModuleDestroy } from "@nestjs/common";
import { Injectable } from "@nestjs/common";
import type { ChatEvent } from "@yongi/shared";

export type StreamItem = { eventId: string; event: ChatEvent };
export type StreamSubscriber = { send(item: StreamItem): void; close(): void };

/**
 * 같은 프로세스 안의 대화 스트림 연결 모음 (사용자마다). 다른 프로세스(작업자)의 사건은 Postgres LISTEN/NOTIFY로 받아야 하고
 * 그것은 아직 없다 (1a 뼈대, chat.md "테스트 기준: 다른 프로세스 사건").
 */
@Injectable()
export class ChatStreamHub implements OnModuleDestroy {
  private readonly subscribers = new Map<string, Set<StreamSubscriber>>();

  subscribe(userId: string, sub: StreamSubscriber): () => void {
    const set = this.subscribers.get(userId) ?? new Set<StreamSubscriber>();
    set.add(sub);
    this.subscribers.set(userId, set);
    return () => {
      set.delete(sub);
      if (set.size === 0) this.subscribers.delete(userId);
    };
  }

  publish(userId: string, item: StreamItem): void {
    for (const sub of this.subscribers.get(userId) ?? []) sub.send(item);
  }

  connections(userId: string): number {
    return this.subscribers.get(userId)?.size ?? 0;
  }

  /** 앱이 꺼질 때 붙들고 있던 연결을 모두 끝낸다 (끝내지 않으면 서버가 안 닫힌다). */
  onModuleDestroy(): void {
    for (const set of this.subscribers.values()) for (const sub of [...set]) sub.close();
    this.subscribers.clear();
  }
}
