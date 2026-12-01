import { Controller, Inject } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
import type { WalletView } from "@yongi/shared";
import { Api } from "../../common/api.decorator";
import { CurrentUser } from "../../common/guards/auth-user";
import type { AuthUser } from "../../common/guards/auth-user";
import { WalletService } from "./wallet.service";

@Controller()
export class WalletController {
  constructor(@Inject(WalletService) private readonly wallet: WalletService) {}

  @Api(API_ROUTES.walletGet)
  get(@CurrentUser() user: AuthUser): Promise<WalletView> {
    return this.wallet.view(user.userId);
  }

  @Api(API_ROUTES.walletFaucet)
  faucet(): Promise<{ txHash: string }> {
    return Promise.resolve(this.wallet.faucet());
  }
}
