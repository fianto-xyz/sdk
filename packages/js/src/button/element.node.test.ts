it('imports without a DOM and never throws', async () => {
  expect(typeof HTMLElement).toBe('undefined');
  expect(typeof customElements).toBe('undefined');
  await expect(import('./index.js')).resolves.toBeDefined();
});

it('defineFiantoButton is a no-op without customElements', async () => {
  const { defineFiantoButton, FiantoButtonElement } = await import('./index.js');
  expect(() => defineFiantoButton()).not.toThrow();
  expect(typeof FiantoButtonElement).toBe('function');
});
