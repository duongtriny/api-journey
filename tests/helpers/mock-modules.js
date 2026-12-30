import { registerHooks } from 'node:module';

/**
 * Registers synchronous ESM module hooks so tests can import project files
 * without requiring external services (Postgres, Mountebank) or installed
 * node_modules, while keeping all production source files untouched.
 *
 * Each key in `mocks` is a bare specifier (e.g. 'knex', 'axios') mapped to
 * the JS source string of a virtual ESM module.
 */
export function registerVirtualModules(mocks) {
  const prefix = 'virtual-test-mock:';

  return registerHooks({
    resolve(specifier, context, nextResolve) {
      if (Object.prototype.hasOwnProperty.call(mocks, specifier)) {
        return {
          shortCircuit: true,
          url: `${prefix}${encodeURIComponent(specifier)}`,
        };
      }
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url.startsWith(prefix)) {
        const specifier = decodeURIComponent(url.slice(prefix.length));
        return {
          shortCircuit: true,
          format: 'module',
          source: mocks[specifier],
        };
      }
      return nextLoad(url, context);
    },
  });
}

/**
 * Shared in-memory state bag attached to globalThis so virtual ESM modules
 * can communicate with test cases cleanly.
 */
export function resetMockState(initial = {}) {
  globalThis.__TEST_MOCKS__ = initial;
  return globalThis.__TEST_MOCKS__;
}
