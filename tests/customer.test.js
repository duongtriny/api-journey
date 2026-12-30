import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createMockReq, createMockRes } from './helpers/mock-http.js';
import { registerVirtualModules, resetMockState } from './helpers/mock-modules.js';

process.env.DB_CONNECTION = 'postgres://test:test@localhost:5432/testdb';
process.env.REF_API_HOST = 'http://localhost:7777';
process.env.CREATE_CARD_API_HOST = 'http://localhost:7778';

resetMockState({});

registerVirtualModules({
  'dotenv/config': 'export default {};',
  ejs: 'export const name = "ejs";',
  'ajv-formats': 'export default function formatsPlugin(ajv) { ajv._formatsEnabled = true; }',
  ajv: `
    function validateAgainstSchema(schema, data, path = '') {
      if (schema.type === 'object') {
        if (typeof data !== 'object' || data === null || Array.isArray(data)) {
          return [{ instancePath: path, message: 'must be object' }];
        }
        for (const reqField of schema.required || []) {
          if (data[reqField] === undefined) {
            return [{ instancePath: path, message: "must have required property '" + reqField + "'" }];
          }
        }
        for (const [key, propSchema] of Object.entries(schema.properties || {})) {
          if (data[key] !== undefined) {
            const errs = validateAgainstSchema(propSchema, data[key], path + '/' + key);
            if (errs.length) return errs;
          }
        }
      } else if (schema.type === 'array') {
        if (!Array.isArray(data)) {
          return [{ instancePath: path, message: 'must be array' }];
        }
        for (let i = 0; i < data.length; i++) {
          const errs = validateAgainstSchema(schema.items, data[i], path + '/' + i);
          if (errs.length) return errs;
        }
      } else if (schema.type === 'string') {
        if (typeof data !== 'string') {
          return [{ instancePath: path, message: 'must be string' }];
        }
        if (schema.minLength !== undefined && data.length < schema.minLength) {
          return [{ instancePath: path, message: 'must NOT have fewer than ' + schema.minLength + ' characters' }];
        }
        if (schema.maxLength !== undefined && data.length > schema.maxLength) {
          return [{ instancePath: path, message: 'must NOT have more than ' + schema.maxLength + ' characters' }];
        }
        if (schema.pattern && !new RegExp(schema.pattern).test(data)) {
          return [{ instancePath: path, message: 'must match pattern "' + schema.pattern + '"' }];
        }
        if (schema.format === 'email' && !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(data)) {
          return [{ instancePath: path, message: 'must match format "email"' }];
        }
      }
      return [];
    }

    export class Ajv {
      compile(schema) {
        const validate = (data) => {
          const errors = validateAgainstSchema(schema, data);
          validate.errors = errors.length ? errors : null;
          return errors.length === 0;
        };
        validate.errors = null;
        return validate;
      }
    }
  `,
  uuid: `
    export function v4() {
      const state = globalThis.__TEST_MOCKS__;
      state.uuidCounter = (state.uuidCounter || 0) + 1;
      return '00000000-0000-4000-8000-' + String(state.uuidCounter).padStart(12, '0');
    }
  `,
  knex: `
    export default function db() {
      return function knex(tableName) {
        const state = globalThis.__TEST_MOCKS__;
        const query = {
          _where: null,
          insert(rows) {
            state.dbOps.push({ op: 'insert', table: tableName, rows });
            const err = state.errors?.['insert:' + tableName];
            return err ? Promise.reject(err) : Promise.resolve(rows);
          },
          where(col, val) {
            this._where = { col, val };
            return this;
          },
          update(data) {
            state.dbOps.push({ op: 'update', table: tableName, where: this._where, data });
            const err = state.errors?.['update:' + tableName];
            return err ? Promise.reject(err) : Promise.resolve(1);
          },
          del() {
            state.dbOps.push({ op: 'del', table: tableName, where: this._where });
            const err = state.errors?.['del:' + tableName];
            return err ? Promise.reject(err) : Promise.resolve(1);
          },
          first() {
            state.dbOps.push({ op: 'first', table: tableName, where: this._where });
            const err = state.errors?.['select:' + tableName];
            if (err) return Promise.reject(err);
            const rows = (state.tables?.[tableName] || []).filter(
              (r) => !this._where || r[this._where.col] === this._where.val
            );
            return Promise.resolve(rows[0]);
          },
          then(resolve, reject) {
            state.dbOps.push({ op: 'select', table: tableName, where: this._where });
            const err = state.errors?.['select:' + tableName];
            const p = err
              ? Promise.reject(err)
              : Promise.resolve(
                  (state.tables?.[tableName] || []).filter(
                    (r) => !this._where || r[this._where.col] === this._where.val
                  )
                );
            return p.then(resolve, reject);
          },
        };
        return query;
      };
    }
  `,
  axios: `
    export default {
      get(url, config) {
        globalThis.__TEST_MOCKS__.axiosCalls.push({ method: 'GET', url, config });
        return globalThis.__TEST_MOCKS__.axiosGetImpl(url, config);
      },
      post(url, data, config) {
        globalThis.__TEST_MOCKS__.axiosCalls.push({ method: 'POST', url, data, config });
        return globalThis.__TEST_MOCKS__.axiosPostImpl(url, data, config);
      },
    };
  `,
});

