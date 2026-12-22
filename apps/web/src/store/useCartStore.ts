'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  CART_HOLD_TTL_MS,
  cartHoldExpiresAt,
  isCartHoldExpired
} from '../lib/marketplace/cartHoldTtl';

export type CartItem = {
  projectId: string;
  title: string;
  location: string;
  imageUrl: string;
  pricePerTokenUsd: number;
  tokenCount: number;
  availableTokens: number;
  tokenSymbol?: string | null;
  /** Epoch ms when this line entered the cart (or was last refreshed). */
  heldAt: number;
};

/**
 * The batch the cart was handed over to, remembered until it is known settled.
 *
 * Clearing used to happen only in the callback of the tab that paid. Reload it,
 * switch tabs, or finish through a path that resolves server-side, and the paid
 * item stayed in the cart looking unpaid — which invites buying it twice. This
 * is what lets the next load ask the server how that batch ended.
 */
export type CommittedCartBatch = {
  batchId: string;
  projectIds: string[];
  /** Epoch ms when checkout reserved supply for this batch. */
  heldAt: number;
  /** Epoch ms when the server reservation expires (from payment intent). */
  expiresAt?: number;
};

type CartState = {
  items: CartItem[];
  committedBatch: CommittedCartBatch | null;
  addItem: (item: Omit<CartItem, 'tokenCount' | 'heldAt'> & { tokenCount?: number }) => void;
  removeItem: (projectId: string) => void;
  setTokenCount: (projectId: string, tokenCount: number) => void;
  clearCart: () => void;
  /**
   * Drop browse-cart lines older than the hold TTL and clear a committed batch
   * whose reservation window has elapsed. Returns how many lines were removed.
   */
  purgeExpiredHolds: (nowMs?: number) => { removedItems: number; clearedBatch: boolean };
  commitBatch: (batchId: string, projectIds: string[], expiresAtMs?: number) => void;
  /** Drop what that batch paid for, keeping anything added afterwards. */
  settleCommittedBatch: (batchId: string) => void;
  reconcileInventory: (
    rows: Array<{ projectId: string; availableTokens: number; pricePerTokenUsd: number }>
  ) => void;
  totalUsd: () => number;
  itemCount: () => number;
  /** Earliest hold expiry across items + committed batch, or null if empty. */
  nextHoldExpiresAt: () => number | null;
};

