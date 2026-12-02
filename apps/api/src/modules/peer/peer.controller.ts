import { Controller, Inject } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
import type { PeerCandidate } from "@yongi/shared";
import { Api, RouteBody, RouteParams } from "../../common/api.decorator";
import { CurrentUser } from "../../common/guards/auth-user";
import type { AuthUser } from "../../common/guards/auth-user";
import { PeerService } from "./peer.service";

@Controller()
export class PeerController {
  constructor(@Inject(PeerService) private readonly peer: PeerService) {}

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
