import assert from 'node:assert/strict';
import test from 'node:test';

// What an iPhone, a Windows laptop and an Android phone call their voices.
const LISTS = {
  iphone: [['Karen', 'en-AU'], ['Daniel', 'en-GB'], ['Grandma (English (US))', 'en-US'], ['Bad News', 'en-US'], ['Samantha', 'en-US', true], ['Moira', 'en-IE'], ['Thomas', 'fr-FR']],
  windows: [['Microsoft David - English (United States)', 'en-US', true], ['Microsoft Aria Online (Natural) - English (United States)', 'en-US']],
  android: [['English United States', 'en_US', true], ['English United States', 'en_US'], ['English United Kingdom', 'en_GB']],
  mechanical: [['Albert', 'en-US'], ['Zarvox', 'en-US']],
};
const use = (name) => { const list = LISTS[name].map(([n, lang, d], i) => ({ name: n, lang, default: !!d, voiceURI: `${name}-${i}` })); globalThis.speechSynthesis = { getVoices: () => list, addEventListener() {}, removeEventListener() {}, cancel() {}, speak() {} }; };
use('iphone');
const { voiceNow, voices } = await import('../src/voice.js');

test('voices get short names, without joke voices or other languages', () => {
  use('iphone');
  assert.deepEqual(voices().map(([, n]) => n), ['Karen, Australian', 'Daniel, British', 'Samantha, American', 'Moira, Irish']);
  use('windows');
  assert.deepEqual(voices().map(([, n]) => n), ['David, American', 'Aria, American']);
  use('android');
  assert.deepEqual(voices().map(([, n]) => n), ['English United States', 'English United States 2', 'English United Kingdom']);
});

test('the coach has a voice even where only odd ones are there', () => {
  use('mechanical');
  assert.equal(voices().length, 2);
  assert.equal(voiceNow(), 'mechanical-0');
});

test('without a choice the clearest voice is used', () => {
  use('iphone');
  assert.equal(voiceNow(), 'iphone-4');
  use('windows');
  assert.equal(voiceNow(), 'windows-1');
});
