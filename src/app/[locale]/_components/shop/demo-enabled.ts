import { readRuntimeEnvironment, showsDemoStore } from "@/config/app-env";

/** Server-only: whether this process may show the demo storefront (ADR-036). */
export function demoStoreEnabled(): boolean {
  const runtime = readRuntimeEnvironment(process.env.NODE_ENV, process.env.APP_ENV);
  return runtime !== null && showsDemoStore(runtime.nodeEnv, runtime.appEnv);
}
