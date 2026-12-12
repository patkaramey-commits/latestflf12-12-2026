import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [
    {
      name: 'zip-download-header',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url?.startsWith('/firelightfilms-hostinger.zip')) {
            res.setHeader('Content-Disposition', 'attachment; filename="firelightfilms-hostinger.zip"');
            res.setHeader('Content-Type', 'application/zip');
          }
          next();
        });
      },
    },
  ],
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
  worker: {
    format: 'es',
  },
});
