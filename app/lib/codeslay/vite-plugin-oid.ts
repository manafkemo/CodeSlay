import { injectOidAttributes, shouldTransformOidFile, type OidTransformResult } from './oid-transformer';

export interface CodeslayOidPluginOptions {
  root?: string;
  maxCacheEntries?: number;
}

const DEFAULT_MAX_CACHE_ENTRIES = 250;

export function codeslayOidPlugin(options: CodeslayOidPluginOptions = {}) {
  let resolvedRoot = options.root;

  const maxEntries = options.maxCacheEntries ?? DEFAULT_MAX_CACHE_ENTRIES;
  const transformCache = new Map<string, { source: string; result: OidTransformResult | null }>();

  return {
    name: 'codeslay-oid',
    enforce: 'pre' as const,
    apply: 'serve' as const,
    configResolved(config: { root: string }) {
      resolvedRoot = options.root ?? config.root;
    },
    transform(code: string, id: string) {
      if (!shouldTransformOidFile(id, resolvedRoot)) {
        return null;
      }

      const cacheKey = id.split('?')[0];
      const cached = transformCache.get(cacheKey);

      if (cached && cached.source === code) {
        // Refresh LRU order
        transformCache.delete(cacheKey);
        transformCache.set(cacheKey, cached);

        return cached.result;
      }

      const result = injectOidAttributes(code, id, { root: resolvedRoot });

      if (transformCache.size >= maxEntries) {
        const oldestKey = transformCache.keys().next().value;

        if (oldestKey !== undefined) {
          transformCache.delete(oldestKey);
        }
      }

      transformCache.set(cacheKey, { source: code, result });

      return result;
    },
  };
}

export default codeslayOidPlugin;
