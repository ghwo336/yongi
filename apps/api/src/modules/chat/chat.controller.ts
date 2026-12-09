import type { CallHandler, ExecutionContext, NestInterceptor } from "@nestjs/common";
import { Controller, HttpException, Inject, Injectable, Logger, Req, Res, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { API_ROUTES, AppError, CHAT_PHOTO_UPLOAD_MAX_BYTES } from "@yongi/shared";
import type { ChatHistoryItem, ChatPhotoUpload } from "@yongi/shared";
import { catchError, throwError } from "rxjs";
import type { Observable } from "rxjs";
import type { Request, Response } from "express";
import { Api, RouteBody, RouteParams, RouteQuery } from "../../common/api.decorator";
import { CurrentUser } from "../../common/guards/auth-user";
import type { AuthUser } from "../../common/guards/auth-user";
import { ChatPhotosService } from "./chat-photos.service";
import { ChatStreamHub } from "./chat-stream.hub";
import type { StreamItem } from "./chat-stream.hub";
import { ChatService } from "./chat.service";
import type { ReplyFrame } from "./chat.service";

export const HEARTBEAT_MS = 15_000;

/** 올리는 중 크기 제한(multer)에 걸린 413을 CHAT_PHOTO_TOO_LARGE로 바꾼다 (파일 하나, 5MB). */
@Injectable()
export class ChatPhotoSizeInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(catchError((e: unknown) => throwError(() => (e instanceof HttpException && e.getStatus() === 413 ? new AppError("CHAT_PHOTO_TOO_LARGE", "5MB를 넘는다") : e))));
  }
}

@Controller()
export class ChatController {
  constructor(
    @Inject(ChatService) private readonly chat: ChatService,
    @Inject(ChatStreamHub) private readonly hub: ChatStreamHub,
    @Inject(ChatPhotosService) private readonly photos: ChatPhotosService,
  ) {}

  @Api(API_ROUTES.chatHistory)
  history(@CurrentUser() user: AuthUser, @RouteQuery(API_ROUTES.chatHistory) query: { cursor?: string; since?: string }): Promise<{ messages: ChatHistoryItem[]; nextCursor?: string }> {
    return this.chat.history(user.userId, query);
  }

  /** multipart `file`. 크기 제한은 여기서(5MB), JPEG 검사와 다시 인코딩, 메타데이터 지우기, 속도 제한은 서비스에서. */
  @Api(API_ROUTES.chatPhotos)
  @UseInterceptors(ChatPhotoSizeInterceptor, FileInterceptor("file", { limits: { fileSize: CHAT_PHOTO_UPLOAD_MAX_BYTES, files: 1 } }))
  async uploadPhoto(@CurrentUser() user: AuthUser, @UploadedFile() file: { buffer: Buffer } | undefined): Promise<ChatPhotoUpload> {
    if (file === undefined) throw new AppError("CHAT_PHOTO_INVALID", "파일이 없다");
    return await this.photos.upload(user.userId, file.buffer);
  }

