import { describe, expect, it } from 'vitest';

/**
 * Alchemy Free rejects `eth_getLogs` windows larger than 10 blocks.
 * Keep the chunk constant in lockstep with privyInboundUsdcService.
 */
describe('privy inbound log chunking policy', () => {
  it('keeps eth_getLogs windows within Alchemy Free limits', async () => {
    const source = await import('node:fs').then((fs) =>
      fs.promises.readFile(new URL('./privyInboundUsdcService.ts', import.meta.url), 'utf8')
    );
    const match = source.match(/PRIVY_INBOUND_LOG_CHUNK_BLOCKS\s*=\s*(\d+)/);
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBeLessThanOrEqual(10);
  });
});
