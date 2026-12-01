/** @type {import('jest').Config} */
export default {
  preset: "jest-expo",
  setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"],
  testMatch: ["<rootDir>/{app,features,lib,copy}/**/*.test.{ts,tsx}"],
};