function normalizeItem(item: CartItem, nowMs: number): CartItem {
  return {
    ...item,
    heldAt: typeof item.heldAt === 'number' && item.heldAt > 0 ? item.heldAt : nowMs
  };
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      committedBatch: null,
      addItem: (item) => {
        const now = Date.now();
        const tokenCount = Math.max(1, Math.min(item.tokenCount ?? 1, item.availableTokens));
        set((state) => {
          const existing = state.items.find((row) => row.projectId === item.projectId);
          if (existing) {
            const nextCount = Math.min(existing.tokenCount + tokenCount, item.availableTokens);
            return {
              items: state.items.map((row) =>
                row.projectId === item.projectId
                  ? { ...row, ...item, tokenCount: nextCount, heldAt: now }
                  : row
              )
            };
          }
          return {
            items: [...state.items, { ...item, tokenCount, heldAt: now }]
          };
        });
      },
      removeItem: (projectId) => {
        set((state) => ({ items: state.items.filter((row) => row.projectId !== projectId) }));
      },
      setTokenCount: (projectId, tokenCount) => {
        const now = Date.now();
        set((state) => ({
          items: state.items.map((row) => {
            if (row.projectId !== projectId) {
              return row;
            }
            const next = Math.max(1, Math.min(tokenCount, row.availableTokens));
            return { ...row, tokenCount: next, heldAt: now };
          })
        }));
      },
      clearCart: () => set({ items: [], committedBatch: null }),
      purgeExpiredHolds: (nowMs = Date.now()) => {
        const state = get();
        let keptItems = state.items.filter((row) => !isCartHoldExpired(row.heldAt, nowMs));

        let clearedBatch = false;
        let nextBatch = state.committedBatch;
        if (nextBatch) {
          const batchExpired = nextBatch.expiresAt
            ? nowMs >= nextBatch.expiresAt
            : isCartHoldExpired(nextBatch.heldAt, nowMs);
          if (batchExpired) {
            // Reservation is gone — drop the lines that were handed to checkout
            // so the cart does not keep looking unpaid after supply returns.
            const reserved = new Set(nextBatch.projectIds);
            keptItems = keptItems.filter((row) => !reserved.has(row.projectId));
            nextBatch = null;
            clearedBatch = true;
          }
        }

        const removedItems = state.items.length - keptItems.length;
        if (removedItems > 0 || clearedBatch) {
          set({ items: keptItems, committedBatch: nextBatch });
        }

        return { removedItems, clearedBatch };
      },
      commitBatch: (batchId, projectIds, expiresAtMs) =>
        set({
          committedBatch: {
            batchId,
            projectIds,
            heldAt: Date.now(),
            expiresAt: expiresAtMs ?? cartHoldExpiresAt()
          }
        }),
      settleCommittedBatch: (batchId) => {
        set((state) => {
          if (state.committedBatch?.batchId !== batchId) {
            return state;
          }
          /**
           * Only what that batch paid for. Buying one more of something you
           * already own is a normal thing to do, so an item added after the
           * handover has to survive.
           */
          const paid = new Set(state.committedBatch.projectIds);
          return {
            items: state.items.filter((row) => !paid.has(row.projectId)),
            committedBatch: null
          };
        });
      },
      reconcileInventory: (rows) => {
        const byProject = new Map(rows.map((row) => [row.projectId, row]));
        set((state) => {
          const nextItems = state.items
            .map((item) => {
              const fresh = byProject.get(item.projectId);
              if (!fresh) {
                return item;
              }
              const availableTokens = Math.max(0, fresh.availableTokens);
              const tokenCount = Math.min(item.tokenCount, Math.max(1, availableTokens));
              return {
                ...item,
                availableTokens,
                pricePerTokenUsd: fresh.pricePerTokenUsd,
                tokenCount: availableTokens > 0 ? tokenCount : 0
              };
            })
            .filter((item) => item.availableTokens > 0 && item.tokenCount > 0);

          return { items: nextItems };
        });
      },
      totalUsd: () =>
        get().items.reduce((sum, row) => sum + row.pricePerTokenUsd * row.tokenCount, 0),
      itemCount: () => get().items.reduce((sum, row) => sum + row.tokenCount, 0),
      nextHoldExpiresAt: () => {
        const { items, committedBatch } = get();
        const times: number[] = items.map((row) => row.heldAt + CART_HOLD_TTL_MS);
        if (committedBatch) {
          times.push(committedBatch.expiresAt ?? committedBatch.heldAt + CART_HOLD_TTL_MS);
        }
        if (!times.length) {
          return null;
        }
        return Math.min(...times);
      }
    }),
    {
      name: 'sanova-marketplace-cart',
      version: 2,
      migrate: (persisted) => {
        const now = Date.now();
        const state = (persisted ?? {}) as {
          items?: CartItem[];
          committedBatch?: CommittedCartBatch | null;
        };
        return {
          items: (state.items ?? []).map((item) => normalizeItem(item, now)),
          committedBatch: state.committedBatch
            ? {
                ...state.committedBatch,
                heldAt:
                  typeof state.committedBatch.heldAt === 'number' && state.committedBatch.heldAt > 0
                    ? state.committedBatch.heldAt
                    : now,
                expiresAt:
                  typeof state.committedBatch.expiresAt === 'number'
                    ? state.committedBatch.expiresAt
                    : cartHoldExpiresAt(
                        typeof state.committedBatch.heldAt === 'number'
                          ? state.committedBatch.heldAt
                          : now
                      )
              }
            : null
        };
      }
    }
  )
);
