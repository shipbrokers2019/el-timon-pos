import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  DollarSign,
  Pencil,
  Percent,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { formatIvaPercent, resolveIvaRate } from '../../domain/currency';
import { usePos } from '../../store/PosProvider';
import type { MenuCategory, MenuItem, Role, UserProfile } from '../../types/pos';

const CATEGORIES: readonly MenuCategory[] = [
  'Platos',
  'Entradas',
  'Bebidas',
  'Cócteles',
  'Extras',
];

const ROLE_LABELS: Record<Role, string> = {
  mesonero: 'Mesonero',
  cocina: 'Cocina',
  caja_admin: 'Caja / Admin',
};

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' });
}

export function SettingsView() {
  const {
    state,
    currentUser,
    isOnline,
    isSyncingBcvRate,
    bcvSyncError,
    syncBcvRate,
    updateExchangeRate,
    updateIvaRate,
    saveMenuItem,
    deleteMenuItem,
    saveUser,
    deleteUser,
    savePrinterConfig,
    createTestPrintJob,
    resetDemoData,
  } = usePos();

  // Exchange rate form
  const [rateInput, setRateInput] = useState<string>(
    String(state.settings.exchangeRate),
  );
  useEffect(() => {
    setRateInput(String(state.settings.exchangeRate));
  }, [state.settings.exchangeRate]);

  // IVA rate form (displayed & edited in percentage, e.g. 16 for 16%)
  const activeIvaRate = resolveIvaRate(state.settings.ivaRate);
  const [ivaPercentInput, setIvaPercentInput] = useState<string>(() =>
    String(Math.round(activeIvaRate * 10000) / 100),
  );
  useEffect(() => {
    setIvaPercentInput(String(Math.round(activeIvaRate * 10000) / 100));
  }, [activeIvaRate]);

  // Menu inline edits (price drafts)
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [confirmingDeleteMenuId, setConfirmingDeleteMenuId] = useState<string | null>(null);
  const [newMenuName, setNewMenuName] = useState('');
  const [newMenuCategory, setNewMenuCategory] = useState<MenuCategory>('Platos');
  const [newMenuPrice, setNewMenuPrice] = useState('');
  const [newMenuSendsToKitchen, setNewMenuSendsToKitchen] = useState(true);

  // New user form
  const [newUserName, setNewUserName] = useState('');
  const [newUserRole, setNewUserRole] = useState<Role>('mesonero');
  const [newUserPin, setNewUserPin] = useState('');

  // Inline user editing & deletion
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserRole, setEditUserRole] = useState<Role>('mesonero');
  const [editUserPin, setEditUserPin] = useState('');
  const [confirmingDeleteUserId, setConfirmingDeleteUserId] = useState<string | null>(null);

  // Printer & restaurant fiscal config form
  const [restaurantName, setRestaurantName] = useState(
    state.settings.printer.restaurantName,
  );
  const [restaurantRif, setRestaurantRif] = useState(
    state.settings.printer.restaurantRif ?? '',
  );
  const [restaurantPhone, setRestaurantPhone] = useState(
    state.settings.printer.restaurantPhone ?? '',
  );
  const [restaurantAddress, setRestaurantAddress] = useState(
    state.settings.printer.restaurantAddress ?? '',
  );
  const [printerIp, setPrinterIp] = useState(state.settings.printer.ip);
  const [printerPort, setPrinterPort] = useState(String(state.settings.printer.port));
  const [autoPrintKitchen, setAutoPrintKitchen] = useState(
    state.settings.printer.autoPrintFromKitchen,
  );
  const [lanFallback, setLanFallback] = useState(
    state.settings.printer.lanFallbackEnabled,
  );

  useEffect(() => {
    setRestaurantName(state.settings.printer.restaurantName);
    setRestaurantRif(state.settings.printer.restaurantRif ?? '');
    setRestaurantPhone(state.settings.printer.restaurantPhone ?? '');
    setRestaurantAddress(state.settings.printer.restaurantAddress ?? '');
    setPrinterIp(state.settings.printer.ip);
    setPrinterPort(String(state.settings.printer.port));
    setAutoPrintKitchen(state.settings.printer.autoPrintFromKitchen);
    setLanFallback(state.settings.printer.lanFallbackEnabled);
  }, [state.settings.printer]);

  const [confirmingReset, setConfirmingReset] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const handleSaveRate = async () => {
    setErrorMessage(null);
    setFeedbackMessage(null);
    const parsed = Number(rateInput.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setErrorMessage('Ingresa una tasa válida mayor que 0.');
      return;
    }
    try {
      await updateExchangeRate(parsed, 'Manual');
      setFeedbackMessage(
        `Tasa manual guardada en 1 USD = ${parsed.toFixed(2)} Bs. Las cuentas ya cerradas conservan su tasa histórica.`,
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Error al actualizar la tasa.');
    }
  };

  const handleSyncBcv = async () => {
    setErrorMessage(null);
    setFeedbackMessage(null);
    const result = await syncBcvRate();
    if (result) {
      setFeedbackMessage(
        `Tasa sincronizada desde ${result.source}: 1 USD = ${result.rate.toFixed(2)} Bs.`,
      );
    }
  };

  const handleSaveIvaRate = async (overridePct?: number) => {
    setErrorMessage(null);
    setFeedbackMessage(null);
    const parsedPct =
      overridePct !== undefined ? overridePct : Number(ivaPercentInput.replace(',', '.'));
    if (!Number.isFinite(parsedPct) || parsedPct < 0 || parsedPct > 100) {
      setErrorMessage('Ingresa un porcentaje de IVA válido entre 0% y 100%.');
      return;
    }
    try {
      const decimalRate = Math.round(parsedPct * 100) / 10000;
      await updateIvaRate(decimalRate);
      setIvaPercentInput(String(Math.round(decimalRate * 10000) / 100));
      setFeedbackMessage(
        `IVA actualizado a ${formatIvaPercent(decimalRate)}. Se aplica a las cuentas abiertas y futuras; las cerradas conservan su IVA histórico.`,
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Error al actualizar el IVA.');
    }
  };

  const handleSaveMenuPrice = async (item: MenuItem) => {
    setErrorMessage(null);
    setFeedbackMessage(null);
    const raw = priceDrafts[item.id] ?? String(item.priceUsd);
    const parsed = Number(raw.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setErrorMessage(`Precio inválido para ${item.name}.`);
      return;
    }
    try {
      await saveMenuItem({ ...item, priceUsd: parsed });
      setPriceDrafts((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      setFeedbackMessage(`Precio de "${item.name}" actualizado a $${parsed.toFixed(2)}.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'No se pudo actualizar el producto.');
    }
  };

  const handleToggleKitchenFlag = async (item: MenuItem) => {
    setErrorMessage(null);
    try {
      await saveMenuItem({ ...item, sendsToKitchen: !item.sendsToKitchen });
      setFeedbackMessage(
        `"${item.name}" ahora ${!item.sendsToKitchen ? 'envía a cocina' : 'es entrega directa (barra/extra)'}.`,
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'No se pudo actualizar el producto.');
    }
  };

  const handleChangeMenuCategory = async (item: MenuItem, category: MenuCategory) => {
    setErrorMessage(null);
    setFeedbackMessage(null);
    try {
      await saveMenuItem({ ...item, category });
      setFeedbackMessage(`Categoría de "${item.name}" cambiada a ${category}.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'No se pudo cambiar la categoría.');
    }
  };

  const handleAddMenuItem = async () => {
    setErrorMessage(null);
    setFeedbackMessage(null);
    const name = newMenuName.trim();
    const price = Number(newMenuPrice.replace(',', '.'));
    if (!name) {
      setErrorMessage('El nombre del producto es obligatorio.');
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      setErrorMessage('El precio en USD debe ser mayor que 0.');
      return;
    }
    try {
      await saveMenuItem({
        name,
        category: newMenuCategory,
        priceUsd: price,
        sendsToKitchen: newMenuSendsToKitchen,
        outOfStock: false,
        recipe: [],
      });
      setNewMenuName('');
      setNewMenuPrice('');
      setFeedbackMessage(`Producto "${name}" agregado al menú.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'No se pudo agregar el producto.');
    }
  };

  const handleDeleteMenuItem = async (item: MenuItem) => {
    setErrorMessage(null);
    setFeedbackMessage(null);
    try {
      await deleteMenuItem(item.id);
      setConfirmingDeleteMenuId(null);
      setFeedbackMessage(`Producto "${item.name}" eliminado del menú.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'No se pudo eliminar el producto.');
      setConfirmingDeleteMenuId(null);
    }
  };

  const handleAddUser = async () => {
    setErrorMessage(null);
    setFeedbackMessage(null);
    const name = newUserName.trim();
    const pin = newUserPin.trim();
    if (!name) {
      setErrorMessage('El nombre del usuario es obligatorio.');
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      setErrorMessage('El PIN debe tener exactamente 4 dígitos numéricos.');
      return;
    }
    if (state.users.some((u) => u.pin === pin)) {
      setErrorMessage('Ese PIN ya está asignado a otro usuario.');
      return;
    }
    try {
      await saveUser({ name, role: newUserRole, pin, active: true });
      setNewUserName('');
      setNewUserPin('');
      setFeedbackMessage(`Usuario "${name}" creado con rol ${ROLE_LABELS[newUserRole]}.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'No se pudo crear el usuario.');
    }
  };

  const handleToggleUserActive = async (user: UserProfile) => {
    setErrorMessage(null);
    try {
      await saveUser({ ...user, active: !user.active });
      setFeedbackMessage(
        `Usuario "${user.name}" ${!user.active ? 'activado' : 'desactivado'}.`,
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'No se pudo actualizar el usuario.');
    }
  };

  const startEditUser = (user: UserProfile) => {
    setErrorMessage(null);
    setFeedbackMessage(null);
    setConfirmingDeleteUserId(null);
    setEditingUserId(user.id);
    setEditUserName(user.name);
    setEditUserRole(user.role);
    setEditUserPin(user.pin);
  };

  const cancelEditUser = () => {
    setEditingUserId(null);
  };

  const activeAdminCount = state.users.filter(
    (u) => u.role === 'caja_admin' && u.active,
  ).length;

  const getDeleteBlockedReason = (user: UserProfile): string | null => {
    if (currentUser?.id === user.id) {
      return 'No puedes eliminar tu propia sesión activa.';
    }
    if (user.role === 'caja_admin' && user.active && activeAdminCount <= 1) {
      return 'No se puede eliminar el último administrador activo.';
    }
    return null;
  };

  const handleDeleteUser = async (user: UserProfile) => {
    setErrorMessage(null);
    setFeedbackMessage(null);
    const blockedReason = getDeleteBlockedReason(user);
    if (blockedReason) {
      setErrorMessage(blockedReason);
      setConfirmingDeleteUserId(null);
      return;
    }
    try {
      await deleteUser(user.id);
      if (editingUserId === user.id) {
        setEditingUserId(null);
      }
      setConfirmingDeleteUserId(null);
      setFeedbackMessage(`Usuario "${user.name}" eliminado.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'No se pudo eliminar el usuario.');
      setConfirmingDeleteUserId(null);
    }
  };

  const handleSaveEditUser = async (user: UserProfile) => {
    setErrorMessage(null);
    setFeedbackMessage(null);
    const name = editUserName.trim();
    const pin = editUserPin.trim();
    if (!name) {
      setErrorMessage('El nombre del usuario es obligatorio.');
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      setErrorMessage('El PIN debe tener exactamente 4 dígitos numéricos.');
      return;
    }
    if (state.users.some((u) => u.id !== user.id && u.pin === pin)) {
      setErrorMessage('Ese PIN ya está asignado a otro usuario.');
      return;
    }
    try {
      await saveUser({ ...user, name, role: editUserRole, pin });
      setEditingUserId(null);
      setFeedbackMessage(`Usuario "${name}" actualizado (PIN: ${pin}).`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'No se pudo actualizar el usuario.');
    }
  };

  const handleSavePrinter = async () => {
    setErrorMessage(null);
    setFeedbackMessage(null);
    const port = Number(printerPort);
    if (!restaurantName.trim() || !printerIp.trim() || !Number.isInteger(port) || port <= 0) {
      setErrorMessage('Verifica el nombre del restaurante, IP y puerto TCP.');
      return;
    }
    try {
      await savePrinterConfig({
        restaurantName: restaurantName.trim(),
        ...(restaurantRif.trim() ? { restaurantRif: restaurantRif.trim() } : {}),
        ...(restaurantPhone.trim() ? { restaurantPhone: restaurantPhone.trim() } : {}),
        ...(restaurantAddress.trim() ? { restaurantAddress: restaurantAddress.trim() } : {}),
        ip: printerIp.trim(),
        port,
        autoPrintFromKitchen: autoPrintKitchen,
        lanFallbackEnabled: lanFallback,
      });
      setFeedbackMessage('Configuración del restaurante e impresora 80 mm guardada.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'No se pudo guardar la impresora.');
    }
  };

  const handleResetDemo = async () => {
    setErrorMessage(null);
    setFeedbackMessage(null);
    try {
      await resetDemoData();
      setPriceDrafts({});
      setConfirmingReset(false);
      setFeedbackMessage('Datos de demostración restablecidos correctamente.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'No se pudo restablecer.');
    }
  };

  return (
    <div className="space-y-6">
      {errorMessage && (
        <p
          role="alert"
          className="p-3.5 rounded-xl bg-red-50 border border-[#B91C1C]/35 text-sm font-semibold text-[#B91C1C] flex items-center gap-2"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </p>
      )}

      {feedbackMessage && (
        <p
          role="status"
          className="p-3.5 rounded-xl bg-[#047857]/10 border border-[#047857]/35 text-sm font-semibold text-[#047857] flex items-center gap-2"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{feedbackMessage}</span>
        </p>
      )}

      {/* 1. Tasa del día (BCV automática + respaldo manual) */}
      <section className="bg-white border border-[#E5DFD3] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 bg-[#F2EDE4] border-b border-[#E5DFD3] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <DollarSign className="h-4 w-4 text-[#0E7490]" aria-hidden="true" />
            <h2 className="text-base font-extrabold text-[#0F2A36]">Tasa BCV (Bs / USD)</h2>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-[#0E7490]/12 text-[#0E7490] text-xs font-bold">
            Fuente: {state.settings.exchangeRateSource ?? 'BCV automático'}
          </span>
        </div>

        <div className="p-5 space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-full sm:w-64">
              <label
                htmlFor="exchange-rate-input"
                className="block text-xs font-bold text-[#0F2A36] mb-1"
              >
                Tasa del día (Bs / USD)
              </label>
              <input
                id="exchange-rate-input"
                type="number"
                step="0.01"
                min="0.01"
                value={rateInput}
                onChange={(e) => setRateInput(e.target.value)}
                className="w-full min-h-12 px-3.5 rounded-xl border border-[#E5DFD3] bg-[#FAF8F4] text-base font-extrabold text-[#0F2A36] tabular-nums focus:outline-2 focus:outline-[#0E7490]"
              />
            </div>

            <button
              type="button"
              disabled={!isOnline || isSyncingBcvRate}
              onClick={() => void handleSyncBcv()}
              className="min-h-12 px-5 rounded-xl bg-[#0E7490] hover:bg-[#0B5E75] disabled:opacity-50 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed"
            >
              <RefreshCw
                className={`h-4 w-4 ${isSyncingBcvRate ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>
                {isSyncingBcvRate ? 'Consultando BCV...' : 'Actualizar desde BCV'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void handleSaveRate()}
              className="min-h-12 px-5 rounded-xl bg-white hover:bg-[#FAF8F4] border border-[#E5DFD3] text-[#0F2A36] text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>Guardar tasa</span>
            </button>
          </div>

          {bcvSyncError && (
            <p className="text-xs font-semibold text-[#B45309]">{bcvSyncError}</p>
          )}

          <p className="text-xs font-medium text-[#0F2A36]/70 tabular-nums">
            Última actualización: {formatTimestamp(state.settings.exchangeRateUpdatedAt)}. La app consulta automáticamente la tasa oficial del BCV al iniciar y cada 30 minutos; si estás sin internet, conserva la última tasa guardada. Cambiar la tasa actualiza únicamente las cuentas abiertas; las cuentas cerradas mantienen su tasa histórica.
          </p>
        </div>
      </section>

      {/* 1b. Impuesto IVA (%) */}
      <section className="bg-white border border-[#E5DFD3] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 bg-[#F2EDE4] border-b border-[#E5DFD3] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Percent className="h-4 w-4 text-[#0E7490]" aria-hidden="true" />
            <h2 className="text-base font-extrabold text-[#0F2A36]">Tasa de IVA (%)</h2>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-[#0E7490]/12 text-[#0E7490] text-xs font-bold tabular-nums">
            Actual: {formatIvaPercent(activeIvaRate)}
          </span>
        </div>

        <div className="p-5 space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-full sm:w-48">
              <label
                htmlFor="iva-rate-input"
                className="block text-xs font-bold text-[#0F2A36] mb-1"
              >
                Porcentaje de IVA (%)
              </label>
              <input
                id="iva-rate-input"
                type="number"
                step="0.5"
                min="0"
                max="100"
                value={ivaPercentInput}
                onChange={(e) => setIvaPercentInput(e.target.value)}
                className="w-full min-h-12 px-3.5 rounded-xl border border-[#E5DFD3] bg-[#FAF8F4] text-base font-extrabold text-[#0F2A36] tabular-nums focus:outline-2 focus:outline-[#0E7490]"
              />
            </div>

            <button
              type="button"
              onClick={() => void handleSaveIvaRate()}
              className="min-h-12 px-5 rounded-xl bg-[#0E7490] hover:bg-[#0B5E75] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>Guardar IVA</span>
            </button>
          </div>

          <p className="text-xs font-medium text-[#0F2A36]/70">
            Modifica el IVA si cambia la alícuota fiscal (por ejemplo 15%, 16% u 8%, o 0% si es exento). Se aplica automáticamente a las cuentas abiertas, pre-facturas y próximas ventas; las cuentas ya cerradas conservan el IVA con el que fueron cobradas.
          </p>
        </div>
      </section>

      {/* 2. Menú y Precios */}
      <section className="bg-white border border-[#E5DFD3] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 bg-[#F2EDE4] border-b border-[#E5DFD3] flex items-center gap-2">
          <UtensilsCrossed className="h-4 w-4 text-[#0E7490]" aria-hidden="true" />
          <h2 className="text-base font-extrabold text-[#0F2A36]">
            Menú y Precios (Finales USD)
          </h2>
        </div>

        <div className="p-5 space-y-5">
          {/* Add Menu Item */}
          <div className="p-4 rounded-xl bg-[#FAF8F4] border border-[#E5DFD3] space-y-3">
            <h3 className="text-xs font-bold text-[#0F2A36]">Agregar nuevo producto</h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="new-menu-name"
                  className="block text-xs font-semibold text-[#0F2A36] mb-1"
                >
                  Nombre
                </label>
                <input
                  id="new-menu-name"
                  type="text"
                  value={newMenuName}
                  onChange={(e) => setNewMenuName(e.target.value)}
                  placeholder="Ej. Empanadas de cazón"
                  className="w-full min-h-12 px-3 rounded-xl border border-[#E5DFD3] bg-white text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="new-menu-category"
                  className="block text-xs font-semibold text-[#0F2A36] mb-1"
                >
                  Categoría
                </label>
                <select
                  id="new-menu-category"
                  value={newMenuCategory}
                  onChange={(e) => setNewMenuCategory(e.target.value as MenuCategory)}
                  className="w-full min-h-12 px-3 rounded-xl border border-[#E5DFD3] bg-white text-sm font-semibold"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="new-menu-price"
                  className="block text-xs font-semibold text-[#0F2A36] mb-1"
                >
                  Precio USD
                </label>
                <input
                  id="new-menu-price"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={newMenuPrice}
                  onChange={(e) => setNewMenuPrice(e.target.value)}
                  placeholder="0.00"
                  className="w-full min-h-12 px-3 rounded-xl border border-[#E5DFD3] bg-white text-sm font-bold tabular-nums"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-sm font-semibold text-[#0F2A36] cursor-pointer">
                <input
                  type="checkbox"
                  checked={newMenuSendsToKitchen}
                  onChange={(e) => setNewMenuSendsToKitchen(e.target.checked)}
                  className="h-5 w-5 accent-[#0E7490]"
                />
                <span>Enviar a cocina (KDS e impresora 80mm)</span>
              </label>

              <button
                type="button"
                onClick={() => void handleAddMenuItem()}
                className="min-h-12 px-4 rounded-xl bg-[#047857] hover:bg-[#065F46] text-white text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Agregar producto</span>
              </button>
            </div>
          </div>

          {/* Menu list */}
          <div className="overflow-x-auto border border-[#E5DFD3] rounded-xl">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#FAF8F4] border-b border-[#E5DFD3] text-xs font-bold text-[#0F2A36]/80">
                  <th className="py-2.5 px-4">Producto</th>
                  <th className="py-2.5 px-4">Categoría</th>
                  <th className="py-2.5 px-4">Enviar a cocina</th>
                  <th className="py-2.5 px-4">Precio USD</th>
                  <th className="py-2.5 px-4 text-right">Guardar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5DFD3]">
                {state.menu.map((item) => {
                  const draft = priceDrafts[item.id] ?? String(item.priceUsd);
                  return (
                    <tr key={item.id}>
                      <td className="py-2.5 px-4 font-bold text-[#0F2A36]">{item.name}</td>
                      <td className="py-2.5 px-4">
                        <select
                          aria-label={`Categoría de ${item.name}`}
                          value={item.category}
                          onChange={(e) =>
                            void handleChangeMenuCategory(item, e.target.value as MenuCategory)
                          }
                          className="min-h-12 px-3 rounded-xl border border-[#E5DFD3] bg-[#FAF8F4] text-xs font-bold text-[#0F2A36]"
                        >
                          {CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-4">
                        <button
                          type="button"
                          aria-pressed={item.sendsToKitchen}
                          onClick={() => void handleToggleKitchenFlag(item)}
                          className={`min-h-12 px-3 rounded-xl border text-xs font-bold cursor-pointer ${
                            item.sendsToKitchen
                              ? 'bg-[#0E7490] border-[#0E7490] text-white'
                              : 'bg-[#FAF8F4] border-[#E5DFD3] text-[#0F2A36]'
                          }`}
                        >
                          {item.sendsToKitchen ? 'Sí — Cocina' : 'No — Directo'}
                        </button>
                      </td>
                      <td className="py-2.5 px-4">
                        <input
                          type="number"
                          aria-label={`Precio USD de ${item.name}`}
                          step="0.01"
                          min="0.01"
                          value={draft}
                          onChange={(e) =>
                            setPriceDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          className="w-28 min-h-12 px-3 rounded-xl border border-[#E5DFD3] bg-[#FAF8F4] text-sm font-bold tabular-nums"
                        />
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleSaveMenuPrice(item)}
                            className="min-h-12 px-3.5 rounded-xl border border-[#0E7490]/35 bg-[#0E7490]/10 hover:bg-[#0E7490]/20 text-xs font-bold text-[#0E7490] cursor-pointer"
                          >
                            Actualizar
                          </button>
                          {confirmingDeleteMenuId === item.id ? (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleDeleteMenuItem(item)}
                                className="min-h-12 px-3 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-bold cursor-pointer"
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmingDeleteMenuId(null)}
                                className="min-h-12 px-2.5 rounded-xl border border-[#E5DFD3] bg-white text-xs font-bold text-[#0F2A36] cursor-pointer"
                              >
                                No
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              aria-label={`Eliminar ${item.name}`}
                              onClick={() => setConfirmingDeleteMenuId(item.id)}
                              className="min-h-12 min-w-12 px-2.5 rounded-xl border border-[#B91C1C]/30 bg-white hover:bg-red-50 text-[#B91C1C] inline-flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 3. Usuarios y PINs */}
      <section className="bg-white border border-[#E5DFD3] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 bg-[#F2EDE4] border-b border-[#E5DFD3] flex items-center gap-2">
          <Users className="h-4 w-4 text-[#0E7490]" aria-hidden="true" />
          <h2 className="text-base font-extrabold text-[#0F2A36]">Usuarios y PINs</h2>
        </div>

        <div className="p-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end p-4 rounded-xl bg-[#FAF8F4] border border-[#E5DFD3]">
            <div>
              <label
                htmlFor="new-user-name"
                className="block text-xs font-bold text-[#0F2A36] mb-1"
              >
                Nombre
              </label>
              <input
                id="new-user-name"
                type="text"
                value={newUserName}
                onChange={(e) => setNewUserName(e.target.value)}
                placeholder="Ej. Luis (Mesonero)"
                className="w-full min-h-12 px-3 rounded-xl border border-[#E5DFD3] bg-white text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="new-user-role"
                className="block text-xs font-bold text-[#0F2A36] mb-1"
              >
                Rol
              </label>
              <select
                id="new-user-role"
                value={newUserRole}
                onChange={(e) => setNewUserRole(e.target.value as Role)}
                className="w-full min-h-12 px-3 rounded-xl border border-[#E5DFD3] bg-white text-sm font-semibold"
              >
                <option value="mesonero">Mesonero</option>
                <option value="cocina">Cocina</option>
                <option value="caja_admin">Caja / Admin</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="new-user-pin"
                className="block text-xs font-bold text-[#0F2A36] mb-1"
              >
                PIN (4 dígitos)
              </label>
              <input
                id="new-user-pin"
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={newUserPin}
                onChange={(e) => setNewUserPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="4321"
                className="w-full min-h-12 px-3 rounded-xl border border-[#E5DFD3] bg-white text-sm font-bold tabular-nums"
              />
            </div>

            <button
              type="button"
              onClick={() => void handleAddUser()}
              className="min-h-12 px-4 rounded-xl bg-[#047857] hover:bg-[#065F46] text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Crear usuario</span>
            </button>
          </div>

          <ul className="divide-y divide-[#E5DFD3] border border-[#E5DFD3] rounded-xl overflow-hidden">
            {state.users.map((u) => {
              const isEditing = editingUserId === u.id;
              const isConfirmingDelete = confirmingDeleteUserId === u.id;
              const deleteBlockedReason = getDeleteBlockedReason(u);
              return (
                <li key={u.id} className="px-4 py-3 bg-white">
                  {isEditing ? (
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                      <div className="sm:col-span-4">
                        <label
                          htmlFor={`edit-user-name-${u.id}`}
                          className="block text-xs font-bold text-[#0F2A36] mb-1"
                        >
                          Nombre
                        </label>
                        <input
                          id={`edit-user-name-${u.id}`}
                          type="text"
                          value={editUserName}
                          onChange={(e) => setEditUserName(e.target.value)}
                          className="w-full min-h-12 px-3 rounded-xl border border-[#E5DFD3] bg-[#FAF8F4] text-sm font-semibold"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <label
                          htmlFor={`edit-user-role-${u.id}`}
                          className="block text-xs font-bold text-[#0F2A36] mb-1"
                        >
                          Rol
                        </label>
                        <select
                          id={`edit-user-role-${u.id}`}
                          value={editUserRole}
                          onChange={(e) => setEditUserRole(e.target.value as Role)}
                          className="w-full min-h-12 px-3 rounded-xl border border-[#E5DFD3] bg-[#FAF8F4] text-sm font-semibold"
                        >
                          <option value="mesonero">Mesonero</option>
                          <option value="cocina">Cocina</option>
                          <option value="caja_admin">Caja / Admin</option>
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`edit-user-pin-${u.id}`}
                          className="block text-xs font-bold text-[#0F2A36] mb-1"
                        >
                          PIN (4 dígitos)
                        </label>
                        <input
                          id={`edit-user-pin-${u.id}`}
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          value={editUserPin}
                          onChange={(e) =>
                            setEditUserPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                          }
                          className="w-full min-h-12 px-3 rounded-xl border border-[#E5DFD3] bg-[#FAF8F4] text-sm font-bold tabular-nums"
                        />
                      </div>

                      <div className="sm:col-span-3 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSaveEditUser(u)}
                          className="flex-1 min-h-12 px-3 rounded-xl bg-[#047857] hover:bg-[#065F46] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Save className="h-4 w-4" aria-hidden="true" />
                          <span>Guardar</span>
                        </button>
                        <button
                          type="button"
                          onClick={cancelEditUser}
                          aria-label={`Cancelar edición de ${u.name}`}
                          className="min-h-12 px-3 rounded-xl border border-[#E5DFD3] bg-[#FAF8F4] hover:bg-[#F2EDE4] text-[#0F2A36] text-xs font-bold inline-flex items-center justify-center cursor-pointer"
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-[#0F2A36]">{u.name}</p>
                        <p className="text-xs font-semibold text-[#0F2A36]/70 tabular-nums">
                          Rol: {ROLE_LABELS[u.role]} · PIN: {u.pin}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {isConfirmingDelete ? (
                          <>
                            <span className="text-xs font-bold text-[#B91C1C]">
                              ¿Eliminar a {u.name}?
                            </span>
                            <button
                              type="button"
                              onClick={() => setConfirmingDeleteUserId(null)}
                              className="min-h-12 px-3.5 rounded-xl border border-[#E5DFD3] bg-white hover:bg-[#FAF8F4] text-xs font-bold text-[#0F2A36] cursor-pointer"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteUser(u)}
                              className="min-h-12 px-3.5 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Sí, eliminar</span>
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => startEditUser(u)}
                              className="min-h-12 px-4 rounded-xl border border-[#0E7490]/35 bg-[#0E7490]/10 hover:bg-[#0E7490]/18 text-[#0E7490] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Editar</span>
                            </button>

                            <button
                              type="button"
                              aria-pressed={u.active}
                              onClick={() => void handleToggleUserActive(u)}
                              className={`min-h-12 px-4 rounded-xl border text-xs font-bold cursor-pointer ${
                                u.active
                                  ? 'bg-[#047857]/12 border-[#047857]/35 text-[#047857]'
                                  : 'bg-[#B91C1C]/12 border-[#B91C1C]/35 text-[#B91C1C]'
                              }`}
                            >
                              {u.active ? 'Activo' : 'Inactivo'}
                            </button>

                            <button
                              type="button"
                              disabled={deleteBlockedReason !== null}
                              title={deleteBlockedReason ?? `Eliminar a ${u.name}`}
                              aria-label={`Eliminar a ${u.name}`}
                              onClick={() => {
                                setErrorMessage(null);
                                setFeedbackMessage(null);
                                setConfirmingDeleteUserId(u.id);
                              }}
                              className="min-h-12 px-3.5 rounded-xl border border-[#B91C1C]/35 bg-red-50 hover:bg-red-100 disabled:opacity-40 disabled:hover:bg-red-50 text-[#B91C1C] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Eliminar</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* 4. Datos Fiscales del Restaurante e Impresora Wi-Fi 80 mm */}
      <section className="bg-white border border-[#E5DFD3] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 bg-[#F2EDE4] border-b border-[#E5DFD3] flex items-center gap-2">
          <Printer className="h-4 w-4 text-[#0E7490]" aria-hidden="true" />
          <h2 className="text-base font-extrabold text-[#0F2A36]">
            Datos del Restaurante e Impresora Wi-Fi 80 mm
          </h2>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="printer-restaurant-name"
                className="block text-xs font-bold text-[#0F2A36] mb-1"
              >
                Encabezado del restaurante
              </label>
              <input
                id="printer-restaurant-name"
                type="text"
                value={restaurantName}
                onChange={(e) => setRestaurantName(e.target.value)}
                className="w-full min-h-12 px-3 rounded-xl border border-[#E5DFD3] bg-[#FAF8F4] text-sm font-semibold"
              />
            </div>

            <div>
              <label
                htmlFor="printer-restaurant-rif"
                className="block text-xs font-bold text-[#0F2A36] mb-1"
              >
                RIF del restaurante (opcional)
              </label>
              <input
                id="printer-restaurant-rif"
                type="text"
                maxLength={40}
                value={restaurantRif}
                onChange={(e) => setRestaurantRif(e.target.value)}
                placeholder="Ej. J-12345678-9"
                className="w-full min-h-12 px-3 rounded-xl border border-[#E5DFD3] bg-[#FAF8F4] text-sm font-semibold tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="printer-restaurant-phone"
                className="block text-xs font-bold text-[#0F2A36] mb-1"
              >
                Teléfono del restaurante (opcional)
              </label>
              <input
                id="printer-restaurant-phone"
                type="tel"
                maxLength={40}
                value={restaurantPhone}
                onChange={(e) => setRestaurantPhone(e.target.value)}
                placeholder="Ej. 0414-1234567"
                className="w-full min-h-12 px-3 rounded-xl border border-[#E5DFD3] bg-[#FAF8F4] text-sm font-semibold tabular-nums"
              />
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="printer-restaurant-address"
                className="block text-xs font-bold text-[#0F2A36] mb-1"
              >
                Dirección fiscal del restaurante (opcional)
              </label>
              <input
                id="printer-restaurant-address"
                type="text"
                maxLength={200}
                value={restaurantAddress}
                onChange={(e) => setRestaurantAddress(e.target.value)}
                placeholder="Ej. Playa Los Canales, Lechería, Edo. Anzoátegui"
                className="w-full min-h-12 px-3 rounded-xl border border-[#E5DFD3] bg-[#FAF8F4] text-sm font-semibold"
              />
            </div>

            <div>
              <label
                htmlFor="printer-ip"
                className="block text-xs font-bold text-[#0F2A36] mb-1"
              >
                Dirección IP LAN
              </label>
              <input
                id="printer-ip"
                type="text"
                value={printerIp}
                onChange={(e) => setPrinterIp(e.target.value)}
                className="w-full min-h-12 px-3 rounded-xl border border-[#E5DFD3] bg-[#FAF8F4] text-sm font-bold tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="printer-port"
                className="block text-xs font-bold text-[#0F2A36] mb-1"
              >
                Puerto TCP
              </label>
              <input
                id="printer-port"
                type="number"
                value={printerPort}
                onChange={(e) => setPrinterPort(e.target.value)}
                className="w-full min-h-12 px-3 rounded-xl border border-[#E5DFD3] bg-[#FAF8F4] text-sm font-bold tabular-nums"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-4">
            <label className="inline-flex items-center gap-2 text-sm font-semibold text-[#0F2A36] cursor-pointer">
              <input
                type="checkbox"
                checked={autoPrintKitchen}
                onChange={(e) => setAutoPrintKitchen(e.target.checked)}
                className="h-5 w-5 accent-[#0E7490]"
              />
              <span>Auto-imprimir comandas desde estación Cocina</span>
            </label>

            <label className="inline-flex items-center gap-2 text-sm font-semibold text-[#0F2A36] cursor-pointer">
              <input
                type="checkbox"
                checked={lanFallback}
                onChange={(e) => setLanFallback(e.target.checked)}
                className="h-5 w-5 accent-[#0E7490]"
              />
              <span>Respaldo directo LAN sin internet</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => void handleSavePrinter()}
              className="min-h-12 px-5 rounded-xl bg-[#0E7490] hover:bg-[#0B5E75] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>Guardar impresora</span>
            </button>

            <button
              type="button"
              onClick={() => void createTestPrintJob()}
              className="min-h-12 px-5 rounded-xl border border-[#E5DFD3] bg-[#FAF8F4] hover:bg-[#F2EDE4] text-sm font-bold text-[#0F2A36] inline-flex items-center gap-2 cursor-pointer"
            >
              <Printer className="h-4 w-4 text-[#0E7490]" aria-hidden="true" />
              <span>Imprimir ticket de prueba 80mm</span>
            </button>
          </div>
        </div>
      </section>

      {/* 5. Reset Demo Data */}
      <section className="bg-white border border-[#E5DFD3] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-extrabold text-[#0F2A36]">Datos de demostración</h2>
          <p className="text-xs font-medium text-[#0F2A36]/70">
            Reinicia mesas, toldos, ventas, inventario y configuraciones a su estado inicial de fábrica.
          </p>
        </div>

        {!confirmingReset ? (
          <button
            type="button"
            onClick={() => setConfirmingReset(true)}
            className="min-h-12 px-4 rounded-xl border border-[#B91C1C]/35 bg-red-50 hover:bg-red-100 text-sm font-bold text-[#B91C1C] inline-flex items-center gap-2 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Restablecer datos demo</span>
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-[#B91C1C]">
              ¿Seguro que deseas borrar todo?
            </span>
            <button
              type="button"
              onClick={() => setConfirmingReset(false)}
              className="min-h-12 px-4 rounded-xl border border-[#E5DFD3] bg-white text-xs font-bold text-[#0F2A36] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void handleResetDemo()}
              className="min-h-12 px-4 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-bold cursor-pointer"
            >
              Sí, restablecer
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
