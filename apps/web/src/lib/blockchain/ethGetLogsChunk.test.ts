import { describe, expect, it, afterEach, vi } from 'vitest';
import {
  ethGetLogsChunkBlocks,
  ethGetLogsMaxSpanBlocks,
  preferWideEthGetLogsRpc
} from './ethGetLogsChunk';

describe('ethGetLogsChunkBlocks', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('caps Alchemy Free at 10 blocks', () => {
    expect(
      ethGetLogsChunkBlocks('https://base-mainnet.g.alchemy.com/v2/test-key')
    ).toBe(10);
    expect(ethGetLogsMaxSpanBlocks('https://base-mainnet.g.alchemy.com/v2/test-key')).toBe(
      4_000
    );
  });

  it('allows a wide window on public Base RPC', () => {
    expect(ethGetLogsChunkBlocks('https://mainnet.base.org')).toBe(9_000);
    expect(ethGetLogsMaxSpanBlocks('https://mainnet.base.org')).toBe(80_000);
  });

  it('preferWideEthGetLogsRpc skips Alchemy when a public failover exists', () => {
    vi.stubEnv('BASE_RPC_URL', 'https://base-mainnet.g.alchemy.com/v2/test-key');
    vi.stubEnv('ALCHEMY_API_KEY', '');
    vi.stubEnv('ALCHEMY_KEY', '');
    vi.stubEnv('NEXT_PUBLIC_ALCHEMY_KEY', '');
    vi.stubEnv('LENDING_BASE_RPC_URL', '');
    vi.stubEnv('NEXT_PUBLIC_BASE_RPC_URL', '');
    vi.stubEnv('BLOCKCHAIN_RPC_URL', '');
    expect(preferWideEthGetLogsRpc('https://base-mainnet.g.alchemy.com/v2/test-key')).toBe(
      'https://mainnet.base.org'
    );
  });
});
