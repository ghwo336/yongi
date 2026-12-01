declare const sdk: {
  ios: { baseUrl: string; version: string; frameworks: Record<string, string> };
  android: { maven: string; artifact: string };
};
export = sdk;
