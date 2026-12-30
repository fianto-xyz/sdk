// @vitest-environment jsdom
import { act } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { FiantoButton } from './fianto-button.js';

afterEach(() => {
  vi.restoreAllMocks();
});

it('hydrates without a locale mismatch, then adopts the navigator locale after mount', async () => {
  const languageSpy = vi.spyOn(window.navigator, 'language', 'get').mockReturnValue('vi-VN');
  const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

  const session = { id: 'fian_cs_1', url: 'https://pay.test/c/x' };
  const html = renderToString(<FiantoButton session={session} label="pay" />);
  expect(html).toContain('aria-label="Pay with fianto"');

  const container = document.createElement('div');
  container.innerHTML = html;
  document.body.append(container);

  await act(async () => {
    hydrateRoot(container, <FiantoButton session={session} label="pay" />);
  });

  expect(errorSpy).not.toHaveBeenCalled();

  const button = container.querySelector('button')!;
  expect(button.getAttribute('aria-label')).toBe('Thanh toán với fianto');

  document.body.removeChild(container);
  languageSpy.mockRestore();
});
