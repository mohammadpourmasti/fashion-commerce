import type { Pool } from "pg";

import { getServerEnv } from "@/config/env";

import { createPool } from "./client";
import { DatabaseNotConfiguredError } from "./errors";

/**
 * The proxy's own small pool (ADR-035). Next.js documents that the proxy is invoked separately from
 * render code and must not rely on shared modules or globals, so it never borrows the application
 * pool from `client.ts`: it owns this one, under its own `globalThis` key (so a re-evaluated proxy
 * module in one process reuses it instead of leaking a second pool).
 *
 * Connections per Node process: the application pool (`DATABASE_POOL_MAX`, default 10) plus at
 * most `PROXY_POOL_MAX` here. PostgreSQL's default `max_connections` is 100, which leaves room for
 * several processes plus migrations and administration.
 *
 * The limits are deliberately tight: the proxy answers "does this product exist?" in front of every
 * product page, so waiting longer than the deadline in `product-route.ts` is never useful.
 */
export const PROXY_POOL_MAX = 2;
export const PROXY_CONNECT_TIMEOUT_MS = 400;
export const PROXY_QUERY_TIMEOUT_MS = 400;

const globalForProxyPool = globalThis as typeof globalThis & { __fashionCommerceProxyPool?: Pool };

export function getProxyPool(): Pool {
  if (!globalForProxyPool.__fashionCommerceProxyPool) {
    const url = getServerEnv().DATABASE_URL;
    if (!url) throw new DatabaseNotConfiguredError("DATABASE_URL");
    globalForProxyPool.__fashionCommerceProxyPool = createPool(url, {
      application_name: "fashion-commerce-proxy",
      max: PROXY_POOL_MAX,
      connectionTimeoutMillis: PROXY_CONNECT_TIMEOUT_MS,
      query_timeout: PROXY_QUERY_TIMEOUT_MS,
      statement_timeout: PROXY_QUERY_TIMEOUT_MS,
    });
  }
  return globalForProxyPool.__fashionCommerceProxyPool;
}
