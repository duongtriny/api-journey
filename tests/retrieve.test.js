import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getCountries,
  getCountry,
  getCountriesWithGdp,
  getCountriesWithFilter,
  getCountriesWithPagination,
  getCountriesWithPrivate,
} from '../api/retrieve.js';
import { createMockReq, createMockRes } from './helpers/mock-http.js';

describe('api/retrieve.js (current behaviors)', () => {
  describe('getCountries (GET /api/v1/countries)', () => {
    it('returns all 9 countries with name and code', () => {
      const req = createMockReq();
      const res = createMockRes();

      getCountries(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.length, 9);
      assert.deepEqual(res.body[0], { name: 'Viet Nam', code: 'VN' });
      assert.deepEqual(res.body[8], { name: 'Brazil', code: 'BR' });
      assert.equal('gdp' in res.body[0], false);
    });
  });

  describe('getCountry (GET /api/v1/countries/:code)', () => {
    it('returns the matching country by exact code', () => {
      const req = createMockReq({ params: { code: 'VN' } });
      const res = createMockRes();

      getCountry(req, res);

      assert.equal(res.statusCode, 200);
      assert.deepEqual(res.body, { name: 'Viet Nam', code: 'VN' });
    });

    it('returns 200 with undefined body when country code does not exist (current quirk)', () => {
      const req = createMockReq({ params: { code: 'ZZ' } });
      const res = createMockRes();

      getCountry(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body, undefined);
      assert.equal(res.sent, true);
    });

    it('is case-sensitive on country code', () => {
      const req = createMockReq({ params: { code: 'vn' } });
      const res = createMockRes();

      getCountry(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body, undefined);
    });
  });

  describe('getCountriesWithGdp (GET /api/v2/countries)', () => {
    it('returns all 9 countries including gdp', () => {
      const req = createMockReq();
      const res = createMockRes();

      getCountriesWithGdp(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.length, 9);
      assert.deepEqual(res.body[0], { name: 'Viet Nam', code: 'VN', gdp: 223.9 });
      assert.deepEqual(res.body[1], { name: 'USA', code: 'US', gdp: 21427.5 });
      assert.equal('private' in res.body[0], false);
    });
  });

  describe('getCountriesWithFilter (GET /api/v3/countries)', () => {
    it('returns full gdp list when query params are missing', () => {
      const req = createMockReq({ query: {} });
      const res = createMockRes();

      getCountriesWithFilter(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.length, 9);
    });

    it('returns full gdp list when only gdp is provided without operator', () => {
      const req = createMockReq({ query: { gdp: '5000' } });
      const res = createMockRes();

      getCountriesWithFilter(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.length, 9);
    });

    it('filters countries using gdp and operator (greater than)', () => {
      const req = createMockReq({ query: { gdp: '5000', operator: '>' } });
      const res = createMockRes();

      getCountriesWithFilter(req, res);

      assert.equal(res.statusCode, 200);
      assert.deepEqual(
        res.body.map((c) => c.code),
        ['US', 'JP', 'CN'],
      );
    });

    it('filters countries using gdp and operator (less than or equal)', () => {
      const req = createMockReq({ query: { gdp: '1930', operator: '<=' } });
      const res = createMockRes();

      getCountriesWithFilter(req, res);

      assert.equal(res.statusCode, 200);
      assert.deepEqual(
        res.body.map((c) => c.code),
        ['VN', 'CA', 'BR'],
      );
    });

    it('returns 400 Invalid query when operator causes eval error', () => {
      const req = createMockReq({ query: { gdp: '5000', operator: 'invalid_op' } });
      const res = createMockRes();

      getCountriesWithFilter(req, res);

      assert.equal(res.statusCode, 400);
      assert.deepEqual(res.body, { message: 'Invalid query' });
    });
  });

  describe('getCountriesWithPagination (GET /api/v4/countries)', () => {
    it('returns 400 when page or size is missing', () => {
      for (const query of [{}, { page: '1' }, { size: '3' }]) {
        const req = createMockReq({ query });
        const res = createMockRes();

        getCountriesWithPagination(req, res);

        assert.equal(res.statusCode, 400);
        assert.deepEqual(res.body, { message: 'Invalid query' });
      }
    });

    it('returns first page with parsed integer page/size and total count', () => {
      const req = createMockReq({ query: { page: '1', size: '3' } });
      const res = createMockRes();

      getCountriesWithPagination(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.page, 1);
      assert.equal(res.body.size, 3);
      assert.equal(res.body.total, 9);
      assert.deepEqual(
        res.body.data.map((c) => c.code),
        ['VN', 'US', 'CA'],
      );
    });

    it('returns partial last page when total is not divisible by size', () => {
      const req = createMockReq({ query: { page: '3', size: '4' } });
      const res = createMockRes();

      getCountriesWithPagination(req, res);

      assert.equal(res.statusCode, 200);
      assert.deepEqual(
        res.body.data.map((c) => c.code),
        ['BR'],
      );
    });

    it('returns empty data array when page is out of range', () => {
      const req = createMockReq({ query: { page: '5', size: '4' } });
      const res = createMockRes();

      getCountriesWithPagination(req, res);

      assert.equal(res.statusCode, 200);
      assert.deepEqual(res.body.data, []);
    });
  });

  describe('getCountriesWithPrivate (GET /api/v5/countries)', () => {
    it('returns countries with private field when api-key header is "private"', () => {
      const req = createMockReq({ headers: { 'api-key': 'private' } });
      const res = createMockRes();

      getCountriesWithPrivate(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.length, 9);
      assert.deepEqual(res.body[0], {
        name: 'Viet Nam',
        code: 'VN',
        gdp: 223.9,
        private: 60.0,
      });
    });

    it('falls back to countriesWithGdp when api-key header is missing or wrong', () => {
      for (const headers of [{}, { 'api-key': 'wrong' }]) {
        const req = createMockReq({ headers });
        const res = createMockRes();

        getCountriesWithPrivate(req, res);

        assert.equal(res.statusCode, 200);
        assert.equal(res.body.length, 9);
        assert.equal('private' in res.body[0], false);
        assert.equal(res.body[0].gdp, 223.9);
      }
    });
  });
});
