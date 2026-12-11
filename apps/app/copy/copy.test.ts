import { chatWait } from "./Chat";
import { cardStates } from "./CardStates";
import { call } from "./Call";
import { callInterject } from "./CallInterject";
import { refundHandoff } from "./RefundHandoff";
import { common } from "./common";
import { detail } from "./Detail";
import { errands } from "./Errands";
import { grant } from "./Grant";
import { pouchiSign } from "./PouchiSign";
import { receipt } from "./Receipt";
import { refundReceipt } from "./RefundReceipt";
import { topUp } from "./TopUp";
import { wallet } from "./Wallet";
import { home } from "./Home";
import { login } from "./Login";
import { notify } from "./Notify";
import { offline } from "./Offline";
import { offlinePaid } from "./OfflinePaid";
import { me, speciesScreen } from "./Me";
import { serviceDisconnect, services } from "./Services";
import { deleteAccount } from "./DeleteAccount";
import { alerts, alertsOff } from "./Alerts";
import { paused, pausedHalf, perms, permsEmpty } from "./Perms";
import { peerQuote } from "./PeerQuote";
import { pick } from "./Pick";
import { start } from "./Start";
import { verify, verifyExpired, verifyForm, verifyTaken, verifyWait } from "./Verify";
import { wake } from "./Wake";
import { write } from "./Write";
import { waking } from "./Waking";
import { introVideo } from "./IntroVideo";
import { chatMenu } from "./ChatMenu";

const EM = String.fromCharCode(0x2014);
const EN = String.fromCharCode(0x2013);

function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value && typeof value === "object") return Object.values(value).flatMap(strings);
  return [];
}

describe("copy", () => {
  it("글에 em dash, en dash가 없다 (CLAUDE.md 1)", () => {
    for (const text of strings([common, home, login, notify, pick, start, verify, verifyForm, verifyWait, verifyTaken, verifyExpired, wake, waking, cardStates, detail, errands, grant, pouchiSign, receipt, refundReceipt, offline, offlinePaid, call, callInterject, refundHandoff, deleteAccount, alerts, alertsOff, services, serviceDisconnect, me, speciesScreen, perms, permsEmpty, paused, pausedHalf, topUp, wallet, write, chatWait, peerQuote, introVideo, chatMenu])) {
      expect(text).not.toContain(EM);
      expect(text).not.toContain(EN);
    }
  });

  it("보드의 빈칸 틀은 이름 칸만 가진다", () => {
    expect(wake.titleTemplate).toContain("{name}");
    expect(home.greetingTemplate).toContain("{name}");
    expect(home.placeholderTemplate).toContain("{yongiName}");
    expect(grant.chipTemplate).toContain("{subject}");
    expect(grant.titleTemplate).toContain("{service}");
    expect(detail.talkTemplate).toContain("{name}");
    expect(topUp.ctaTemplate).toContain("{amount}");
    expect(verifyWait.resendTemplate).toContain("{seconds}");
    expect(chatWait.waitingLabelTemplate).toContain("{subject}");
    expect(peerQuote.headTemplate).toContain("{subject}");
    expect(peerQuote.headTemplate).toContain("{item}");
    expect(peerQuote.answeredTemplate).toContain("{name}");
    expect(peerQuote.replyingTemplate).toContain("{name}");
  });
});
