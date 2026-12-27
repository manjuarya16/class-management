import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LuCheck, LuChevronDown, LuSearch, LuX } from 'react-icons/lu';

export interface MultiSelectOption {
  value: string;
  label: string;
  subtitle?: string;
  badge?: string;
  disabled?: boolean;
}

export interface MultiSelectAutocompleteProps {
  id?: string;
  label?: string;
  helperText?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  options: MultiSelectOption[];
  value: string[];
  onChange: (nextValues: string[]) => void;
  disabled?: boolean;
  className?: string;
  columns?: 1 | 2;
}

export const MultiSelectAutocomplete: React.FC<MultiSelectAutocompleteProps> = ({
  id,
  label,
  helperText,
  placeholder = 'Select options...',
  searchPlaceholder = 'Type to search...',
  emptyText = 'No matching options found',
  options,
  value,
  onChange,
  disabled = false,
  className = '',
  columns = 1,
}) => {
  const autoId = useId();
  const fieldId = id || autoId;

  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [menuStyle, setMenuStyle] = useState<{
    top: number;
    left: number;
    width: number;
    openUp: boolean;
  }>({ top: 0, left: 0, width: 320, openUp: false });

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectedSet = useMemo(() => new Set(value), [value]);

  const optionMap = useMemo(() => {
    const map = new Map<string, MultiSelectOption>();
    for (const opt of options) {
      map.set(opt.value, opt);
    }
    return map;
  }, [options]);

  const selectedOptions = useMemo(
    () => value.map(v => optionMap.get(v) || { value: v, label: v }),
    [value, optionMap],
  );

  const filteredOptions = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return options;
    return options.filter(opt => {
      return (
        opt.label.toLowerCase().includes(q) ||
        (opt.subtitle && opt.subtitle.toLowerCase().includes(q)) ||
        (opt.badge && opt.badge.toLowerCase().includes(q))
      );
    });
  }, [options, searchTerm]);

  const updateMenuPosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    const spaceBelow = viewportHeight - rect.bottom;
    const spaceAbove = rect.top;
    const estimatedHeight = 310;
    const openUp = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;
    const width = Math.max(rect.width, 260);
    const maxLeft = Math.max(8, window.innerWidth - width - 8);
    const left = Math.min(Math.max(8, rect.left), maxLeft);
    const top = openUp ? Math.max(8, rect.top - 4) : rect.bottom + 4;
    setMenuStyle({ top, left, width, openUp });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    updateMenuPosition();
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 10);

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (containerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setIsOpen(false);
    };

    const handleScrollOrResize = () => updateMenuPosition();

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('keydown', handleKey);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('keydown', handleKey);
    };
  }, [isOpen, updateMenuPosition]);

  const toggleValue = (val: string) => {
    if (selectedSet.has(val)) {
      onChange(value.filter(item => item !== val));
    } else {
      onChange([...value, val]);
    }
  };

  const handleSelectAllFiltered = () => {
    const enabledFiltered = filteredOptions.filter(o => !o.disabled).map(o => o.value);
    const merged = Array.from(new Set([...value, ...enabledFiltered]));
    onChange(merged);
  };

  const handleClearAll = () => {
    onChange([]);
  };

  const allFilteredSelected =
    filteredOptions.length > 0 &&
    filteredOptions.filter(o => !o.disabled).every(o => selectedSet.has(o.value));

  return (
    <div ref={containerRef} className={`w-full ${className}`}>
      {label && (
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <label htmlFor={fieldId} className="block text-xs font-semibold text-default-700">
            {label}{' '}
            <span className="font-normal text-default-500">({value.length} selected)</span>
          </label>
          {value.length > 0 && !disabled && (
            <button
              type="button"
              onClick={handleClearAll}
              className="text-[11px] font-medium text-rose-600 hover:underline"
            >
              Clear all
            </button>
          )}
        </div>
      )}

      <div
        id={fieldId}
        ref={triggerRef}
        role="combobox"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        tabIndex={disabled ? -1 : 0}
        onClick={() => {
          if (!disabled) {
            setIsOpen(prev => {
              const next = !prev;
              if (next) setSearchTerm('');
              return next;
            });
          }
        }}
        onKeyDown={e => {
          if (disabled) return;
          if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
            e.preventDefault();
            setIsOpen(true);
          }
        }}
        className={`flex min-h-[40px] w-full cursor-pointer items-center justify-between gap-2 rounded-lg border bg-white px-3 py-1.5 text-sm shadow-sm transition ${
          disabled
            ? 'cursor-not-allowed border-default-200 bg-default-50 text-default-400'
            : isOpen
              ? 'border-blue-500 ring-2 ring-blue-500/20'
              : 'border-default-200 hover:border-default-300'
        }`}
      >
        <div className="flex flex-1 flex-wrap items-center gap-1.5 py-0.5">
          {selectedOptions.length === 0 ? (
            <span className="text-xs text-default-400">{placeholder}</span>
          ) : (
            selectedOptions.map(opt => (
              <span
                key={opt.value}
                className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700"
              >
                <span className="max-w-[220px] truncate">{opt.label}</span>
                {!disabled && (
                  <button
                    type="button"
                    aria-label={`Remove ${opt.label}`}
                    onClick={e => {
                      e.stopPropagation();
                      toggleValue(opt.value);
                    }}
                    className="rounded p-0.5 text-blue-500 hover:bg-blue-100 hover:text-blue-800"
                  >
                    <LuX className="size-3" />
                  </button>
                )}
              </span>
            ))
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1 text-default-400">
          <LuChevronDown
            className={`size-4 transition-transform duration-150 ${isOpen ? 'rotate-180 text-blue-600' : ''}`}
          />
        </div>
      </div>

      {helperText && <p className="mt-1 text-[11px] text-default-500">{helperText}</p>}

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-multiselectable="true"
            style={{
              position: 'fixed',
              top: menuStyle.openUp ? undefined : menuStyle.top,
              bottom: menuStyle.openUp ? window.innerHeight - menuStyle.top : undefined,
              left: menuStyle.left,
              width: menuStyle.width,
              zIndex: 9999,
            }}
            className="overflow-hidden rounded-xl border border-default-200 bg-white shadow-xl"
          >
            {/* Search & Quick Actions */}
            <div className="border-b border-default-150 bg-default-50/70 p-2 space-y-1.5">
              <div className="relative flex items-center">
                <LuSearch className="pointer-events-none absolute left-2.5 size-3.5 text-default-400" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="w-full rounded-lg border border-default-200 bg-white py-1.5 pl-8 pr-7 text-xs text-default-800 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    className="absolute right-2 rounded p-0.5 text-default-400 hover:text-default-700"
                  >
                    <LuX className="size-3" />
                  </button>
                )}
              </div>
              <div className="flex items-center justify-between px-1 text-[11px] text-default-500">
                <span>
                  {filteredOptions.length} option{filteredOptions.length === 1 ? '' : 's'}
                </span>
                <div className="flex items-center gap-3">
                  {filteredOptions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (allFilteredSelected) {
                          const filteredSet = new Set(filteredOptions.map(o => o.value));
                          onChange(value.filter(v => !filteredSet.has(v)));
                        } else {
                          handleSelectAllFiltered();
                        }
                      }}
                      className="font-semibold text-blue-600 hover:underline"
                    >
                      {allFilteredSelected ? 'Unselect shown' : 'Select all shown'}
                    </button>
                  )}
                  {value.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearAll}
                      className="font-semibold text-rose-600 hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Scrollable Options with Checkboxes */}
            <div className="max-h-60 overflow-y-auto p-1.5">
              {filteredOptions.length === 0 ? (
                <div className="py-6 text-center text-xs text-default-500">{emptyText}</div>
              ) : (
                <div className={columns === 2 ? 'grid grid-cols-1 sm:grid-cols-2 gap-1' : 'space-y-0.5'}>
                {filteredOptions.map(opt => {
                  const isChecked = selectedSet.has(opt.value);
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={opt.disabled}
                      onClick={() => toggleValue(opt.value)}
                      className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                        opt.disabled
                          ? 'cursor-not-allowed opacity-50'
                          : isChecked
                            ? 'bg-blue-50/80 text-blue-900'
                            : 'text-default-800 hover:bg-default-100'
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border transition ${
                          isChecked
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-default-300 bg-white'
                        }`}
                      >
                        {isChecked && <LuCheck className="size-3 stroke-[3]" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`truncate ${isChecked ? 'font-semibold' : 'font-medium'}`}>
                            {opt.label}
                          </span>
                          {opt.badge && (
                            <span className="shrink-0 rounded bg-default-100 px-1.5 py-0.5 text-[10px] font-medium text-default-600">
                              {opt.badge}
                            </span>
                          )}
                        </div>
                        {opt.subtitle && (
                          <p className="mt-0.5 truncate text-[11px] text-default-500">{opt.subtitle}</p>
                        )}
                      </div>
                    </button>
                  );
                })}
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};

export default MultiSelectAutocomplete;
