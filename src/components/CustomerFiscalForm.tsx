import { useEffect, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Save, UserRound } from 'lucide-react';
import type { CustomerFiscalInfo } from '../types/pos';

interface CustomerFiscalFormProps {
  value?: CustomerFiscalInfo | null;
  onChange?: (next: CustomerFiscalInfo) => void;
  onSave?: (next: CustomerFiscalInfo) => Promise<void> | void;
  idPrefix: string;
  compact?: boolean;
  autoExpandWhenFilled?: boolean;
}

export function hasAnyCustomerFiscal(cf?: CustomerFiscalInfo | null): boolean {
  if (!cf) return false;
  return Boolean(
    cf.name?.trim() || cf.docId?.trim() || cf.phone?.trim() || cf.address?.trim(),
  );
}

export function CustomerFiscalForm({
  value,
  onChange,
  onSave,
  idPrefix,
  compact = false,
  autoExpandWhenFilled = false,
}: CustomerFiscalFormProps) {
  const [name, setName] = useState(value?.name ?? '');
  const [docId, setDocId] = useState(value?.docId ?? '');
  const [phone, setPhone] = useState(value?.phone ?? '');
  const [address, setAddress] = useState(value?.address ?? '');
  const [expanded, setExpanded] = useState<boolean>(
    () => autoExpandWhenFilled && hasAnyCustomerFiscal(value),
  );
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    setName(value?.name ?? '');
    setDocId(value?.docId ?? '');
    setPhone(value?.phone ?? '');
    setAddress(value?.address ?? '');
    if (autoExpandWhenFilled && hasAnyCustomerFiscal(value)) {
      setExpanded(true);
    }
  }, [value?.name, value?.docId, value?.phone, value?.address, autoExpandWhenFilled]);

  const current: CustomerFiscalInfo = { name, docId, phone, address };
  const hasFilled = hasAnyCustomerFiscal(current);

  const emitChange = (patch: Partial<CustomerFiscalInfo>) => {
    setSavedNotice(false);
    setSaveError(null);
    const next: CustomerFiscalInfo = {
      name: patch.name !== undefined ? patch.name : name,
      docId: patch.docId !== undefined ? patch.docId : docId,
      phone: patch.phone !== undefined ? patch.phone : phone,
      address: patch.address !== undefined ? patch.address : address,
    };
    if (patch.name !== undefined) setName(patch.name);
    if (patch.docId !== undefined) setDocId(patch.docId);
    if (patch.phone !== undefined) setPhone(patch.phone);
    if (patch.address !== undefined) setAddress(patch.address);
    onChange?.(next);
  };

  const handleSave = async () => {
    if (!onSave || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      await onSave(current);
      setSavedNotice(true);
    } catch (err) {
      setSavedNotice(false);
      setSaveError(
        err instanceof Error ? err.message : 'No se pudieron guardar los datos fiscales.',
      );
    } finally {
      setSaving(false);
    }
  };

  const summaryText = [name.trim(), docId.trim()].filter(Boolean).join(' · ');

  return (
    <div className="rounded-xl border border-[#E5DFD3] bg-[#FAF8F4] overflow-hidden">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className={`w-full ${
          compact ? 'min-h-11 px-3 py-2' : 'min-h-12 px-3.5 py-2.5'
        } flex items-center justify-between gap-2 text-left hover:bg-[#F2EDE4]/70 transition-colors cursor-pointer`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <UserRound className="h-4 w-4 shrink-0 text-[#0E7490]" aria-hidden="true" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-[#0F2A36]">
                Datos del cliente (opcional)
              </span>
              {hasFilled && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#0E7490] text-white text-[10px] font-bold">
                  Factura fiscal
                </span>
              )}
            </div>
            {hasFilled && !expanded && (
              <p className="text-[11px] font-semibold text-[#0E7490] truncate">
                {summaryText || 'Datos cargados'}
              </p>
            )}
          </div>
        </div>
        <span className="shrink-0 text-[#0F2A36]/70">
          {expanded ? (
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          )}
        </span>
      </button>

      {expanded && (
        <div className="px-3.5 pb-3.5 pt-2 border-t border-[#E5DFD3] space-y-2.5 bg-white">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor={`${idPrefix}-customer-name`}
                className="block text-[11px] font-bold text-[#0F2A36] mb-1"
              >
                Nombre / Razón social
              </label>
              <input
                id={`${idPrefix}-customer-name`}
                type="text"
                maxLength={100}
                value={name}
                onChange={(e) => emitChange({ name: e.target.value })}
                placeholder="Ej. Juan Pérez / Empresa C.A."
                className="w-full min-h-10 px-3 rounded-lg border border-[#E5DFD3] bg-[#FAF8F4] text-xs font-semibold text-[#0F2A36]"
              />
            </div>

            <div>
              <label
                htmlFor={`${idPrefix}-customer-doc`}
                className="block text-[11px] font-bold text-[#0F2A36] mb-1"
              >
                Cédula / RIF
              </label>
              <input
                id={`${idPrefix}-customer-doc`}
                type="text"
                maxLength={40}
                value={docId}
                onChange={(e) => emitChange({ docId: e.target.value })}
                placeholder="Ej. V-12345678 / J-12345678-9"
                className="w-full min-h-10 px-3 rounded-lg border border-[#E5DFD3] bg-[#FAF8F4] text-xs font-semibold text-[#0F2A36] tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor={`${idPrefix}-customer-phone`}
                className="block text-[11px] font-bold text-[#0F2A36] mb-1"
              >
                Teléfono
              </label>
              <input
                id={`${idPrefix}-customer-phone`}
                type="tel"
                maxLength={40}
                value={phone}
                onChange={(e) => emitChange({ phone: e.target.value })}
                placeholder="Ej. 0414-1234567"
                className="w-full min-h-10 px-3 rounded-lg border border-[#E5DFD3] bg-[#FAF8F4] text-xs font-semibold text-[#0F2A36] tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor={`${idPrefix}-customer-address`}
                className="block text-[11px] font-bold text-[#0F2A36] mb-1"
              >
                Dirección
              </label>
              <input
                id={`${idPrefix}-customer-address`}
                type="text"
                maxLength={200}
                value={address}
                onChange={(e) => emitChange({ address: e.target.value })}
                placeholder="Ej. Av. Principal, Lechería"
                className="w-full min-h-10 px-3 rounded-lg border border-[#E5DFD3] bg-[#FAF8F4] text-xs font-semibold text-[#0F2A36]"
              />
            </div>
          </div>

          {onSave && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {saveError ? (
                <span role="alert" className="text-[11px] font-bold text-[#B91C1C] break-words min-w-0">
                  {saveError}
                </span>
              ) : savedNotice ? (
                <span className="text-[11px] font-bold text-[#047857] inline-flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Datos guardados en la cuenta</span>
                </span>
              ) : (
                <span className="text-[11px] text-[#0F2A36]/60">
                  Aparecerán en la pre-factura y pre-cuenta
                </span>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="min-h-10 px-3.5 rounded-lg bg-[#0E7490] hover:bg-[#0B5E75] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{saving ? 'Guardando...' : 'Guardar datos'}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
