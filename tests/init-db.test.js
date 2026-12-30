import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { registerVirtualModules, resetMockState } from './helpers/mock-modules.js';

process.env.DB_CONNECTION = 'postgres://test:test@localhost:5432/testdb';

resetMockState({
  knexConfig: null,
  tables: [],
  existingTables: new Set(),
  shouldThrow: false,
});

registerVirtualModules({
  'dotenv/config': 'export default {};',
  knex: `
    export default function db(config) {
      globalThis.__TEST_MOCKS__.knexConfig = config;
      return {
        schema: {
          async hasTable(tableName) {
            if (globalThis.__TEST_MOCKS__.shouldThrow) {
              throw new Error('DB connection failed');
            }
            return globalThis.__TEST_MOCKS__.existingTables.has(tableName);
          },
          async createTable(tableName, builder) {
            if (globalThis.__TEST_MOCKS__.shouldThrow) {
              throw new Error('DB connection failed');
            }
            const ops = [];
            const table = {
              uuid: (col) => ops.push({ type: 'uuid', col }),
              string: (col, len) => ops.push({ type: 'string', col, len }),
              timestamp: (col, opts) => ops.push({ type: 'timestamp', col, opts }),
              primary: (cols) => ops.push({ type: 'primary', cols }),
              unique: (cols) => ops.push({ type: 'unique', cols }),
              foreign: (col) => ({
                references: (ref) => ops.push({ type: 'foreign', col, ref }),
              }),
            };
            builder(table);
            globalThis.__TEST_MOCKS__.tables.push({ tableName, ops });
          }
        }
      };
    }
  `,
});

const { default: init } = await import('../init-db.js');

describe('init-db.js (current behaviors)', () => {
  beforeEach(() => {
    globalThis.__TEST_MOCKS__.tables = [];
    globalThis.__TEST_MOCKS__.existingTables = new Set();
    globalThis.__TEST_MOCKS__.shouldThrow = false;
  });

  it('configures knex with pg client and DB_CONNECTION env var', () => {
    assert.deepEqual(globalThis.__TEST_MOCKS__.knexConfig, {
      client: 'pg',
      connection: 'postgres://test:test@localhost:5432/testdb',
    });
  });

  it('creates customers and addresses tables with expected columns and constraints', async () => {
    await init();

    assert.equal(globalThis.__TEST_MOCKS__.tables.length, 2);

    const [customers, addresses] = globalThis.__TEST_MOCKS__.tables;
    assert.equal(customers.tableName, 'customers');
    assert.deepEqual(customers.ops, [
      { type: 'uuid', col: 'id' },
      { type: 'string', col: 'firstName', len: 100 },
      { type: 'string', col: 'lastName', len: undefined },
      { type: 'string', col: 'middleName', len: undefined },
      { type: 'string', col: 'birthday', len: undefined },
      { type: 'string', col: 'phone', len: undefined },
      { type: 'string', col: 'email', len: undefined },
      { type: 'timestamp', col: 'createdAt', opts: { useTz: true, precision: 3 } },
      { type: 'timestamp', col: 'updatedAt', opts: { useTz: true, precision: 3 } },
      { type: 'primary', cols: ['id'] },
      { type: 'unique', cols: ['email', 'phone'] },
    ]);

    assert.equal(addresses.tableName, 'addresses');
    assert.deepEqual(addresses.ops, [
      { type: 'uuid', col: 'id' },
      { type: 'uuid', col: 'customerId' },
      { type: 'string', col: 'streetNumber', len: undefined },
      { type: 'string', col: 'street', len: undefined },
      { type: 'string', col: 'ward', len: undefined },
      { type: 'string', col: 'district', len: undefined },
      { type: 'string', col: 'city', len: undefined },
      { type: 'string', col: 'state', len: undefined },
      { type: 'string', col: 'zip', len: undefined },
      { type: 'string', col: 'country', len: undefined },
      { type: 'timestamp', col: 'createdAt', opts: { useTz: true, precision: 3 } },
      { type: 'timestamp', col: 'updatedAt', opts: { useTz: true, precision: 3 } },
      { type: 'primary', cols: ['id'] },
      { type: 'foreign', col: 'customerId', ref: 'customers.id' },
    ]);
  });

  it('skips creating tables that already exist', async () => {
    globalThis.__TEST_MOCKS__.existingTables = new Set(['customers', 'addresses']);

    await init();

    assert.equal(globalThis.__TEST_MOCKS__.tables.length, 0);
  });

  it('silently swallows database errors during init (current quirk)', async () => {
    globalThis.__TEST_MOCKS__.shouldThrow = true;

    await assert.doesNotReject(async () => {
      await init();
    });
    assert.equal(globalThis.__TEST_MOCKS__.tables.length, 0);
  });
});
