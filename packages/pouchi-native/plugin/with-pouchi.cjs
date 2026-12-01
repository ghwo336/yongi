"use strict";
/**
 * Expo config plugin: 파우치 복귀 주소를 앱 설정에 넣는다 (docs/wiki/tech/app/pouchi-native.md).
 * 복귀 주소는 plugin 옵션 `returnUrl`이나 환경 변수 EXPO_PUBLIC_POUCHI_RETURN_URL에서 읽는다 (여기에 도메인을 적지 않는다).
 *   iOS: Associated Domains에 applinks:<호스트> (https 복귀 주소는 iOS 17.4 이상, apple-app-site-association은 그 호스트에 올린다)
 *   Android: PouchiCallbackActivity에 App Link intent filter(autoVerify), assetlinks.json은 그 호스트에 올린다
 *   Android: 파우치 Maven 저장소를 프로젝트 저장소에 더한다
 *   iOS: 파우치 SDK(xcframework)를 받아 둔다 (scripts/fetch-ios-sdk.mjs, sha256 확인)
 * 복귀 주소가 비어 있으면 아무것도 넣지 않고 알린다 (목 지갑 개발 빌드는 복귀 주소가 필요 없다).
 */
const { execFileSync } = require("node:child_process");
// 시험이 console을 가로챌 수 있게 호출할 때 globalThis에서 꺼낸다
const warn = (message) => globalThis.console.warn(message);
const process = require("node:process");
const { URL } = require("node:url");
const path = require("node:path");

const CALLBACK_ACTIVITY = "io.pouchi.bridge.PouchiCallbackActivity";
const RETURN_URL_ENV = "EXPO_PUBLIC_POUCHI_RETURN_URL";
const SDK = require("../native-sdk.cjs");

/** 복귀 주소를 호스트와 경로로 나눈다. 비어 있으면 null. https가 아니면 scheme만 달라진다 (개발용). */
function parseReturnUrl(value) {
  if (typeof value !== "string" || value.trim() === "") return null;
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error("EXPO_PUBLIC_POUCHI_RETURN_URL이 주소 모양이 아니다");
  }
  const scheme = url.protocol.replace(/:$/, "");
  if (scheme === "https" && (url.hostname === "" || url.pathname === "" || url.pathname === "/")) {
    throw new Error("https 복귀 주소에는 호스트와 경로가 있어야 한다 (예: https://호스트/경로)");
  }
  return { scheme, host: url.hostname, path: url.pathname };
}

function addAssociatedDomain(entitlements, host) {
  const key = "com.apple.developer.associated-domains";
  const value = "applinks:" + host;
  const list = Array.isArray(entitlements[key]) ? entitlements[key] : [];
  return { ...entitlements, [key]: list.includes(value) ? list : [...list, value] };
}

/** 앱 manifest에 PouchiCallbackActivity와 복귀 주소 intent filter를 더한다 (이미 있으면 그대로). */
function addCallbackActivity(manifest, parsed) {
  const app = manifest.manifest.application && manifest.manifest.application[0];
  if (!app) return manifest;
  // 파우치 AAR도 같은 액티비티를 선언한다. 같은 이름의 선언은 manifest 병합이 합치도록 tools:node="merge"를 붙인다.
  manifest.manifest.$ = { ...(manifest.manifest.$ || {}), "xmlns:tools": "http://schemas.android.com/tools" };
  const activities = app.activity || (app.activity = []);
  let activity = activities.find((a) => a.$["android:name"] === CALLBACK_ACTIVITY);
  if (!activity) {
    activity = { $: { "android:name": CALLBACK_ACTIVITY, "android:exported": "true", "android:launchMode": "singleTask", "tools:node": "merge" } };
    activities.push(activity);
  }
  const filters = activity["intent-filter"] || (activity["intent-filter"] = []);
  const has = filters.some((f) => (f.data || []).some((d) => d.$["android:host"] === parsed.host && d.$["android:scheme"] === parsed.scheme));
  if (!has) {
    const data = { "android:scheme": parsed.scheme, "android:host": parsed.host, "android:path": parsed.path };
    const filter = {
      action: [{ $: { "android:name": "android.intent.action.VIEW" } }],
      category: [{ $: { "android:name": "android.intent.category.DEFAULT" } }, { $: { "android:name": "android.intent.category.BROWSABLE" } }],
      data: [{ $: data }],
    };
    if (parsed.scheme === "https") filter.$ = { "android:autoVerify": "true" };
    filters.push(filter);
  }
  return manifest;
}

