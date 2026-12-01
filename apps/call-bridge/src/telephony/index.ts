import type { Clock } from "../clock";
import type { Config } from "../config";
import { MockTelephony } from "./mock";
import type { Telephony } from "./port";
import { ScriptedTelephony } from "./scripted";
import { createTwilioTelephony } from "./twilio";

export function createTelephony(config: Config, clock: Clock): Telephony {
  switch (config.telephony) {
    case "mock":
      return new MockTelephony({ auto: { clock, stepMs: 1000 } });
    case "scripted":
      return new ScriptedTelephony(clock);
    case "twilio":
      return createTwilioTelephony(config);
  }
}
