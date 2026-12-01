import ExpoModulesCore
#if canImport(PouchiBridge)
// internal import: 이 모듈을 쓰는 앱 대상이 PouchiBridge 모듈을 따로 찾지 않아도 되게 한다 (SE-0409)
internal import PouchiBridge
#endif

/// 파우치 iOS SDK(PouchiBridge)를 감싼 Expo 모듈 (docs/wiki/tech/app/pouchi-native.md).
/// 한 번에 창 하나만 연다 (JS 쪽이 BUSY로 막고, SDK도 isOpen을 본다). 결과는 평평한 글자 값으로 JS에 준다.
public class YongiPouchiModule: Module {
  public func definition() -> ModuleDefinition {
    Name("YongiPouchi")

    Function("isSdkInstalled") { () -> Bool in
      #if canImport(PouchiBridge)
      return true
      #else
      return false
      #endif
    }

    AsyncFunction("open") { (flow: String, transferIntentId: String?, config: [String: String], promise: Promise) in
      #if canImport(PouchiBridge)
      Task { @MainActor in
        await Self.open(flow: flow, transferIntentId: transferIntentId, config: config, promise: promise)
      }
      #else
      promise.reject("SDK_NOT_INSTALLED", "Pouchi SDK files are not part of this build")
      #endif
    }

    Function("cancel") { () -> Void in
      #if canImport(PouchiBridge)
      Task { @MainActor in PouchiBridge.cancel() }
      #endif
    }
  }

  #if canImport(PouchiBridge)
  @MainActor
  private static func open(flow: String, transferIntentId: String?, config: [String: String], promise: Promise) async {
    guard let flowValue = PouchiFlow(rawValue: flow) else {
      promise.reject("INVALID_FLOW", "unknown flow " + flow)
      return
    }
    guard
      let vault = config["vaultUrl"].flatMap({ URL(string: $0) }),
      let callback = config["callbackUrl"].flatMap({ URL(string: $0) }),
      let issuer = config["issuer"], let tenantId = config["tenantId"],
      let kid = config["keyKid"], let x = config["keyX"], let y = config["keyY"],
      let appId = Bundle.main.bundleIdentifier
    else {
      promise.reject("INVALID_CONFIG", "missing configuration value")
      return
    }
    do {
      let key = try PouchiVerificationKey(kid: kid, x: x, y: y)
      PouchiBridge.configuration = PouchiBridgeConfiguration(
        vaultURL: vault,
        appId: appId,
        callbackURL: callback,
        issuer: issuer,
        tenantId: tenantId,
        verificationKey: key
      )
    } catch {
      promise.reject("INVALID_KEY", "verification key rejected")
      return
    }
    switch await PouchiBridge.open(flow: flowValue, params: PouchiParams(transferIntentId: transferIntentId)) {
    case .success(let result):
      promise.resolve([
        "token": result.envelope.token,
        "codeVerifier": result.codeVerifier,
        "requestId": result.envelope.requestId,
        "flow": result.envelope.flow.rawValue,
        "outcome": result.envelope.outcome.rawValue,
        "error": result.envelope.error ?? "",
      ])
    case .failure(let error):
      promise.reject(Self.code(of: error), error.message())
    }
  }

  private static func code(of error: PouchiBridgeError) -> String {
    switch error {
    case .sheetCancelled: return "SHEET_CANCELLED"
    case .requestExpired: return "REQUEST_EXPIRED"
    case .callbackNotAllowed: return "CALLBACK_NOT_ALLOWED"
    case .invalidCallback: return "INVALID_CALLBACK"
    case .presentationFailed: return "PRESENTATION_FAILED"
    case .flowFailed: return "FLOW_FAILED"
    @unknown default: return "FLOW_FAILED"
    }
  }
  #endif
}
