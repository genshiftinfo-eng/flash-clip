export default {
  output: 'export',
  devIndicators: false,
  productionBrowserSourceMaps: false,
  experimental: {
    cpus: 2,
    preloadEntriesOnStart: false,
    webpackMemoryOptimizations: true,
    optimizePackageImports: ['@phosphor-icons/react', 'lucide-react'],
  },
  webpack(config, { dev }) {
    if (dev) {
      config.cache = false
    }
    return config
  },
  poweredByHeader: false,
  allowedDevOrigins: [
    '**.run.app',
    '**.usercontent.goog',
    '**.googleusercontent.com',
    '**.google.com',
    '127.0.0.1',
  ],
}

