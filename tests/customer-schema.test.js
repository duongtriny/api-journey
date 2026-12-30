import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { customerSchema } from '../api/schemas/customer-schema.js';

describe('api/schemas/customer-schema.js (current schema contract)', () => {
  it('defines draft-07 object schema with expected required root fields', () => {
    assert.equal(customerSchema.$schema, 'http://json-schema.org/draft-07/schema#');
    assert.equal(customerSchema.type, 'object');
    assert.deepEqual(customerSchema.required, [
      'firstName',
      'lastName',
      'birthday',
      'email',
      'phone',
    ]);
    // middleName and addresses are intentionally optional in the current schema
    assert.equal(customerSchema.required.includes('middleName'), false);
    assert.equal(customerSchema.required.includes('addresses'), false);
  });

  it('defines expected string bounds and patterns for customer fields', () => {
    const props = customerSchema.properties;

    assert.deepEqual(props.firstName, { type: 'string', minLength: 1, maxLength: 100 });
    assert.deepEqual(props.lastName, { type: 'string', minLength: 1, maxLength: 100 });
    assert.deepEqual(props.middleName, { type: 'string', minLength: 1, maxLength: 100 });
    assert.equal(props.email.format, 'email');

    const birthdayRe = new RegExp(props.birthday.pattern);
    assert.equal(birthdayRe.test('01-23-2000'), true);
    assert.equal(birthdayRe.test('2000-01-23'), false);

    const phoneRe = new RegExp(props.phone.pattern);
    assert.equal(phoneRe.test('0123456789'), true);
    assert.equal(phoneRe.test('01234567890'), true);
    assert.equal(phoneRe.test('123456789'), false);
    assert.equal(phoneRe.test('012345678901'), false);
  });

  it('defines address item schema with all 8 fields required and zip/country patterns', () => {
    const addr = customerSchema.properties.addresses.items;
    assert.equal(customerSchema.properties.addresses.type, 'array');
    assert.equal(addr.type, 'object');
    assert.deepEqual(addr.required, [
      'streetNumber',
      'street',
      'ward',
      'district',
      'city',
      'state',
      'zip',
      'country',
    ]);

    assert.equal(addr.properties.streetNumber.maxLength, 10);

    const zipRe = new RegExp(addr.properties.zip.pattern);
    assert.equal(zipRe.test('70000'), true);
    assert.equal(zipRe.test('12345-6789'), true);
    assert.equal(zipRe.test('7000'), false);

    const countryRe = new RegExp(addr.properties.country.pattern);
    assert.equal(countryRe.test('VN'), true);
    assert.equal(countryRe.test('vn'), false);
    assert.equal(countryRe.test('VNM'), false);
  });
});
