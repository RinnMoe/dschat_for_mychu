import assert from 'node:assert/strict'
import { test } from 'node:test'
import { selectWelcomeMessage } from '../src/i18n/welcomeMessages.ts'

const noRandom = () => assert.fail('Random selection should not run')
const newYear = new Date(2027, 0, 1)
const overrides = {
  alternatives: ['Alternate'],
  byDate: { '2027-01-01': 'Scheduled' },
}

test('uses the device-local date to prioritize a scheduled message', () => {
  assert.equal(selectWelcomeMessage('Default', overrides, newYear, noRandom), 'Scheduled')
})

test('uses the default directly with no alternatives and draws from both when configured', () => {
  const otherDay = new Date(2027, 0, 2)
  assert.equal(selectWelcomeMessage('Default', {}, otherDay, noRandom), 'Default')
  assert.equal(selectWelcomeMessage('Default', overrides, otherDay, () => 0), 'Default')
  assert.equal(selectWelcomeMessage('Default', overrides, otherDay, () => 0.99), 'Alternate')
})
