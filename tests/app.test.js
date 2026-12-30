import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createMockReq, createMockRes } from './helpers/mock-http.js';
import { registerVirtualModules, resetMockState } from './helpers/mock-modules.js';

process.env.SECRET = 'app-test-secret';

resetMockState({
  middlewares: [],
  routes: [],
  listenCall: null,
  jwtConfig: null,
  jwtUnless: null,
  fileUploadConfig: null,
  initCalled: 0,
});

registerVirtualModules({
  'dotenv/config': 'export default {};',
  express: `
    function express() {
      return {
        use(mw) { globalThis.__TEST_MOCKS__.middlewares.push(mw); },
        get(path, handler) { globalThis.__TEST_MOCKS__.routes.push({ method: 'GET', path, handler }); },
        post(path, handler) { globalThis.__TEST_MOCKS__.routes.push({ method: 'POST', path, handler }); },
        put(path, handler) { globalThis.__TEST_MOCKS__.routes.push({ method: 'PUT', path, handler }); },
        delete(path, handler) { globalThis.__TEST_MOCKS__.routes.push({ method: 'DELETE', path, handler }); },
        listen(port, cb) {
          globalThis.__TEST_MOCKS__.listenCall = { port };
          cb();
        },
      };
    }
    express.json = () => ({ name: 'express.json' });
    express.urlencoded = (opts) => ({ name: 'express.urlencoded', opts });
    export default express;
  `,
  'express-jwt': `
    export function expressjwt(config) {
      globalThis.__TEST_MOCKS__.jwtConfig = config;
      return {
        unless(opts) {
          globalThis.__TEST_MOCKS__.jwtUnless = opts;
          return { name: 'expressjwt', config, unless: opts };
        },
      };
    }
  `,
  'express-fileupload': `
    export default function fileUpload(config) {
      globalThis.__TEST_MOCKS__.fileUploadConfig = config;
      return { name: 'fileUpload', config };
    }
  `,
  jsonwebtoken: 'export default { sign: () => "tok" };',
  knex: `
    export default function db() {
      return {
        schema: {
          async hasTable() {
            globalThis.__TEST_MOCKS__.initCalled += 1;
            return false;
          },
          async createTable() {},
        },
      };
    }
  `,
  ajv: 'export class Ajv {}',
  'ajv-formats': 'export default function () {}',
  uuid: 'export function v4() { return "uuid"; }',
  axios: 'export default {};',
  ejs: 'export const name = "ejs";',
});

await import('../index.js');

describe('index.js (app wiring and startup behavior)', () => {
  it('registers middleware in exact order with expected configs', () => {
    const { middlewares, jwtConfig, jwtUnless, fileUploadConfig } = globalThis.__TEST_MOCKS__;

    assert.equal(middlewares.length, 4);
    assert.deepEqual(middlewares[0], { name: 'express.json' });
    assert.deepEqual(middlewares[1], { name: 'express.urlencoded', opts: { extended: true } });
    assert.equal(middlewares[2].name, 'expressjwt');
    assert.equal(middlewares[3].name, 'fileUpload');

    assert.deepEqual(jwtConfig, {
      secret: 'app-test-secret',
      algorithms: ['HS256'],
    });
    assert.deepEqual(jwtUnless, {
      path: [
        '/',
        '/api/login',
        '/api/v1/countries',
        '/api/v2/countries',
        '/api/v3/countries',
        '/api/v4/countries',
        '/api/v5/countries',
        /api\/v1\/countries\/.+/,
      ],
    });
    assert.deepEqual(fileUploadConfig, {
      limits: { fileSize: 50 * 1024 * 1024 },
    });
  });

  it('registers all 15 routes with exact methods and paths', () => {
    const registered = globalThis.__TEST_MOCKS__.routes.map((r) => `${r.method} ${r.path}`);

    assert.deepEqual(registered, [
      'GET /api/v1/countries',
      'GET /api/v1/countries/:code',
      'GET /api/v2/countries',
      'GET /api/v3/countries',
      'GET /api/v4/countries',
      'GET /api/v5/countries',
      'POST /api/login',
      'GET /',
      'POST /api/user',
      'PUT /api/user/:id',
      'GET /api/user/:id',
      'DELETE /api/user/:id',
      'POST /api/card',
      'POST /api/upload',
      'GET /api/download/:filename',
    ]);
  });

  it('GET / handler responds with "Hello World"', () => {
    const rootRoute = globalThis.__TEST_MOCKS__.routes.find(
      (r) => r.method === 'GET' && r.path === '/',
    );
    const req = createMockReq();
    const res = createMockRes();

    rootRoute.handler(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body, 'Hello World');
  });

  it('listens on port 3000 and invokes init() on startup', () => {
    assert.deepEqual(globalThis.__TEST_MOCKS__.listenCall, { port: 3000 });
    assert.equal(globalThis.__TEST_MOCKS__.initCalled >= 1, true);
  });
});
