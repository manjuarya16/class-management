import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LuCheck, LuChevronDown, LuSearch, LuX } from 'react-icons/lu';

export interface SearchableSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
  group?: string;
}

export interface SearchableSelectProps {
  id?: string;
  name?: string;
  value?: string | number | readonly string[];
  defaultValue?: string | number | readonly string[];
  onChange?: (event: React.ChangeEvent<HTMLSelectElement>) => void;
  onBlur?: (event: React.FocusEvent<HTMLSelectElement>) => void;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  style?: React.CSSProperties;
  title?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  options?: SearchableSelectOption[];
  children?: React.ReactNode;
  'aria-label'?: string;
  'aria-invalid'?: boolean | 'true' | 'false';
  'aria-describedby'?: string;
}

const extractText = (node: React.ReactNode): string => {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join('');
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return '';
};

const parseOptionsFromChildren = (
  children: React.ReactNode,
  groupName?: string,
): SearchableSelectOption[] => {
  const result: SearchableSelectOption[] = [];
  React.Children.forEach(children, child => {
    if (!child) return;
    if (Array.isArray(child)) {
      result.push(...parseOptionsFromChildren(child, groupName));
      return;
    }
    if (!React.isValidElement(child)) return;

    const props = child.props as Record<string, unknown>;
    if (child.type === 'optgroup') {
      const grp = typeof props.label === 'string' ? props.label : undefined;
      result.push(...parseOptionsFromChildren(props.children as React.ReactNode, grp));
      return;
    }

    if (child.type === 'option') {
      const label = extractText(props.children as React.ReactNode).trim();
      const rawVal = props.value !== undefined ? String(props.value) : label;
      result.push({
        value: rawVal,
        label: label || rawVal,
        disabled: Boolean(props.disabled),
        group: groupName,
      });
      return;
    }

    if (props.children) {
      result.push(...parseOptionsFromChildren(props.children as React.ReactNode, groupName));
    }
  });
  return result;
};

const normalizeValue = (val: string | number | readonly string[] | undefined): string => {
  if (val === undefined || val === null) return '';
  if (Array.isArray(val)) return val[0] !== undefined ? String(val[0]) : '';
  return String(val);
};

