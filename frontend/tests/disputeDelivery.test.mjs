import assert from 'node:assert/strict'
import { test } from 'node:test'
import { disputeDeliveryDescription } from '../src/utils/disputeDelivery.ts'

test('reports confirmed Gmail delivery only when the backend status is sent', () => {
  assert.match(disputeDeliveryDescription('sent'), /Delivered to Gmail/)
})

test('explains that a pre-send failure is safe to retry only when no attempt remains recorded', () => {
  assert.match(disputeDeliveryDescription('send_failed'), /safely retry/)
  assert.match(disputeDeliveryDescription('send_failed', '2026-11-30T12:00:00Z'), /not safe to repeat automatically/)
})

test('preserves the uncertain-delivery duplicate warning', () => {
  assert.match(disputeDeliveryDescription('send_uncertain'), /Automatic resend is blocked/)
})