const {
  createCustomer,
  updateCustomer,
  deleteCustomer,
  getCustomer,
  createCard,
} = await import('../api/customer.js');

const validAddress = {
  streetNumber: '123',
  street: 'Main St',
  ward: 'Ward 1',
  district: 'District 1',
  city: 'Thu Duc',
  state: 'Ho Chi Minh',
  zip: '70000',
  country: 'VN',
};

const validCustomerBody = {
  firstName: 'John',
  lastName: 'Doe',
  middleName: 'Smith',
  birthday: '01-23-2000',
  email: 'john.doe@example.com',
  phone: '0123456789',
  addresses: [validAddress],
};

describe('api/customer.js (current behaviors)', () => {
  beforeEach(() => {
    resetMockState({
      uuidCounter: 0,
      dbOps: [],
      errors: {},
      tables: { customers: [], addresses: [] },
      axiosCalls: [],
      axiosGetImpl: async () => ({ status: 200, data: {} }),
      axiosPostImpl: async () => ({ status: 200, data: {} }),
    });
  });

  describe('createCustomer (POST /api/user)', () => {
    it('returns 400 with field and message when payload fails schema validation', async () => {
      const req = createMockReq({
        body: { ...validCustomerBody, email: 'not-an-email' },
      });
      const res = createMockRes();

      await createCustomer(req, res);

      assert.equal(res.statusCode, 400);
      assert.equal(res.body.field, '/email');
      assert.match(res.body.message, /email/);
      assert.equal(globalThis.__TEST_MOCKS__.dbOps.length, 0);
    });

    it('inserts customer and addresses and returns 200 with generated id', async () => {
      const req = createMockReq({ body: structuredClone(validCustomerBody) });
      const res = createMockRes();

      await createCustomer(req, res);

      assert.equal(res.statusCode, 200);
      assert.deepEqual(res.body, {
        id: '00000000-0000-4000-8000-000000000001',
        message: 'Customer created',
      });

      const [custOp, addrOp] = globalThis.__TEST_MOCKS__.dbOps;
      assert.equal(custOp.op, 'insert');
      assert.equal(custOp.table, 'customers');
      assert.equal(custOp.rows.id, '00000000-0000-4000-8000-000000000001');
      assert.equal('addresses' in custOp.rows, false);

      assert.equal(addrOp.op, 'insert');
      assert.equal(addrOp.table, 'addresses');
      assert.equal(addrOp.rows.length, 1);
      assert.equal(addrOp.rows[0].customerId, '00000000-0000-4000-8000-000000000001');
      assert.equal(addrOp.rows[0].id, '00000000-0000-4000-8000-000000000002');
    });

    it('does not send a response when addresses is omitted (current hang quirk)', async () => {
      const bodyWithoutAddresses = structuredClone(validCustomerBody);
      delete bodyWithoutAddresses.addresses;

      const req = createMockReq({ body: bodyWithoutAddresses });
      const res = createMockRes();

      await createCustomer(req, res);

      assert.equal(globalThis.__TEST_MOCKS__.dbOps.length, 1);
      assert.equal(globalThis.__TEST_MOCKS__.dbOps[0].table, 'customers');
      assert.equal(res.sent, false);
    });

    it('returns 400 when unique constraint customers_email_phone_unique is violated', async () => {
      globalThis.__TEST_MOCKS__.errors['insert:customers'] = {
        constraint: 'customers_email_phone_unique',
      };
      const req = createMockReq({ body: structuredClone(validCustomerBody) });
      const res = createMockRes();

      await createCustomer(req, res);

      assert.equal(res.statusCode, 400);
      assert.deepEqual(res.body, { message: 'Email or phone already exists' });
    });

    it('returns 500 on unexpected database errors', async () => {
      globalThis.__TEST_MOCKS__.errors['insert:addresses'] = new Error('DB error');
      const req = createMockReq({ body: structuredClone(validCustomerBody) });
      const res = createMockRes();

      await createCustomer(req, res);

      assert.equal(res.statusCode, 500);
      assert.deepEqual(res.body, { message: 'Internal server error' });
    });
  });

  describe('updateCustomer (PUT /api/user/:id)', () => {
    it('returns 400 when payload fails schema validation', async () => {
      const req = createMockReq({
        params: { id: 'cust-1' },
        body: { ...validCustomerBody, phone: '123' },
      });
      const res = createMockRes();

      await updateCustomer(req, res);

      assert.equal(res.statusCode, 400);
      assert.equal(res.body.field, '/phone');
    });

    it('updates customer, replaces addresses, and returns 200', async () => {
      const req = createMockReq({
        params: { id: 'cust-1' },
        body: structuredClone(validCustomerBody),
      });
      const res = createMockRes();

      await updateCustomer(req, res);

      assert.equal(res.statusCode, 200);
      assert.deepEqual(res.body, { id: 'cust-1', message: 'Customer updated' });
      assert.deepEqual(
        globalThis.__TEST_MOCKS__.dbOps.map((o) => `${o.op}:${o.table}`),
        ['update:customers', 'del:addresses', 'insert:addresses'],
      );
      assert.equal(globalThis.__TEST_MOCKS__.dbOps[2].rows[0].customerId, 'cust-1');
    });

    it('does not send a response when addresses is omitted (current hang quirk)', async () => {
      const bodyWithoutAddresses = structuredClone(validCustomerBody);
      delete bodyWithoutAddresses.addresses;

      const req = createMockReq({
        params: { id: 'cust-1' },
        body: bodyWithoutAddresses,
      });
      const res = createMockRes();

      await updateCustomer(req, res);

      assert.equal(globalThis.__TEST_MOCKS__.dbOps.length, 1);
      assert.equal(res.sent, false);
    });

    it('returns 500 when database update fails', async () => {
      globalThis.__TEST_MOCKS__.errors['update:customers'] = new Error('DB fail');
      const req = createMockReq({
        params: { id: 'cust-1' },
        body: structuredClone(validCustomerBody),
      });
      const res = createMockRes();

      await updateCustomer(req, res);

      assert.equal(res.statusCode, 500);
      assert.deepEqual(res.body, { message: 'Internal server error' });
    });
  });

  describe('getCustomer (GET /api/user/:id)', () => {
    it('returns 404 when customer does not exist', async () => {
      const req = createMockReq({ params: { id: 'missing-id' } });
      const res = createMockRes();

      await getCustomer(req, res);

      assert.equal(res.statusCode, 404);
      assert.deepEqual(res.body, { message: 'Customer not found' });
    });

    it('returns 200 with customer and attached addresses', async () => {
      globalThis.__TEST_MOCKS__.tables.customers = [
        { id: 'cust-1', firstName: 'John', lastName: 'Doe' },
      ];
      globalThis.__TEST_MOCKS__.tables.addresses = [
        { id: 'addr-1', customerId: 'cust-1', city: 'Thu Duc' },
      ];

      const req = createMockReq({ params: { id: 'cust-1' } });
      const res = createMockRes();

      await getCustomer(req, res);

      assert.equal(res.statusCode, 200);
      assert.deepEqual(res.body, {
        id: 'cust-1',
        firstName: 'John',
        lastName: 'Doe',
        addresses: [{ id: 'addr-1', customerId: 'cust-1', city: 'Thu Duc' }],
      });
    });

    it('returns 500 on database error', async () => {
      globalThis.__TEST_MOCKS__.errors['select:customers'] = new Error('DB error');
      const req = createMockReq({ params: { id: 'cust-1' } });
      const res = createMockRes();

      await getCustomer(req, res);

      assert.equal(res.statusCode, 500);
      assert.deepEqual(res.body, { message: 'Internal server error' });
    });
  });

  describe('deleteCustomer (DELETE /api/user/:id)', () => {
    it('deletes addresses first, then customer, and returns 200', async () => {
      const req = createMockReq({ params: { id: 'cust-1' } });
      const res = createMockRes();

      await deleteCustomer(req, res);

      assert.equal(res.statusCode, 200);
      assert.deepEqual(res.body, { message: 'Customer deleted' });
      assert.deepEqual(globalThis.__TEST_MOCKS__.dbOps, [
        { op: 'del', table: 'addresses', where: { col: 'customerId', val: 'cust-1' } },
        { op: 'del', table: 'customers', where: { col: 'id', val: 'cust-1' } },
      ]);
    });

    it('returns 500 when deletion fails', async () => {
      globalThis.__TEST_MOCKS__.errors['del:customers'] = new Error('FK error');
      const req = createMockReq({ params: { id: 'cust-1' } });
      const res = createMockRes();

      await deleteCustomer(req, res);

      assert.equal(res.statusCode, 500);
      assert.deepEqual(res.body, { message: 'Internal server error' });
    });
  });

  describe('createCard (POST /api/card)', () => {
    it('returns 404 when customer is not found', async () => {
      const req = createMockReq({ body: { userId: 'missing', type: 'PLATINUM' } });
      const res = createMockRes();

      await createCard(req, res);

      assert.equal(res.statusCode, 404);
      assert.deepEqual(res.body, { message: 'Customer not found' });
      assert.equal(globalThis.__TEST_MOCKS__.axiosCalls.length, 0);
    });

    it('fetches card reference data and posts combined payload to card-service', async () => {
      globalThis.__TEST_MOCKS__.tables.customers = [
        { id: 'cust-1', firstName: 'John', lastName: 'Doe' },
      ];
      globalThis.__TEST_MOCKS__.axiosGetImpl = async () => ({
        status: 200,
        data: { cardColor: 'Black', textColor: 'Gray', material: 'Metal' },
      });
      globalThis.__TEST_MOCKS__.axiosPostImpl = async () => ({
        status: 200,
        data: {
          cardNumber: '1234567890123456',
          cardHolder: 'Doe John',
          expiredDate: '01-23-2025',
        },
      });

      const req = createMockReq({ body: { userId: 'cust-1', type: 'PLATINUM' } });
      const res = createMockRes();

      await createCard(req, res);
      // Flush un-awaited axios.post promise chain in createCard
      await new Promise((r) => setImmediate(r));

      assert.equal(res.statusCode, 200);
      assert.deepEqual(res.body, {
        cardNumber: '1234567890123456',
        cardHolder: 'Doe John',
        expiredDate: '01-23-2025',
      });

      assert.deepEqual(globalThis.__TEST_MOCKS__.axiosCalls, [
        {
          method: 'GET',
          url: 'http://localhost:7777/get-card-info-by-type',
          config: {
            params: { type: 'PLATINUM' },
            headers: { 'api-key': 'a-private-key' },
          },
        },
        {
          method: 'POST',
          url: 'http://localhost:7778/card-service/build',
          data: {
            id: 'cust-1',
            name: 'Doe John',
            cardColor: 'Black',
            textColor: 'Gray',
            material: 'Metal',
          },
          config: {
            headers: { 'api-key': 'another-private-key' },
          },
        },
      ]);
    });

    it('returns 500 when REF_API_HOST responds with non-200 status', async () => {
      globalThis.__TEST_MOCKS__.tables.customers = [
        { id: 'cust-1', firstName: 'John', lastName: 'Doe' },
      ];
      globalThis.__TEST_MOCKS__.axiosGetImpl = async () => ({ status: 502, data: {} });

      const req = createMockReq({ body: { userId: 'cust-1', type: 'GOLD' } });
      const res = createMockRes();

      await createCard(req, res);

      assert.equal(res.statusCode, 500);
      assert.deepEqual(res.body, { message: 'Internal server error' });
    });

    it('returns 500 when downstream card-service call rejects', async () => {
      globalThis.__TEST_MOCKS__.tables.customers = [
        { id: 'cust-1', firstName: 'John', lastName: 'Doe' },
      ];
      globalThis.__TEST_MOCKS__.axiosGetImpl = async () => ({
        status: 200,
        data: { cardColor: 'Coral' },
      });
      globalThis.__TEST_MOCKS__.axiosPostImpl = async () => {
        throw new Error('card service down');
      };

      const req = createMockReq({ body: { userId: 'cust-1', type: 'GOLD' } });
      const res = createMockRes();

      await createCard(req, res);
      await new Promise((r) => setImmediate(r));

      assert.equal(res.statusCode, 500);
      assert.deepEqual(res.body, { message: 'Internal server error' });
    });
  });
});
