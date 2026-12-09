import { boot } from './app/boot';

const root = document.querySelector('#boot-error');

boot().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'The run failed to boot';
  console.error(message);
  if (root instanceof HTMLElement) {
    root.hidden = false;
    root.textContent = message;
  }
});
