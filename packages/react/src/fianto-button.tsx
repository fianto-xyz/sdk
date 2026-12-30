import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { FiantoCheckoutError } from '@fianto/js';
import type { CheckoutResult, CheckoutSessionSource } from '@fianto/js';
import { applyOverflowFallback, BUTTON_CSS, buttonClassName, buttonMarkup, buttonText, errorTextKey, observeOverflow, resolveButtonOptions, STATUS_TEXT } from '@fianto/js/button-core';
import type { ButtonOptions, StatusTextKey } from '@fianto/js/button-core';
import { useCheckout } from './use-checkout.js';

export interface FiantoButtonProps extends ButtonOptions {
  session: CheckoutSessionSource;
  fallback?: 'redirect' | 'none';
  onResult?: (result: CheckoutResult) => void;
  onError?: (error: Error) => void;
  className?: string;
  style?: CSSProperties;
}

const ERROR_DISPLAY_MS = 6000;

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * Native React markup from the shared button-core module (not the `<fianto-button>` custom
 * element), so SSR in Next.js has no hydration flash. Renders nothing that reads `window` —
 * `open()` only runs from the click handler.
 */
export const FiantoButton = forwardRef<HTMLButtonElement, FiantoButtonProps>(function FiantoButton(
  { session, fallback, onResult, onError, className, style, theme, label, shape, size, locale, loading, disabled },
  ref,
) {
  const [autoLocale, setAutoLocale] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (locale === undefined && typeof navigator !== 'undefined') setAutoLocale(navigator.language);
  }, [locale]);

  const resolved = resolveButtonOptions({ theme, label, shape, size, locale, loading, disabled }, autoLocale);
  const { open, focus, status, result, error } = useCheckout({ session, fallback });
  const [statusKey, setStatusKey] = useState<StatusTextKey | null>(null);
  const [held, setHeld] = useState(false);
  const statusTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastResult = useRef<CheckoutResult | null>(null);
  const lastError = useRef<FiantoCheckoutError | Error | null>(null);

  useEffect(
    () => () => {
      if (statusTimer.current !== undefined) clearTimeout(statusTimer.current);
    },
    [],
  );

  const showStatus = (key: StatusTextKey | null, hold = false): void => {
    setStatusKey(key);
    setHeld(hold);
    if (statusTimer.current !== undefined) clearTimeout(statusTimer.current);
    statusTimer.current = undefined;
    if (key) {
      statusTimer.current = setTimeout(() => {
        statusTimer.current = undefined;
        if (hold) setHeld(false);
        else setStatusKey(null);
      }, ERROR_DISPLAY_MS);
    }
  };

  useEffect(() => {
    if (status === 'open') showStatus(null);
  }, [status]);

  useEffect(() => {
    if (result && result !== lastResult.current) {
      lastResult.current = result;
      if (result.status === 'closed' && result.reason === 'unreachable') showStatus('lost', true);
      onResult?.(result);
    }
  }, [result, onResult]);

  useEffect(() => {
    if (error && error !== lastError.current) {
      lastError.current = error;
      onError?.(error);
      showStatus(errorTextKey(error instanceof FiantoCheckoutError ? error.code : undefined));
    }
  }, [error, onError]);

  const buttonRef = useRef<HTMLButtonElement>(null);
  useImperativeHandle(ref, () => buttonRef.current as HTMLButtonElement, []);

  useIsomorphicLayoutEffect(() => {
    if (buttonRef.current) applyOverflowFallback(buttonRef.current);
  });
  useIsomorphicLayoutEffect(() => {
    const button = buttonRef.current;
    return button ? observeOverflow(button, button.parentElement) : undefined;
  }, []);

  const busy = resolved.loading || status === 'open';
  const ariaLabel = buttonText(resolved.label, resolved.locale).ariaLabel;
  const resolvedClassName = className ? `${buttonClassName(resolved)} ${className}` : buttonClassName(resolved);

  const handleClick = (): void => {
    if (resolved.disabled) return;
    if (busy) {
      focus();
      return;
    }
    if (!held) void open();
  };

  return (
    <>
      <style href="fianto-button" precedence="default">
        {BUTTON_CSS}
      </style>
      <button
        ref={buttonRef}
        type="button"
        className={resolvedClassName}
        style={style}
        aria-label={ariaLabel}
        aria-busy={busy}
        aria-disabled={busy || held ? true : undefined}
        disabled={resolved.disabled}
        onClick={handleClick}
        dangerouslySetInnerHTML={{ __html: buttonMarkup(resolved) }}
      />
      <p className="fianto-status" role="status" aria-live="polite">
        {statusKey ? STATUS_TEXT[resolved.locale][statusKey] : ''}
      </p>
    </>
  );
});
