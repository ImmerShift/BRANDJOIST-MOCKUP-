import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getButtonClasses,
  getMetricToneClass,
  getNoticeClasses,
  getStatusClasses,
} from './tokens';

test('getButtonClasses enforces single-line controls, focus rings, and distinct variant hierarchy', () => {
  const primary = getButtonClasses('primary', 'md');
  const secondary = getButtonClasses('secondary', 'sm');
  const ghost = getButtonClasses('ghost', 'sm');
  const danger = getButtonClasses('danger', 'sm');

  assert.ok(primary.includes('bg-[#1B1464]') && primary.includes('text-white'));
  assert.ok(primary.includes('whitespace-nowrap') && primary.includes('focus-visible:ring-2'));
  assert.ok(secondary.includes('bg-white') && secondary.includes('border-[#D9D9E7]'));
  assert.ok(ghost.includes('bg-transparent'));
  assert.ok(danger.includes('hover:text-[#C22F2F]'));
});

test('getStatusClasses returns consistent semantic text, dot, and ring tokens without pill backgrounds', () => {
  const success = getStatusClasses('success');
  const error = getStatusClasses('error');
  const neutral = getStatusClasses('neutral');

  assert.equal(success.textClass, 'text-[#167A4D]');
  assert.equal(error.textClass, 'text-[#C22F2F]');
  assert.equal(neutral.textClass, 'text-[#55547A]');
  assert.ok(success.dotClass.startsWith('bg-'));
  assert.ok(!success.textClass.includes('rounded-full'));
});

test('getNoticeClasses and getMetricToneClass return deterministic semantic classes', () => {
  assert.ok(getNoticeClasses('success').includes('text-[#167A4D]'));
  assert.ok(getNoticeClasses('error').includes('text-[#9E1C1C]'));
  assert.equal(getMetricToneClass('navy'), 'text-[#1B1464]');
  assert.equal(getMetricToneClass('warning'), 'text-[#8A5A00]');
});
