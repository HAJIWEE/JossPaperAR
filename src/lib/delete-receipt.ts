/**
 * delete-receipt.ts — the pure state rules for the post-delete receipt (SCRUM-303).
 *
 * Turns the three counts `delete_my_data()` reports (`verified_zero_rows`, `rows_left_behind`,
 * `storage_queued`) into the receipt's lines. No React, no network: `check:lib` §48 asserts
 * every state, including the two the RPC can omit.
 */

import type { DeleteReceipt } from './account-api.ts';

/** `deleted` only when the server verified zero rows left behind; anything else is `incomplete`. */
export type ReceiptOutcome = 'deleted' | 'incomplete';

/** `zero` = none left behind · `left` = a positive count · `unknown` = no verified count. */
export type ReceiptRowsState = 'zero' | 'left' | 'unknown';

/** `count` = a known object count (0 included) · `one` = exactly 1 · `unknown` = no count in the payload. */
export type ReceiptPhotosState = 'count' | 'one' | 'unknown';

/** The rows line's state; a `zero` reading requires the server's own `verified_zero_rows` flag. */
export function receiptRowsState(receipt: DeleteReceipt): ReceiptRowsState {
  if (receipt.verifiedZeroRows && receipt.rowsLeftBehind === 0) return 'zero';
  if (receipt.rowsLeftBehind > 0) return 'left';
  return 'unknown';
}

/** `deleted` only when the rows line reads `zero`. */
export function receiptOutcome(receipt: DeleteReceipt): ReceiptOutcome {
  return receiptRowsState(receipt) === 'zero' ? 'deleted' : 'incomplete';
}

/** The photos line's state; `storageQueued < 0` (no count in the payload) is `unknown`, never 0. */
export function receiptPhotosState(receipt: DeleteReceipt): ReceiptPhotosState {
  if (receipt.storageQueued < 0) return 'unknown';
  if (receipt.storageQueued === 1) return 'one';
  return 'count';
}
