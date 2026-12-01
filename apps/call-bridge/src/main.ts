import { ConfigError, loadConfig } from "./config";
import { systemClock } from "./clock";
import { consoleLogger } from "./log";
import { CallManager } from "./manager";
import { createHandler, createHttpServer } from "./server";
import { HttpEventSink } from "./sink";
import { createTelephony } from "./telephony";
import { TwilioNotAvailableError } from "./telephony/twilio";

/** 브리지가 듣는 포트. api의 CALL_BRIDGE_URL이 이 주소를 가리킨다. 환경 변수 이름을 더하지 않으려 상수로 둔다 (api는 3001). */
const BRIDGE_PORT = 3002;

function bootstrap(): void {
  const config = loadConfig(process.env); // 틀리면 변수 이름을 말하고 뜨지 않는다
  const telephony = createTelephony(config, systemClock); // twilio는 여기서 거절한다
  const manager = new CallManager({
    telephony,
    sink: new HttpEventSink(config.apiEventsUrl, config.sharedSecret, consoleLogger),
    clock: systemClock,
    allowedCallNumbers: config.allowedCallNumbers,
    allowedHandoffNumbers: config.allowedHandoffNumbers,
    log: consoleLogger,
  });
  const server = createHttpServer(createHandler({ secret: config.sharedSecret, manager, now: Date.now, log: consoleLogger }), consoleLogger);
  server.listen(BRIDGE_PORT, "127.0.0.1", () => consoleLogger.info("듣는 중 :" + String(BRIDGE_PORT) + " (TELEPHONY=" + config.telephony + ")"));
  const stop = (): void => {
    manager.shutdown();
    server.close();
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}

try {
  bootstrap();
} catch (e) {
  console.error(e instanceof ConfigError || e instanceof TwilioNotAvailableError ? e.message : e);
  process.exit(1);
}
