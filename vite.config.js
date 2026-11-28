import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths, so the built site works at any address
  // (e.g. https://<user>.github.io/clean-the-thames/).
  base: './',
  server: {
    // Listen on the local network too, so phones on the same Wi-Fi can open the game.
    host: true,
    port: 5173,
  },
});
