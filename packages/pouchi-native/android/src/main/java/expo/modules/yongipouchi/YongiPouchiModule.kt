package expo.modules.yongipouchi

import android.net.Uri
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import io.pouchi.bridge.PouchiBridge
import io.pouchi.bridge.PouchiConfiguration
import io.pouchi.bridge.PouchiFlow
import io.pouchi.bridge.PouchiParams
import io.pouchi.bridge.PouchiVerificationKey
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * 파우치 Android SDK(io.pouchi:pouchi-bridge)를 감싼 Expo 모듈 (docs/wiki/tech/app/pouchi-native.md).
 * 금고는 Custom Tabs로 열린다. 복귀는 config plugin이 PouchiCallbackActivity에 선언한 App Link로 온다.
 * 주의: 이 파일은 파우치 문서의 API 모양(PouchiBridge.open, PouchiConfiguration)대로 썼고 이 저장소 환경에서 컴파일하지 못했다 (JDK 없음).
 */
class YongiPouchiModule : Module() {
  /** 창(Custom Tabs)이 열려 있는 동안 참. 콜백이 와서 open()이 끝나면 거짓이 된다. */
  @Volatile private var openInFlight = false
  private val handler = Handler(Looper.getMainLooper())

  /**
   * 창에서 돌아왔는데 콜백이 오지 않은 것으로 보일 때만 SDK에 알린다. 앱이 앞으로 오는 시점(onResume)이
   * PouchiCallbackActivity가 결과를 넘기는 시점보다 앞설 수 있어서, 바로 알리면 정상 결과를 취소로 잘못 읽는다.
   * 잠깐 기다린 뒤에도 창이 열려 있다고 보일 때만 SDK의 "콜백 없이 돌아옴" 신호를 보낸다 (SDK가 취소로 처리한다).
   */
  private val resumeWithoutCallback = Runnable {
    if (openInFlight) PouchiBridge.onHostResumedWithoutCallback()
  }

  override fun definition() = ModuleDefinition {
    Name("YongiPouchi")

    Function("isSdkInstalled") { true }

    AsyncFunction("open") Coroutine { flow: String, transferIntentId: String?, config: Map<String, String> ->
      val activity = appContext.currentActivity
        ?: throw CodedException("NO_ACTIVITY", "no foreground activity", null)
      fun need(name: String): String =
        config[name] ?: throw CodedException("INVALID_CONFIG", "missing $name", null)
      val flowValue = try {
        PouchiFlow.valueOf(flow.uppercase())
      } catch (e: IllegalArgumentException) {
        throw CodedException("INVALID_FLOW", "unknown flow $flow", e)
      }
      // SDK 상태(configuration)와 Custom Tabs는 메인 스레드에서 다룬다
      openInFlight = true
      try {
        withContext(Dispatchers.Main) {
        PouchiBridge.configuration = PouchiConfiguration(
          vaultUrl = Uri.parse(need("vaultUrl")),
          appId = activity.packageName,
          callbackUrl = Uri.parse(need("callbackUrl")),
          issuer = need("issuer"),
          tenantId = need("tenantId"),
          verificationKey = PouchiVerificationKey(need("keyKid"), need("keyX"), need("keyY")),
        )
        val outcome = PouchiBridge.open(activity, flowValue, PouchiParams(transferIntentId = transferIntentId))
        val failure = outcome.exceptionOrNull()
        if (failure != null) throw CodedException(codeOf(failure), failure.message, failure)
        val result = outcome.getOrThrow()
        mapOf(
          "token" to result.envelope.token,
          "codeVerifier" to result.codeVerifier,
          "requestId" to result.envelope.requestId,
          "flow" to result.envelope.flow.wire,
          "outcome" to result.envelope.outcome,
          "error" to (result.envelope.error ?: ""),
        )
        }
      } finally {
        openInFlight = false
        handler.removeCallbacks(resumeWithoutCallback)
      }
    }

    // 창에서 돌아왔는데 콜백이 없었을 때(사용자가 탭을 닫음)를 SDK에 알린다
    OnActivityEntersForeground {
      if (openInFlight) {
        handler.removeCallbacks(resumeWithoutCallback)
        handler.postDelayed(resumeWithoutCallback, RESUME_GRACE_MS)
      }
    }

    // 열려 있는 창 닫기 (SDK에 별도 취소 함수가 없어 "콜백 없이 돌아옴" 신호를 쓴다). 열린 창이 없으면 아무 일 없다.
    Function("cancel") {
      if (openInFlight) handler.post { PouchiBridge.onHostResumedWithoutCallback() }
    }
  }

  private companion object {
    const val RESUME_GRACE_MS = 1500L
  }

  private fun codeOf(error: Throwable): String = when (error.javaClass.simpleName) {
    "SheetCancelled" -> "SHEET_CANCELLED"
    "RequestExpired" -> "REQUEST_EXPIRED"
    "InvalidCallback" -> "INVALID_CALLBACK"
    "FlowFailed" -> "FLOW_FAILED"
    else -> "FLOW_FAILED"
  }
}
