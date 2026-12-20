import { isAlchemyBaseRpc, resolveBaseMainnetRpcUrls } from './baseRpc';

/**
 * Safe `eth_getLogs` window for the RPC in use.
 *
 * Alchemy Free hard-caps at 10 blocks; public Base allows ~10k. Callers that
 * used a fixed 9.5k window on Alchemy Free failed every chunk and left holes
 * (or burned the whole cron timeout retrying).
 */
export function ethGetLogsChunkBlocks(rpcUrl: string | null | undefined): number {
  if (isAlchemyBaseRpc(rpcUrl)) return 10;
  return 9_000;
}

/**
 * How far one indexer pass may walk.
 *
 * Alchemy Free at 10 blocks/call cannot clear a multi-day gap inside a 300s
 * Vercel cron; prefer a smaller span and let the next run continue from the
 * ledger watermark. Public / paid RPCs can take a larger bite.
 */
export function ethGetLogsMaxSpanBlocks(rpcUrl: string | null | undefined): number {
  if (isAlchemyBaseRpc(rpcUrl)) return 4_000;
  return 80_000;
}

/**
 * Prefer a wide-window RPC for bulk ledger indexing.
 *
 * Settlement paths should keep Alchemy first (`alchemy_getAssetTransfers`).
 * Indexers that only have `eth_getLogs` fall behind on Alchemy Free, so they
 * take a public / non-Alchemy endpoint when one is available.
 */
export function preferWideEthGetLogsRpc(
  preferred?: string | null
): string {
  const candidates = [
    preferred?.trim() || null,
    ...resolveBaseMainnetRpcUrls()
  ].filter((url): url is string => Boolean(url));

  return (
    candidates.find((url) => !isAlchemyBaseRpc(url)) ??
    candidates[0] ??
    'https://mainnet.base.org'
  );
}
