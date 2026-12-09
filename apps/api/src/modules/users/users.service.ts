import { Inject, Injectable } from "@nestjs/common";
import type { Address, AgentView, IdentityView, MeUser } from "@yongi/shared";
import { AppError, nameForms } from "@yongi/shared";
import { decryptText, encryptText } from "../../common/crypto";
import { uuidv7 } from "../../common/ids";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import { AgentsService } from "../agents/agents.service";
import { IdentityService } from "../identity/identity.service";
import { UsersRepository } from "./users.repository";
import type { UserRow } from "./users.repository";

export const YONGI_NAME_MIN = 2;
export const YONGI_NAME_MAX = 12;

export type PatchMeInput = {
  yongiName?: string;
  species?: "forest" | "water" | "flower" | "star";
  /** E.164. 넘기기용이고 암호화해 저장만 한다 (번호 목록과 맞춰 보는 일은 통화 시작 때 calls). */
  phone?: string;
  verifyDeferred?: boolean;
  wakeDeferred?: boolean;
};

/** 프로필, 지갑 주소, 용이 종과 이름, 넘기기 전화번호, 서버 멈춤 표시 (users.md). 응답에 전화번호는 끝 4자리만. */
@Injectable()
export class UsersService {
  constructor(
    @Inject(UsersRepository) private readonly repo: UsersRepository,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(AgentsService) private readonly agents: AgentsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /**
   * 파우치 로그인 결과의 지갑으로 사용자를 찾고, 없으면 만든다 (같은 지갑 주소 = 같은 사용자). auth가 부른다.
   * 주소는 소문자로 맞춰 저장한다.
   */
  async create(input: { displayName: string; walletId: string; walletAddress: Address; tenantId: string; appId?: string }): Promise<{ userId: string; created: boolean; walletAddress: Address }> {
    const walletAddress = input.walletAddress.toLowerCase() as Address;
    const existing = await this.repo.findAccountByWallet(walletAddress);
    if (existing !== undefined) {
      // 로그인한 앱이 바뀌었거나 옛 행에 앱 ID가 없으면 맞춘다 (서명 요청에 이 앱 ID를 넘긴다)
      if (input.appId !== undefined && existing.appId !== input.appId) await this.repo.setAppId(existing.userId, input.appId);
      return { userId: existing.userId, created: false, walletAddress };
    }
    const userId = uuidv7();
    const made = await this.repo.insertWithAccount(
      { id: userId, displayName: input.displayName },
      { userId, walletId: input.walletId, walletAddress, tenantId: input.tenantId, ...(input.appId === undefined ? {} : { appId: input.appId }) },
    );
    if (made) return { userId, created: true, walletAddress };
    // 동시에 같은 지갑이 가입했다: 먼저 만든 쪽이 이긴다
    const winner = await this.repo.findAccountByWallet(walletAddress);
    if (winner === undefined) throw new AppError("INTERNAL", "사용자를 만들지 못했다");
    return { userId: winner.userId, created: false, walletAddress };
  }

  async get(userId: string): Promise<UserRow> {
    const row = await this.repo.findUser(userId);
    if (row === undefined) throw new AppError("NOT_FOUND", "사용자가 없다");
    return row;
  }

  /** `GET /me`: user, agent(깨우기 단계), identity(본인 인증). */
  async getMe(userId: string): Promise<{ user: MeUser; agent: AgentView; identity: IdentityView }> {
    const row = await this.get(userId);
    const [agent, identity] = await Promise.all([this.agents.status(userId), this.identity.status(userId)]);
    return { user: this.toMeUser(row), agent, identity };
  }

  /**
   * 용이끼리 상대에게 보여 줄 것만 (이름, 종, 본인 인증). `getMe`와 달리 용이 신분(agents 행, 체인)을 읽지 않는다:
   * 상대 화면에는 필요 없고, 체인 용이가 아직 없는 사용자(개발 데모 상대, Y-37)에서도 이야기가 돌아야 한다.
   */
  async peerProfile(userId: string): Promise<{ yongiName: string | null; species: string | null; verified: boolean }> {
    const row = await this.get(userId);
    const identity = await this.identity.status(userId);
    const user = this.toMeUser(row);
    return { yongiName: user.yongiName ?? null, species: user.species ?? null, verified: identity.verified };
  }

  /** `PATCH /me`. 이름은 앞뒤 공백을 뗀다. 전화번호는 암호화해 저장만 한다. */
  async patchMe(userId: string, input: PatchMeInput): Promise<MeUser> {
    await this.get(userId);
    const patch: Partial<Omit<UserRow, "id" | "createdAt">> = {};
    if (input.yongiName !== undefined) {
      const name = input.yongiName.trim();
      if (name === "") throw new AppError("VALIDATION", "이름을 적어 주세요", { field: "yongiName" });
      // RenameYongi (DR-65): 2~12자. 글자 수는 이모지 한 개도 한 자로 센다 (코드 포인트)
      const length = [...name].length;
      if (length < YONGI_NAME_MIN || length > YONGI_NAME_MAX) throw new AppError("VALIDATION", "이름은 2~12자로 적어 주세요", { field: "yongiName" });
      patch.yongiName = name;
    }
    if (input.species !== undefined) patch.species = input.species;
    if (input.phone !== undefined) patch.phoneE164Enc = encryptText(this.config.phoneEncKey, input.phone);
    if (input.verifyDeferred !== undefined) patch.verifyDeferred = input.verifyDeferred;
    if (input.wakeDeferred !== undefined) patch.wakeDeferred = input.wakeDeferred;
    const row = await this.repo.update(userId, patch);
    if (row === undefined) throw new AppError("NOT_FOUND", "사용자가 없다");
    return this.toMeUser(row);
  }

  async walletOf(userId: string): Promise<Address> {
    const account = await this.repo.findAccount(userId);
    if (account === undefined) throw new AppError("NOT_FOUND", "지갑이 없다");
    return account.walletAddress as Address;
  }

  /** 체인 로그의 지갑 주소로 사용자를 찾는다 (인덱서가 알린 한도, 멈춤 바뀜을 사용자에게 잇는다). 우리 사용자가 아니면 null. */
  async userIdOfWallet(address: string): Promise<string | null> {
    return (await this.repo.findAccountByWalletAnyCase(address))?.userId ?? null;
  }

  /** 파우치 앱 ID (로그인한 앱). 로그인 때 저장한다. 없으면 undefined (목 파우치, 옛 행). */
  async pouchiAppIdOf(userId: string): Promise<string | undefined> {
    const account = await this.repo.findAccount(userId);
    if (account === undefined) throw new AppError("NOT_FOUND", "지갑이 없다");
    return account.appId ?? undefined;
  }

  /** 파우치 지갑 id (서명 요청을 받을 지갑, `pouchi_accounts.walletId`). 실제 파우치는 서명 요청에 이것이 필수다. */
  async pouchiWalletIdOf(userId: string): Promise<string> {
    const account = await this.repo.findAccount(userId);
    if (account === undefined) throw new AppError("NOT_FOUND", "지갑이 없다");
    return account.walletId;
  }

  async isServerPaused(userId: string): Promise<boolean> {
    return (await this.get(userId)).serverPaused;
  }

  /** perms만 부른다 (접근 목록). */
  async setServerPaused(userId: string, paused: boolean): Promise<void> {
    await this.get(userId);
    await this.repo.update(userId, { serverPaused: paused });
  }

  /** calls만 부른다 (접근 목록). 넘기기 번호 원문. 없으면 null. */
  async getPhoneForHandoff(userId: string): Promise<string | null> {
    const row = await this.get(userId);
    return row.phoneE164Enc === null ? null : decryptText(this.config.phoneEncKey, row.phoneE164Enc);
  }

  /** account만 부른다 (접근 목록). 계정 지우기의 마지막 단계: 사용자 행과 파우치 계정 행. */
  async remove(userId: string): Promise<void> {
    await this.repo.remove(userId);
  }

  private toMeUser(row: UserRow): MeUser {
    const phone = row.phoneE164Enc === null ? null : decryptText(this.config.phoneEncKey, row.phoneE164Enc);
    return {
      displayName: row.displayName,
      ...(row.yongiName === null ? {} : { yongiName: row.yongiName, yongiNameForms: nameForms(row.yongiName) }),
      ...(row.species === null ? {} : { species: row.species as NonNullable<MeUser["species"]> }),
      ...(phone === null ? {} : { phoneLast4: phone.slice(-4) }),
      verifyDeferred: row.verifyDeferred,
      wakeDeferred: row.wakeDeferred,
    };
  }
}
