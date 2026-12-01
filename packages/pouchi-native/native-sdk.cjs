"use strict";
// 파우치 네이티브 SDK 배포 기록 (받는 곳과 sha256). iOS 값은 파우치가 배포한 Package.swift(auth.pouchi.io/downloads/ios/Package.swift)의 binaryTarget checksum과 같다.
// 아래 64자리 16진수는 공개 파일의 해시이지 키가 아니다 (verify R5 허용 표시가 줄마다 있다).
module.exports = {
  ios: {
    baseUrl: "https://auth.pouchi.io/downloads/ios",
    version: "0.1.0-beta.7",
    frameworks: {
      // verify-allow: R5 공개 xcframework 파일의 sha256 (키 아님)
      CPouchiNativeDKLS: "f8f67da29bbd97521da098301920281a5eab5942eca2a5c75f70386abbe18541",
      // verify-allow: R5 공개 xcframework 파일의 sha256 (키 아님)
      PouchiBridge: "39a8026928ce64f04e05bf659667d6e89b05835cafe7a03e66ae077620ac4439",
      // verify-allow: R5 공개 xcframework 파일의 sha256 (키 아님)
      PouchiNativeStorage: "23855b46a73de00bec5c05f209b7bdc598ba7a408f72e62c5b91e2bff32b16d8",
      // verify-allow: R5 공개 xcframework 파일의 sha256 (키 아님)
      PouchiNativeCredential: "8cbdc88f1814e6b9ea3ab0b4265d8b068ec53ee30d554ddda9506905ddfcb456",
      // verify-allow: R5 공개 xcframework 파일의 sha256 (키 아님)
      PouchiNativeFoundation: "2d1449a3781bdb7ca87321e763fc3f7e3f6f57617ffbe7e35fb46c3e68a5d18a",
      // verify-allow: R5 공개 xcframework 파일의 sha256 (키 아님)
      PouchiNativeDKLS: "699bc8e6ab7ec6f45595c3b9e831bfd3af86f4ed33eee2d21a5f2729a2912ab9",
    },
  },
  android: {
    maven: "https://auth.pouchi.io/downloads/maven",
    artifact: "io.pouchi:pouchi-bridge:0.1.0-beta.7",
  },
};
