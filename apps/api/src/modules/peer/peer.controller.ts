import { Controller, Inject, Req, Res } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
import type { PeerCandidate, PeerThreadDetail, PeerThreadsResponse } from "@yongi/shared";
import type { Request, Response } from "express";
import { Api, RouteBody, RouteParams, RouteQuery } from "../../common/api.decorator";
import { CurrentUser } from "../../common/guards/auth-user";
import type { AuthUser } from "../../common/guards/auth-user";
import { PeerFeed } from "./peer-feed";
import { PeerService } from "./peer.service";

/** 연결을 살려 두는 주석 줄 간격 (대화 스트림과 같다). */
const HEARTBEAT_MS = 15_000;

@Controller()
export class PeerController {
  constructor(
    @Inject(PeerService) private readonly peer: PeerService,
    @Inject(PeerFeed) private readonly feed: PeerFeed,
  ) {}

  /** 용이끼리 탭 목록 (Y-36). 읽기만 한다. */
  @Api(API_ROUTES.peerThreadsList)
  async threads(@CurrentUser() user: AuthUser, @RouteQuery(API_ROUTES.peerThreadsList) query: { status?: "live" | "done"; cursor?: string }): Promise<PeerThreadsResponse> {
    return await this.peer.listThreads(user.userId, query.status ?? "live", query.cursor);
  }

  @Api(API_ROUTES.peerThreadGet)
  async thread(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.peerThreadGet) params: { id: string }): Promise<PeerThreadDetail> {
    return await this.peer.threadDetail(user.userId, params.id);
  }

  /** 말이 쌓이고 상태가 바뀔 때 오는 한 줄. 저장하는 사건이 아니라 `id:` 줄도 이어받기도 없다. */
  @Api(API_ROUTES.peerStream)
  stream(@CurrentUser() user: AuthUser, @Req() req: Request, @Res() res: Response): void {
    res.status(200).set({
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();
    res.write(": connected\n\n");
    const unsubscribe = this.feed.subscribe(user.userId, {
      send: (event) => res.write("data: " + JSON.stringify(event) + "\n\n"),
      close: () => res.end(),
    });
    const heartbeat = setInterval(() => res.write(": ping\n\n"), HEARTBEAT_MS);
    req.on("close", () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  }

  @Api(API_ROUTES.peerBlocksList)
  async list(@CurrentUser() user: AuthUser): Promise<{ blocked: PeerCandidate[] }> {
    return { blocked: await this.peer.blockedViews(user.userId) };
  }

  @Api(API_ROUTES.peerBlocksAdd)
  async add(@CurrentUser() user: AuthUser, @RouteBody(API_ROUTES.peerBlocksAdd) body: { peerRef: string }): Promise<void> {
    await this.peer.blockByRef(user.userId, body.peerRef);
  }

  @Api(API_ROUTES.peerBlocksRemove)
  async remove(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.peerBlocksRemove) params: { peerRef: string }): Promise<void> {
    await this.peer.unblockByRef(user.userId, params.peerRef);
  }
}
