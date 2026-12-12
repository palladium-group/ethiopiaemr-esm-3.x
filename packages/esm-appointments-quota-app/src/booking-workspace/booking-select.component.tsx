import React, { forwardRef, useEffect, useId, useMemo, useRef, useState } from 'react';
import classNames from 'classnames';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { ChevronDown, WarningFilled } from '@carbon/react/icons';
import styles from './booking-select.scss';

export interface BookingSelectOption {
  value: string;
  label: string;
}

interface BookingSelectProps {
  id: string;
  labelText: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  options: Array<BookingSelectOption>;
  placeholder: string;
  invalid?: boolean;
  invalidText?: React.ReactNode;
  disabled?: boolean;
}

/**
 * In-page list instead of a native select.
 * Carbon's Select re-renders on focus, and Chrome closes the native popup when that happens.
 */
const BookingSelect = forwardRef<HTMLButtonElement, BookingSelectProps>(function BookingSelect(
  { id, labelText, value, onChange, onBlur, options, placeholder, invalid, invalidText, disabled },
  ref,
) {
  const { t } = useTranslation();
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const filterRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [position, setPosition] = useState({ top: 0, left: 0, width: 0, maxHeight: 320 });
  const onBlurRef = useRef(onBlur);
  onBlurRef.current = onBlur;

  const selected = options.find((option) => option.value === value);
  const visibleOptions = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return options;
    }
    return options.filter((option) => option.label.toLowerCase().includes(needle));
  }, [options, query]);

  const placeMenu = () => {
    const button = buttonRef.current;
    if (!button) {
      return;
    }
    const rect = button.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const openUp = spaceBelow < 220 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(160, Math.min(320, openUp ? spaceAbove : spaceBelow));
    setPosition({
      top: openUp ? Math.max(8, rect.top - maxHeight) : rect.bottom,
      left: rect.left,
      width: rect.width,
      maxHeight,
    });
  };

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    placeMenu();
    filterRef.current?.focus();

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) {
        return;
      }
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
      onBlurRef.current?.();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
        onBlurRef.current?.();
      }
    };

    const onReposition = () => placeMenu();

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);

    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open]);

  const choose = (nextValue: string) => {
    onChange(nextValue);
    setOpen(false);
    setQuery('');
    buttonRef.current?.focus();
    onBlur?.();
  };

  return (
    <div className="cds--form-item" ref={rootRef}>
      <div
        className={classNames('cds--select', {
          'cds--select--invalid': invalid,
          'cds--select--disabled': disabled,
        })}>
        <label htmlFor={id} className="cds--label">
          {labelText}
        </label>
        <div className="cds--select-input__wrapper" data-invalid={invalid || undefined}>
          <button
            type="button"
            id={id}
            ref={(node) => {
              buttonRef.current = node;
              if (typeof ref === 'function') {
                ref(node);
              } else if (ref) {
                ref.current = node;
              }
            }}
            className={classNames(styles.control, { [styles.placeholder]: !selected })}
            role="combobox"
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={listId}
            aria-invalid={invalid || undefined}
            disabled={disabled}
            onClick={() => {
              if (disabled) {
                return;
              }
              if (open) {
                setOpen(false);
                onBlur?.();
                return;
              }
              placeMenu();
              setQuery('');
              setOpen(true);
            }}>
            <span className={styles.controlLabel}>{selected?.label || placeholder}</span>
          </button>
          <ChevronDown className="cds--select__arrow" />
          {invalid ? <WarningFilled className="cds--select__invalid-icon" /> : null}
        </div>
        {invalid && invalidText ? (
          <div className="cds--form-requirement" id={`${id}-error-msg`}>
            {invalidText}
          </div>
        ) : null}
      </div>
      {open
        ? createPortal(
            <div
              ref={menuRef}
              className={styles.menu}
              style={{
                top: position.top,
                left: position.left,
                width: position.width,
                maxHeight: position.maxHeight,
              }}>
              <input
                ref={filterRef}
                className={styles.filter}
                value={query}
                placeholder={t('search', 'Search')}
                aria-label={t('searchField', 'Search {{field}}', { field: labelText })}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    if (visibleOptions.length > 0) {
                      choose(visibleOptions[0].value);
                    }
                  }
                }}
              />
              <ul id={listId} className={styles.list} role="listbox" aria-label={labelText}>
                {visibleOptions.length === 0 ? (
                  <li className={styles.empty}>{t('noMatches', 'No matches')}</li>
                ) : (
                  visibleOptions.map((option) => (
                    <li key={option.value || option.label} role="presentation">
                      <button
                        type="button"
                        role="option"
                        aria-selected={option.value === value}
                        className={classNames(styles.option, { [styles.optionSelected]: option.value === value })}
                        onClick={() => choose(option.value)}>
                        {option.label}
                      </button>
                    </li>
                  ))
                )}
              </ul>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
});

export default BookingSelect;