/** 프로젝트 build.gradle의 allprojects 저장소에 Maven 주소를 더한다 (이미 있으면 그대로). */
function addMavenRepository(contents, url) {
  if (contents.includes(url)) return contents;
  const line = '    maven { url "' + url + '" }\n';
  const pattern = /allprojects\s*\{\s*repositories\s*\{\n/;
  if (!pattern.test(contents)) return contents + '\nallprojects {\n  repositories {\n' + line + "  }\n}\n";
  return contents.replace(pattern, (m) => m + line);
}

/** 출시용 빌드인가: NODE_ENV=production이나 EAS 빌드 프로필 production. */
function isReleaseBuild(env) {
  return env.NODE_ENV === "production" || env.EAS_BUILD_PROFILE === "production";
}

/** SDK를 받는다. 못 받으면 개발 빌드는 알리고 계속하고(앱은 SDK_NOT_INSTALLED로 말한다), 출시 빌드는 빌드를 실패시킨다. */
function fetchIosSdk(env = process.env, run = runFetch) {
  if (env.POUCHI_SKIP_SDK_FETCH === "1" && !isReleaseBuild(env)) return;
  try {
    run();
  } catch (error) {
    if (isReleaseBuild(env)) throw new Error("[pouchi] 출시 빌드인데 iOS 파우치 SDK를 받지 못했다 (scripts/fetch-ios-sdk.mjs): " + (error instanceof Error ? error.message : String(error)), { cause: error });
    warn("[pouchi] iOS SDK를 받지 못했다 (scripts/fetch-ios-sdk.mjs). 로그인과 서명은 SDK_NOT_INSTALLED로 끝난다.");
  }
}

function runFetch() {
  execFileSync(process.execPath, [path.join(path.dirname(require.resolve("../native-sdk.cjs")), "scripts", "fetch-ios-sdk.mjs")], { stdio: "inherit" });
}

function withPouchi(config, props) {
  const { withAndroidManifest, withDangerousMod, withEntitlementsPlist, withProjectBuildGradle } = require("expo/config-plugins");
  const parsed = parseReturnUrl((props && props.returnUrl) || process.env[RETURN_URL_ENV]);
  if (parsed === null) {
    warn("[pouchi] " + RETURN_URL_ENV + "이 비어 있어 복귀 주소 설정을 넣지 않았다. 실제 파우치 로그인에는 필요하다.");
  } else {
    if (parsed.scheme === "https") {
      config = withEntitlementsPlist(config, (c) => {
        c.modResults = addAssociatedDomain(c.modResults, parsed.host);
        return c;
      });
    }
    config = withAndroidManifest(config, (c) => {
      c.modResults = addCallbackActivity(c.modResults, parsed);
      return c;
    });
  }
  config = withProjectBuildGradle(config, (c) => {
    if (c.modResults.language === "groovy") c.modResults.contents = addMavenRepository(c.modResults.contents, (props && props.mavenUrl) || SDK.android.maven);
    return c;
  });
  config = withDangerousMod(config, [
    "ios",
    (c) => {
      fetchIosSdk();
      return c;
    },
  ]);
  return config;
}

module.exports = withPouchi;
module.exports.parseReturnUrl = parseReturnUrl;
module.exports.addAssociatedDomain = addAssociatedDomain;
module.exports.addCallbackActivity = addCallbackActivity;
module.exports.addMavenRepository = addMavenRepository;
module.exports.fetchIosSdk = fetchIosSdk;
module.exports.isReleaseBuild = isReleaseBuild;
