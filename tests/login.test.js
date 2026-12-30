import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createMockReq, createMockRes } from './helpers/mock-http.js';
import { registerVirtualModules, resetMockState } from './helpers/mock-modules.js';

process.env.SECRET = 'test-jwt-secret';
process.env.TIMEOUT = '3600';

registerVirtualModules({
  'dotenv/config': 'export default {};',
  jsonwebtoken: `
    export default {
      sign(payload, secret, options) {
        globalThis.__TEST_MOCKS__.jwtSignCalls.push({ payload, secret, options });
        return 'signed-jwt-token';
      }
    };
  `,
});

const { login } = await import('../api/login.js');

describe('api/login.js (current behaviors)', () => {
  beforeEach(() => {
    resetMockState({ jwtSignCalls: [] });
  });

  it('authenticates hardcoded admin user and returns signed JWT and parsed timeout', () => {
    const req = createMockReq({ body: { username: 'admin', password: '1234567890' } });
    const res = createMockRes();

    login(req, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { token: 'signed-jwt-token', timeout: 3600 });
    assert.deepEqual(globalThis.__TEST_MOCKS__.jwtSignCalls, [
      {
        payload: { username: 'admin' },
        secret: 'test-jwt-secret',
        options: { expiresIn: 3600 },
      },
    ]);
  });

  it('authenticates hardcoded staff user and signs token with username only', () => {
    const req = createMockReq({ body: { username: 'staff', password: '1234567890' } });
    const res = createMockRes();

    login(req, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { token: 'signed-jwt-token', timeout: 3600 });
    assert.deepEqual(globalThis.__TEST_MOCKS__.jwtSignCalls[0].payload, { username: 'staff' });
  });

  it('returns 401 Invalid credentials for wrong password', () => {
    const req = createMockReq({ body: { username: 'admin', password: 'wrong' } });
    const res = createMockRes();

    login(req, res);

    assert.equal(res.statusCode, 401);
    assert.deepEqual(res.body, { message: 'Invalid credentials' });
    assert.equal(globalThis.__TEST_MOCKS__.jwtSignCalls.length, 0);
  });

  it('returns 401 Invalid credentials for unknown username or empty body', () => {
    for (const body of [{ username: 'guest', password: '1234567890' }, {}]) {
      const req = createMockReq({ body });
      const res = createMockRes();

      login(req, res);

      assert.equal(res.statusCode, 401);
      assert.deepEqual(res.body, { message: 'Invalid credentials' });
    }
  });
});
