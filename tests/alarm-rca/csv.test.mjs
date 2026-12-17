import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toCsv } from '../../alarm-rca/csv.js';

test('header row equals the columns', () => {
  assert.equal(toCsv([], ['site', 'root']).split('\r\n')[0], 'site,root');
});

test('quotes commas, quotes and newlines', () => {
  const csv = toCsv([{ a: 'x,y', b: 'say "hi"', c: 'l1\nl2' }], ['a', 'b', 'c']);
  assert.equal(csv.split('\r\n')[1], '"x,y","say ""hi""","l1\nl2"');
});

test('arrays are joined with "; " and missing values are empty', () => {
  assert.equal(toCsv([{ a: ['p', 'q'] }], ['a', 'b']).split('\r\n')[1], 'p; q,');
});
