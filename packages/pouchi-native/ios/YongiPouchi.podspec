require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

Pod::Spec.new do |s|
  s.name           = 'YongiPouchi'
  s.version        = package['version']
  s.summary        = 'Pouchi native bridge for the Yongi app'
  s.description    = package['description']
  s.license        = { :type => 'UNLICENSED' }
  s.author         = 'yongi'
  s.homepage       = 'https://example.invalid'
  # 배포 대상은 16.4 (RN 최소). 단 파우치의 https 복귀 주소(Universal Link)는 iOS 17.4 이상에서만 동작한다: JS가 그보다 낮은 기기에서는 창을 열지 않고 이유를 말한다.
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { :git => 'https://example.invalid/yongi.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '*.{h,m,swift}'
  # 파우치 SDK 파일은 scripts/fetch-ios-sdk.mjs가 ios/Frameworks에 받아 둔다. 없으면 모듈은 SDK_NOT_INSTALLED로 답한다.
  frameworks = Dir.glob(File.join(__dir__, 'Frameworks', '*.xcframework')).map { |f| 'Frameworks/' + File.basename(f) }
  s.vendored_frameworks = frameworks unless frameworks.empty?
  # 이 pod 자신의 Swift가 `import PouchiBridge`를 하려면 xcframework의 조각 폴더가 프레임워크 검색 경로에 있어야 한다
  # (CocoaPods는 pod 자신의 vendored xcframework를 그 pod 컴파일에 노출하지 않는다). 시뮬레이터와 기기 조각을 나눠 건다.
  device_paths = frameworks.map { |f| '"$(PODS_TARGET_SRCROOT)/' + f + '/ios-arm64"' }.join(' ')
  simulator_paths = frameworks.map { |f| '"$(PODS_TARGET_SRCROOT)/' + f + '/ios-arm64-simulator"' }.join(' ')
  # CocoaPods가 pod 자신의 vendored xcframework를 `XCFrameworkIntermediates/YongiPouchi`에 풀어 주지 않는다 (이 pod에는 그 단계가 안 붙는다).
  # 앱 대상은 그 폴더를 프레임워크 검색 경로로 이미 갖고 있으므로 컴파일 전에 CocoaPods가 만든 스크립트로 풀어 준다.
  s.script_phase = {
    :name => 'Extract Pouchi xcframework slices',
    :script => 'sh "${PODS_ROOT}/Target Support Files/YongiPouchi/YongiPouchi-xcframeworks.sh"',
    :execution_position => :before_compile
  } unless frameworks.empty?
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule',
    'FRAMEWORK_SEARCH_PATHS[sdk=iphoneos*]' => '$(inherited) ' + device_paths,
    'FRAMEWORK_SEARCH_PATHS[sdk=iphonesimulator*]' => '$(inherited) ' + simulator_paths
  }
end
