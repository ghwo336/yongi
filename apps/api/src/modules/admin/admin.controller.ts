import { Controller, Inject } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
import type { AdminNumber, MockServiceId, MockSwitches } from "@yongi/shared";
import { Api, RouteBody, RouteParams } from "../../common/api.decorator";
import { AdminService } from "./admin.service";

/** 운영자 경로 (운영자 키 가드는 `@Api`가 route.auth로 붙인다). 번호는 끝 4자리만 돌려준다. */
@Controller()
export class AdminController {
  constructor(@Inject(AdminService) private readonly admin: AdminService) {}

  @Api(API_ROUTES.adminNumbersList)
  async list(): Promise<{ numbers: AdminNumber[] }> {
    return { numbers: await this.admin.listNumbers() };
  }

  @Api(API_ROUTES.adminNumbersCreate)
  async create(@RouteBody(API_ROUTES.adminNumbersCreate) body: { label: string; e164: string; purpose: AdminNumber["purpose"]; placeRef?: string }): Promise<{ number: AdminNumber }> {
    return { number: await this.admin.addNumber(body) };
  }

  @Api(API_ROUTES.adminMarketResolve)
  async resolveMarket(@RouteParams(API_ROUTES.adminMarketResolve) params: { id: string }, @RouteBody(API_ROUTES.adminMarketResolve) body: { toSeller: boolean; note: string }): Promise<void> {
    await this.admin.resolveMarketDeal(params.id, body.toSeller, body.note);
  }

  @Api(API_ROUTES.adminMarketForceOpen)
  async forceOpenMarket(@RouteParams(API_ROUTES.adminMarketForceOpen) params: { id: string }, @RouteBody(API_ROUTES.adminMarketForceOpen) body: { note: string }): Promise<void> {
    await this.admin.forceOpenMarketDeal(params.id, body.note);
  }

  @Api(API_ROUTES.adminNumbersPatch)
  async patch(@RouteParams(API_ROUTES.adminNumbersPatch) params: { id: string }, @RouteBody(API_ROUTES.adminNumbersPatch) body: { active?: boolean; label?: string; placeRef?: string | null }): Promise<{ number: AdminNumber }> {
    return { number: await this.admin.patchNumber(params.id, body) };
  }

  @Api(API_ROUTES.adminMocks)
  async mocks(@RouteParams(API_ROUTES.adminMocks) params: { serviceId: MockServiceId }, @RouteBody(API_ROUTES.adminMocks) body: Partial<MockSwitches>): Promise<{ switches: MockSwitches }> {
    return { switches: await this.admin.setMockSwitches(params.serviceId, body) };
  }
}