export const SearchableSelect: React.FC<SearchableSelectProps> = ({
  id,
  name,
  value,
  defaultValue,
  onChange,
  disabled = false,
  required = false,
  className = '',
  style,
  title,
  placeholder,
  searchPlaceholder = 'Search...',
  emptyText = 'No matching options',
  options: explicitOptions,
  children,
  'aria-label': ariaLabel,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
}) => {
  const generatedId = useId();
  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState<string>(() => normalizeValue(defaultValue));
  const selectedValue = isControlled ? normalizeValue(value) : internalValue;

  // Sync defaultValue if options load asynchronously for uncontrolled selects
  useEffect(() => {
    if (!isControlled && defaultValue !== undefined) {
      setInternalValue(normalizeValue(defaultValue));
    }
  }, [isControlled, defaultValue]);

  const parsedOptions = useMemo(() => {
    if (explicitOptions) return explicitOptions;
    return parseOptionsFromChildren(children);
  }, [explicitOptions, children]);

  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const selectedOption = useMemo(
    () => parsedOptions.find(opt => opt.value === selectedValue),
    [parsedOptions, selectedValue],
  );

  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return parsedOptions;
    return parsedOptions.filter(
      opt =>
        opt.label.toLowerCase().includes(q) ||
        opt.value.toLowerCase().includes(q) ||
        (opt.group ? opt.group.toLowerCase().includes(q) : false),
    );
  }, [parsedOptions, search]);

  const updateMenuPosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const estimatedHeight = 280;
    const openUpward = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;
    const maxHeight = Math.max(160, Math.min(300, (openUpward ? spaceAbove : spaceBelow) - 12));

    setMenuStyle({
      position: 'fixed',
      left: Math.max(8, Math.min(rect.left, window.innerWidth - Math.max(rect.width, 220) - 8)),
      width: Math.max(rect.width, 200),
      maxHeight,
      top: openUpward ? undefined : rect.bottom + 4,
      bottom: openUpward ? window.innerHeight - rect.top + 4 : undefined,
      zIndex: 9999,
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    updateMenuPosition();
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 10);

    const handleReposition = () => updateMenuPosition();
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('resize', handleReposition);
    document.addEventListener('mousedown', handleClickOutside);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('resize', handleReposition);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open, updateMenuPosition]);

  useEffect(() => {
    if (!open) {
      setSearch('');
      setHighlightedIdx(0);
    }
  }, [open]);

  useEffect(() => {
    setHighlightedIdx(0);
  }, [search]);

  const selectOption = useCallback(
    (opt: SearchableSelectOption) => {
      if (opt.disabled) return;
      if (!isControlled) {
        setInternalValue(opt.value);
      }
      if (onChange) {
        const syntheticEvent = {
          target: { value: opt.value, name: name || '', id: id || '' },
          currentTarget: { value: opt.value, name: name || '', id: id || '' },
        } as unknown as React.ChangeEvent<HTMLSelectElement>;
        onChange(syntheticEvent);
      }
      setOpen(false);
      triggerRef.current?.focus();
    },
    [isControlled, name, id, onChange],
  );

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setOpen(true);
    }
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx(prev => Math.min(filteredOptions.length - 1, prev + 1));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx(prev => Math.max(0, prev - 1));
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const target = filteredOptions[highlightedIdx];
      if (target && !target.disabled) {
        selectOption(target);
      }
    }
  };

  const displayLabel =
    selectedOption?.label ||
    placeholder ||
    parsedOptions.find(o => o.value === '')?.label ||
    'Select...';

  const isFullWidth = /\bw-full\b/.test(className);
  const isFlex1 = /\bflex-1\b/.test(className);
  const wrapperWidthClass = isFlex1 ? 'flex-1 min-w-0' : isFullWidth ? 'block w-full' : 'inline-block min-w-[140px]';

  return (
    <div style={style} className={`relative ${wrapperWidthClass}`}>
      {name && <input type="hidden" name={name} value={selectedValue} />}
      {required && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          value={selectedValue}
          onChange={() => undefined}
          style={{
            position: 'absolute',
            opacity: 0,
            width: 1,
            height: 1,
            pointerEvents: 'none',
            bottom: 0,
            left: '50%',
          }}
        />
      )}
      <button
        ref={triggerRef}
        id={id || generatedId}
        type="button"
        disabled={disabled}
        title={title}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => !disabled && setOpen(prev => !prev)}
        onKeyDown={handleTriggerKeyDown}
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
        className={`${className || 'form-input w-full'} gap-2 text-start focus:outline-none focus:border-primary focus:ring-0 ${
          disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
        } ${!selectedOption || selectedValue === '' ? 'text-default-500' : 'text-default-900'}`}
      >
        <span className="min-w-0 flex-1 truncate">{displayLabel}</span>
        <LuChevronDown
          className={`size-4 shrink-0 text-default-400 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            style={menuStyle}
            role="listbox"
            className="flex flex-col overflow-hidden rounded-lg border border-default-200 bg-white shadow-xl"
          >
            <div className="flex items-center gap-2 border-b border-default-200 bg-default-50 px-3 py-2">
              <LuSearch className="size-4 shrink-0 text-default-400" />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder={searchPlaceholder}
                className="w-full border-0 bg-transparent text-sm text-default-900 outline-none focus:outline-none focus:ring-0 placeholder:text-default-400"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    searchInputRef.current?.focus();
                  }}
                  className="rounded p-0.5 text-default-400 hover:bg-default-200 hover:text-default-700"
                >
                  <LuX className="size-3.5" />
                </button>
              )}
            </div>
            <div className="flex-1 overflow-y-auto py-1">
              {filteredOptions.length === 0 ? (
                <div className="px-3 py-4 text-center text-sm text-default-400">{emptyText}</div>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.value === selectedValue;
                  const isHighlighted = idx === highlightedIdx;
                  const prevGroup = idx > 0 ? filteredOptions[idx - 1]?.group : undefined;
                  const showGroupHeader = opt.group && opt.group !== prevGroup;

                  return (
                    <React.Fragment key={`${opt.value}::${idx}`}>
                      {showGroupHeader && (
                        <div className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-default-400">
                          {opt.group}
                        </div>
                      )}
                      <button
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        disabled={opt.disabled}
                        onMouseEnter={() => setHighlightedIdx(idx)}
                        onClick={() => selectOption(opt)}
                        className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-start text-sm transition-colors ${
                          opt.disabled
                            ? 'cursor-not-allowed text-default-400 opacity-50'
                            : isSelected
                              ? 'bg-primary/10 font-semibold text-primary'
                              : isHighlighted
                                ? 'bg-default-100 text-default-900'
                                : 'text-default-700 hover:bg-default-50'
                        }`}
                      >
                        <span className="truncate">{opt.label}</span>
                        {isSelected && <LuCheck className="size-4 shrink-0 text-primary" />}
                      </button>
                    </React.Fragment>
                  );
                })
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};

export default SearchableSelect;
