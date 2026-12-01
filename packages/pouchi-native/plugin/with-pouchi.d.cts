export type ReturnUrl = { scheme: string; host: string; path: string };
export function parseReturnUrl(value: string | undefined): ReturnUrl | null;
export function addAssociatedDomain(entitlements: Record<string, unknown>, host: string): Record<string, unknown>;
export function addCallbackActivity<T>(manifest: T, parsed: ReturnUrl): T;
export function addMavenRepository(contents: string, url: string): string;
declare function withPouchi<T>(config: T, props?: { returnUrl?: string; mavenUrl?: string }): T;
export default withPouchi;
