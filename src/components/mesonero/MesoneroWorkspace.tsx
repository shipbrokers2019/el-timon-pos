import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  Clock,
  ReceiptText,
  Umbrella,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import {
  isSoundMuted,
  playOrderReadyChime,
  setSoundMuted,
} from '../../services/soundService';
import { usePos } from '../../store/PosProvider';
import type { Location, Zone } from '../../types/pos';
import {
  getElapsedMinutes,
  getWaiterBadgeClass,
  isLocationKitchenReady,
} from '../timeUtils';
import { OrderComposer } from './OrderComposer';

const STATUS_BADGES: Record<Location['status'], { label: string; className: string }> = {
  libre: {
    label: 'Libre',
    className: 'bg-[#047857]/12 text-[#047857] border border-[#047857]/30',
  },
  ocupada: {
    label: 'Ocupada',
    className: 'bg-[#0E7490] text-white border border-[#0E7490]',
  },
  por_cobrar: {
    label: 'Por cobrar',
    className: 'bg-[#B45309] text-white border border-[#B45309]',
  },
};

export function MesoneroWorkspace() {
  const { state, acknowledgeKitchenReady } = usePos();
  const [activeZone, setActiveZone] = useState<Zone>('mesas');
  const [selectedLocationId, setSelectedLocationId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [muted, setMuted] = useState<boolean>(() => isSoundMuted());
  const seenReadyIdsRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const mesas = useMemo(
    () =>
      state.locations
        .filter((loc) => loc.zone === 'mesas')
        .sort((a, b) => a.number - b.number),
    [state.locations],
  );

  const toldos = useMemo(
    () =>
      state.locations
        .filter((loc) => loc.zone === 'toldos')
        .sort((a, b) => a.number - b.number),
    [state.locations],
  );

  const userNameById = useMemo(
    () => new Map(state.users.map((u) => [u.id, u.name])),
    [state.users],
  );

  const orderedMesoneroIds = useMemo(
    () =>
      state.users
        .filter((u) => u.role === 'mesonero')
        .map((u) => u.id)
        .sort(),
    [state.users],
  );

  const openOrderById = useMemo(() => {
    const map = new Map<
      string,
      { openedAt: string; waiterId: string; waiterName: string; hasPreFactura: boolean }
    >();
    for (const order of state.orders) {
      if (order.status === 'abierta') {
        map.set(order.id, {
          openedAt: order.openedAt,
          waiterId: order.waiterId,
          waiterName: userNameById.get(order.waiterId) ?? order.waiterName,
          hasPreFactura: Boolean(order.preFactura),
        });
      }
    }
    return map;
  }, [state.orders, userNameById]);

  const visibleLocations = activeZone === 'mesas' ? mesas : toldos;

  const readyLocations = useMemo(
    () =>
      state.locations.filter((loc) => isLocationKitchenReady(loc, state.comandas)),
    [state.comandas, state.locations],
  );

  // Sound alert when a table/toldo newly becomes kitchen-ready
  useEffect(() => {
    const readyIds = new Set(readyLocations.map((loc) => loc.id));
    if (seenReadyIdsRef.current === null) {
      seenReadyIdsRef.current = readyIds;
      return;
    }
    let hasNew = false;
    for (const id of readyIds) {
      if (!seenReadyIdsRef.current.has(id)) {
        hasNew = true;
        break;
      }
    }
    seenReadyIdsRef.current = readyIds;
    if (hasNew && !muted) {
      playOrderReadyChime();
    }
  }, [muted, readyLocations]);

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    setSoundMuted(next);
    if (!next) {
      playOrderReadyChime();
    }
  };

  const selectedLocation = useMemo(
    () => state.locations.find((loc) => loc.id === selectedLocationId) ?? null,
    [selectedLocationId, state.locations],
  );

  return (
    <main className="min-h-[calc(100vh-4rem)] bg-[#FAF8F4] text-[#0F2A36] p-4 sm:p-6">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Prominent kitchen-ready notification banner across all zones */}
        {readyLocations.length > 0 && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-2xl bg-[#047857] text-white p-4 shadow-md space-y-2.5"
          >
            <div className="flex items-center gap-2 text-sm sm:text-base font-extrabold">
              <BellRing className="h-5 w-5 shrink-0 animate-bounce" aria-hidden="true" />
              <span>
                ¡Orden lista en cocina! ({readyLocations.length}{' '}
                {readyLocations.length === 1 ? 'ubicación lista' : 'ubicaciones listas'} para llevar)
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {readyLocations.map((loc) => (
                <div
                  key={loc.id}
                  className="inline-flex items-center gap-2 rounded-xl bg-white/15 border border-white/25 pl-3 pr-1.5 py-1.5"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveZone(loc.zone);
                      setSelectedLocationId(loc.id);
                    }}
                    className="text-sm font-extrabold underline-offset-2 hover:underline cursor-pointer"
                  >
                    {loc.label}
                  </button>
                  <button
                    type="button"
                    onClick={() => void acknowledgeKitchenReady(loc.id)}
                    className="min-h-9 px-2.5 rounded-lg bg-white text-[#047857] hover:bg-emerald-50 text-xs font-extrabold cursor-pointer"
                  >
                    Confirmar entrega
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
        {/* Zone tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex gap-2" role="tablist" aria-label="Zonas del local">
            <button
              type="button"
              role="tab"
              aria-selected={activeZone === 'mesas'}
              onClick={() => setActiveZone('mesas')}
              className={`min-h-12 px-4 rounded-xl border text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                activeZone === 'mesas'
                  ? 'bg-[#0E7490] border-[#0E7490] text-white'
                  : 'bg-[#F2EDE4] border-[#0F2A36]/15 text-[#0F2A36] hover:bg-white'
              }`}
            >
              <UtensilsCrossed className="h-4 w-4" aria-hidden="true" />
              <span className="tabular-nums">Mesas ({mesas.length})</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeZone === 'toldos'}
              onClick={() => setActiveZone('toldos')}
              className={`min-h-12 px-4 rounded-xl border text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                activeZone === 'toldos'
                  ? 'bg-[#0E7490] border-[#0E7490] text-white'
                  : 'bg-[#F2EDE4] border-[#0F2A36]/15 text-[#0F2A36] hover:bg-white'
              }`}
            >
              <Umbrella className="h-4 w-4" aria-hidden="true" />
              <span className="tabular-nums">Toldos Playa ({toldos.length})</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleToggleMute}
            aria-pressed={!muted}
            title={muted ? 'Activar sonido de cocina lista' : 'Silenciar alertas sonoras'}
            className={`min-h-11 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              muted
                ? 'bg-[#F2EDE4] border-[#0F2A36]/15 text-[#0F2A36]/60'
                : 'bg-white border-[#047857]/35 text-[#047857]'
            }`}
          >
            {muted ? (
              <VolumeX className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Volume2 className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{muted ? 'Silencio' : 'Sonido'}</span>
          </button>
        </div>

        {/* Location grid + OrderComposer split layout */}
        <div
          className={`grid gap-5 items-start ${
            selectedLocation ? 'grid-cols-1 lg:grid-cols-[minmax(0,1fr)_420px]' : 'grid-cols-1'
          }`}
        >
          <section
            aria-label={activeZone === 'mesas' ? 'Mesas' : 'Toldos Playa'}
            className="min-w-0"
          >
            <div
              className={`grid gap-3 ${
                selectedLocation
                  ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3'
                  : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5'
              }`}
            >
              {visibleLocations.map((loc) => {
                const badge = STATUS_BADGES[loc.status];
                const activeOrder = loc.activeOrderId
                  ? openOrderById.get(loc.activeOrderId)
                  : undefined;
                const elapsedMin = activeOrder
                  ? getElapsedMinutes(activeOrder.openedAt, nowMs)
                  : null;
                const isSelected = selectedLocation?.id === loc.id;

                return (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => setSelectedLocationId(loc.id)}
                    className={`min-h-28 p-3.5 rounded-2xl border text-left flex flex-col justify-between gap-2 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-white border-[#0E7490] ring-2 ring-[#0E7490]/30'
                        : loc.status === 'libre'
                          ? 'bg-[#F2EDE4] hover:bg-white border-[#0F2A36]/15'
                          : 'bg-white hover:bg-[#FAF8F4] border-[#0F2A36]/25'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-base font-extrabold text-[#0F2A36] leading-tight">
                        {loc.label}
                      </span>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-bold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isLocationKitchenReady(loc, state.comandas) && (
                          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#047857] text-white text-[11px] font-bold">
                            <BellRing className="h-3 w-3" aria-hidden="true" />
                            <span>Listo en cocina</span>
                          </div>
                        )}

                        {loc.status !== 'libre' &&
                          (loc.preFacturaReady || activeOrder?.hasPreFactura) && (
                          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#0E7490] text-white text-[11px] font-bold">
                            <ReceiptText className="h-3 w-3" aria-hidden="true" />
                            <span>Pre-factura lista</span>
                          </div>
                        )}

                        {loc.pendingSync && (
                          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#B45309]/15 border border-[#B45309]/35 text-[#78350F] text-[11px] font-bold">
                            <WifiOff className="h-3 w-3" aria-hidden="true" />
                            <span>Pendiente Wi-Fi</span>
                          </div>
                        )}
                      </div>

                      {loc.status !== 'libre' && (elapsedMin !== null || activeOrder?.waiterName) && (
                        <div className="flex items-center justify-between gap-2 text-xs">
                          {elapsedMin !== null ? (
                            <span className="shrink-0 inline-flex items-center gap-1 font-semibold text-[#0F2A36]/75 tabular-nums">
                              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{elapsedMin} min</span>
                            </span>
                          ) : (
                            <span />
                          )}
                          {activeOrder?.waiterName && (
                            <span
                              className={`max-w-[65%] truncate text-right text-xs font-extrabold ${getWaiterBadgeClass(
                                activeOrder.waiterId || activeOrder.waiterName,
                                orderedMesoneroIds,
                              )}`}
                            >
                              {activeOrder.waiterName}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {selectedLocation && (
            <OrderComposer
              key={selectedLocation.id}
              location={selectedLocation}
              onClose={() => setSelectedLocationId(null)}
            />
          )}
        </div>
      </div>
    </main>
  );
}
