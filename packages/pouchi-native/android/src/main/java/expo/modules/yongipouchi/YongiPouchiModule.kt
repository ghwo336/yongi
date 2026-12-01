package expo.modules.yongipouchi

import android.net.Uri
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
    }

    // 창에서 돌아왔는데 콜백이 없었을 때(사용자가 탭을 닫음)를 SDK에 알린다
    OnActivityEntersForeground {
      PouchiBridge.onHostResumedWithoutCallback()
    }

    Function("cancel") { }
  }

  private fun codeOf(error: Throwable): String = when (error.javaClass.simpleName) {
    "SheetCancelled" -> "SHEET_CANCELLED"
    "RequestExpired" -> "REQUEST_EXPIRED"
    "InvalidCallback" -> "INVALID_CALLBACK"
    "FlowFailed" -> "FLOW_FAILED"
    else -> "FLOW_FAILED"
  }
}
