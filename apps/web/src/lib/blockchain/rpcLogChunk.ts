/**
 * Alchemy (and some Base RPCs) reject eth_getLogs spans above ~50 blocks.
 * Keep chunks at or under this ceiling across all ledger indexers.
 */
export const RPC_LOG_CHUNK_BLOCKS = 50;
