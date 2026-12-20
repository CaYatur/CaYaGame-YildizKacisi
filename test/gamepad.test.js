'use strict';
// Oyun kolu izin politikasıyla engellenirse (SecurityError) yoklama çökmemeli ve bir daha denenmemeli.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

test('getGamepads SecurityError fırlatırsa oyun kolu yoklaması kapanır, hata fırlatılmaz', () => {
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  let calls = 0;
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads() { calls++; throw new DOMException('blocked', 'SecurityError'); } } });
  try {
    delete globalThis.YK;
    require(path.join(__dirname, '..', 'js', 'input.js'));
    const I = globalThis.YK.Input;
    assert.doesNotThrow(() => I.poll(1));
    assert.equal(calls, 1);
    assert.doesNotThrow(() => { I.poll(1); I.anyPad(); });
    assert.equal(calls, 1, 'ilk hatadan sonra bir daha yoklanmamalı');
  } finally {
    if (desc) Object.defineProperty(globalThis, 'navigator', desc);
  }
});