  @Api(API_ROUTES.chatPhotoGet)
  photoUrl(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.chatPhotoGet) params: { id: string }): Promise<{ url: string }> {
    return this.photos.urlOf(user.userId, params.id);
  }

  /**
   * 사용자 말 하나와 그 답 (이 요청의 SSE). 첫 프레임이 나오기 전의 오류(검증, 모델 오류)는 일반 JSON 오류 응답이다.
   * 첫 프레임(지금 하는 일 포함) 뒤에 실패하면 저장하지 않는 `error { code }` 사건을 보내고 닫는다 (앱이 "답을 받지 못했어요"로 그리고 같은 clientMessageId로 사람이 다시 보낼 수 있다). 그 사건을 보낸 뒤에는 연결을 정상으로 닫지 않고 끊는다 (옛 앱이 닫힌 스트림을 성공으로 보지 않게).
   * 받는 쪽이 먼저 끊어도 답은 끝까지 만들어 저장한다.
   */
  @Api(API_ROUTES.chatMessages)
  async send(@CurrentUser() user: AuthUser, @RouteBody(API_ROUTES.chatMessages) body: { text: string; clientMessageId: string; contextErrandId?: string; photoIds?: string[]; replyTo?: string }, @Res() res: Response): Promise<void> {
    const frames = this.chat.reply(user.userId, body);
    const first = await frames.next(); // 여기서 던지면 SSE를 열기 전이라 필터가 JSON 오류로 답한다
    res.status(200).set({
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();
    let failed = false;
    const write = (frame: ReplyFrame): void => {
      if (res.writableEnded || res.destroyed) return;
      const raw = (frame.eventId === undefined ? "" : "id: " + frame.eventId + "\n") + "data: " + JSON.stringify(frame.event) + "\n\n";
      if (frame.event.type === "error") {
        // 실패를 알리는 마지막 프레임: 보낸 뒤 연결을 끊는다 (정상으로 닫지 않는다). 옛 앱은 정상으로 닫힌 스트림을 성공으로 보고 답을 조용히 버린다. 끊기면 옛 앱도 네트워크 오류로 보고 같은 키로 다시 보내게 한다
        failed = true;
        res.write(raw, () => res.destroy());
        return;
      }
      res.write(raw);
    };
    try {
      let step = first;
      while (!step.done) {
        write(step.value);
        step = await frames.next();
      }
      if (!failed) res.end();
    } catch (error) {
      new Logger("Chat").warn("답을 끝내지 못했다: " + (error instanceof Error ? error.message : String(error)));
      res.destroy();
    }
  }

  /** 멈추기 (DR-90). 답을 쓰는 중이면 끊고 그 응답이 `done { stopped: true }`로 끝난다. 없거나 끝났어도 204. 규칙은 `ChatService.stop`. */
  @Api(API_ROUTES.chatStop)
  stop(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.chatStop) params: { clientMessageId: string }, @RouteQuery(API_ROUTES.chatStop) query: { giveUp?: "1" }): void {
    this.chat.stop(user.userId, params.clientMessageId, { giveUp: query.giveUp === "1" });
  }

  /**
   * 요청 없이 오는 모든 사건의 한 줄 (앱이 켜져 있는 동안 연결을 붙든다). 프레임의 `id:` 줄 = eventId.
   * `Last-Event-ID`가 오면 그 뒤에 저장된 사건을 먼저 보내고 이어서 새 사건을 보낸다 (그 사이 도착한 것도 빠지지 않는다).
   * 15초마다 주석 줄로 연결을 살려 둔다.
   */
  @Api(API_ROUTES.chatStream)
  async stream(@CurrentUser() user: AuthUser, @Req() req: Request, @Res() res: Response): Promise<void> {
    const lastHeader = req.headers["last-event-id"];
    const lastEventId = Array.isArray(lastHeader) ? lastHeader[0] : lastHeader;
    // 잘못된 Last-Event-ID는 연결을 열기 전에 거절한다 (400). 앱은 history로 메운다.
    if (lastEventId !== undefined && lastEventId !== "") this.chat.assertEventId(lastEventId, "Last-Event-ID");

    res.status(200).set({
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();
    res.write(": connected\n\n");

    let lastSent = lastEventId ?? "";
    const write = (item: StreamItem): void => {
      if (item.eventId <= lastSent) return; // 이어받기와 새 사건이 겹쳐도 한 번만 (eventId는 시간순)
      lastSent = item.eventId;
      res.write("id: " + item.eventId + "\ndata: " + JSON.stringify(item.event) + "\n\n");
    };

    let ready = false;
    const buffered: StreamItem[] = [];
    const unsubscribe = this.hub.subscribe(user.userId, {
      send: (item) => (ready ? write(item) : buffered.push(item)),
      close: () => res.end(),
    });
    const heartbeat = setInterval(() => res.write(": ping\n\n"), HEARTBEAT_MS);
    const cleanup = (): void => {
      clearInterval(heartbeat);
      unsubscribe();
    };
    res.on("close", cleanup);

    if (lastEventId !== undefined && lastEventId !== "") for (const item of await this.chat.replayAfter(user.userId, lastEventId)) write(item);
    ready = true;
    for (const item of buffered.splice(0)) write(item);
  }
}
