import type { Comanda, Location } from '../types/pos';

const WAITER_BADGE_PALETTE: readonly string[] = [
  'text-[#0E7490]', // Cyan
  'text-[#6D28D9]', // Violet
  'text-[#C2410C]', // Orange
  'text-[#047857]', // Emerald
  'text-[#BE185D]', // Rose
  'text-[#1D4ED8]', // Royal Blue
  'text-[#A16207]', // Ochre Gold
  'text-[#4338CA]', // Indigo
  'text-[#0F766E]', // Deep Teal
  'text-[#991B1B]', // Crimson
];

/**
 * Returns a deterministic, collision-free color badge class for a waiter.
 * When `orderedWaiterIds` (sorted mesonero IDs) is provided, assigns colors sequentially
 * so every active waiter gets a guaranteed distinct color across both Mesonero and Caja.
 */
export function getWaiterBadgeClass(
  waiterKey: string,
  orderedWaiterIds?: readonly string[],
): string {
  if (orderedWaiterIds && orderedWaiterIds.length > 0) {
    const idx = orderedWaiterIds.indexOf(waiterKey);
    if (idx !== -1) {
      return WAITER_BADGE_PALETTE[idx % WAITER_BADGE_PALETTE.length];
    }
  }
  const clean = waiterKey.trim().toLowerCase();
  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  }
  return WAITER_BADGE_PALETTE[hash % WAITER_BADGE_PALETTE.length];
}

/**
 * Computes non-negative whole elapsed minutes since an ISO-8601 timestamp.
 */
export function getElapsedMinutes(isoTimestamp: string, nowMs: number): number {
  const parsedMs = Date.parse(isoTimestamp);
  if (Number.isNaN(parsedMs)) {
    return 0;
  }
  return Math.max(0, Math.floor((nowMs - parsedMs) / 60000));
}

/**
 * Determines whether an occupied location has an unacknowledged ready comanda from Cocina.
 * Relies on both `location.kitchenReadyAlert` and actual `comandas` with `status === 'lista'`
 * newer than `location.updatedAt` (acknowledgement timestamp), so Mesonero/Caja tablets
 * never miss a ready alert even across tab switches, reloads, or missed snapshot transitions.
 */
export function isLocationKitchenReady(location: Location, comandas: Comanda[]): boolean {
  if (location.status !== 'ocupada' || location.preFacturaReady === true) {
    return false;
  }
  if (location.kitchenReadyAlert === true) {
    return true;
  }
  if (!location.activeOrderId) {
    return false;
  }
  const ackMs = location.updatedAt ? Date.parse(location.updatedAt) : NaN;
  return comandas.some((comanda) => {
    if (
      comanda.orderId !== location.activeOrderId ||
      comanda.isVoidAlert === true ||
      comanda.status !== 'lista'
    ) {
      return false;
    }
    const readyAt = comanda.completedAt ?? comanda.updatedAt;
    const readyMs = Date.parse(readyAt);
    if (Number.isNaN(readyMs)) {
      return false;
    }
    return Number.isNaN(ackMs) || readyMs > ackMs;
  });
}
