import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const impostersPath = path.resolve(__dirname, '../stubs/imposters.json');

describe('stubs/imposters.json (Mountebank stub definitions)', () => {
  const config = JSON.parse(fs.readFileSync(impostersPath, 'utf8'));

  it('defines two HTTP imposters on ports 7777 and 7778', () => {
    assert.equal(config.imposters.length, 2);
    assert.deepEqual(
      config.imposters.map((i) => ({ protocol: i.protocol, port: i.port })),
      [
        { protocol: 'http', port: 7777 },
        { protocol: 'http', port: 7778 },
      ],
    );
  });

  it('port 7777 stubs /get-card-info-by-type for SILVER, GOLD, and PLATINUM', () => {
    const refImposter = config.imposters[0];
    assert.equal(refImposter.stubs.length, 3);

    const types = refImposter.stubs.map((s) => s.predicates[0].equals.query.type);
    assert.deepEqual(types, ['SILVER', 'GOLD', 'PLATINUM']);

    for (const stub of refImposter.stubs) {
      assert.equal(stub.predicates[0].equals.path, '/get-card-info-by-type');
      assert.equal(stub.predicates[0].equals.headers['api-key'], 'a-private-key');
      assert.equal(stub.responses[0].is.statusCode, 200);
    }

    assert.deepEqual(refImposter.stubs[0].responses[0].is.body, {
      cardColor: 'Silver',
      textColor: 'Black',
      material: 'Plastic',
    });
    assert.deepEqual(refImposter.stubs[1].responses[0].is.body, {
      cardColor: 'Coral',
      textColor: 'White',
      material: 'Plastic',
    });
    assert.deepEqual(refImposter.stubs[2].responses[0].is.body, {
      cardColor: 'Black',
      textColor: 'Gray',
      material: 'Metal',
    });
  });

  it('port 7778 stubs POST /card-service/build with hardcoded customer id and name', () => {
    const buildImposter = config.imposters[1];
    assert.equal(buildImposter.stubs.length, 1);

    const stub = buildImposter.stubs[0];
    assert.equal(stub.predicates[0].equals.path, '/card-service/build');
    assert.equal(stub.predicates[0].equals.method, 'POST');
    assert.equal(stub.predicates[0].equals.headers['api-key'], 'another-private-key');
    assert.deepEqual(stub.predicates[0].equals.body, {
      id: 'a6129eb8-30c4-4b9b-9865-144fc5406352',
      name: 'Doe John',
      cardColor: 'Black',
      textColor: 'Gray',
      material: 'Metal',
    });
    assert.deepEqual(stub.responses[0].is.body, {
      cardNumber: '1234567890123456',
      cardHolder: 'Doe John',
      expiredDate: '01-23-2025',
    });
  });
});
