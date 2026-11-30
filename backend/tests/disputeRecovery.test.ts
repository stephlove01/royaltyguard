import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pool } from '../src/database'
import {
  confirmUncertainDisputeSentForUser,
  recordN8nDisputeSendReceipt,
} from '../src/services/disputeService'
import type { SendReceipt } from '../src/services/disputeSendService'

test('persists a delayed n8n receipt for an uncertain attempt using its matching Gmail message ID', async (context) => {
  let updateSql = ''
  let updateValues: unknown[] = []
  context.mock.method(pool, 'execute', async (sql: string, values: unknown[] = []) => {
    updateSql = sql
    updateValues = values
    return [{ affectedRows: 1 }, undefined]
  })

  const receipt: SendReceipt = {
    success: true,
    provider: 'gmail',
    deliveryStatus: 'sent',
    disputeId: 7,
    idempotencyKey: 'dispute-7',
    messageId: 'gmail-message-1',
    threadId: 'gmail-thread-1',
    sentAt: '2026-11-30T12:00:00.000Z',
  }
  const persisted = await recordN8nDisputeSendReceipt(7, receipt)

  assert.equal(persisted, true)
  assert.match(updateSql, /status IN \('sending', 'send_uncertain'\)/)
  assert.match(updateSql, /send_attempted_at IS NOT NULL/)
  assert.deepEqual(updateValues, [
    'gmail-message-1',
    'gmail-thread-1',
    JSON.stringify(receipt),
    7,
  ])
})

test('records an owner-confirmed Gmail message ID without invoking email delivery', async (context) => {
  const calls: Array<{ sql: string; values: unknown[] }> = []
  context.mock.method(pool, 'execute', async (sql: string, values: unknown[] = []) => {
    calls.push({ sql, values })
    if (sql.includes('UPDATE disputes AS dp')) {
      return [{ affectedRows: 1 }, undefined]
    }

    return [[{
      id: 7,
      status: 'sent',
      providerMessageId: 'gmail-message-1',
    }], undefined]
  })

  const dispute = await confirmUncertainDisputeSentForUser(
    7,
    42,
    'gmail-message-1',
    'gmail-thread-1',
  )

  assert.equal(dispute?.status, 'sent')
  assert.equal(calls.length, 2)
  assert.match(calls[0].sql, /a\.user_id = \? AND dp\.status = 'send_uncertain'/)
  assert.match(calls[0].sql, /dp\.send_attempted_at IS NOT NULL/)
  assert.deepEqual(calls[0].values.slice(0, 2), ['gmail-message-1', 'gmail-thread-1'])
  const receipt = JSON.parse(String(calls[0].values[2])) as Record<string, unknown>
  assert.equal(receipt.confirmationSource, 'manual_gmail_review')
  assert.equal(receipt.confirmedBy, 42)
  assert.deepEqual(calls[0].values.slice(3), [7, 42])
})

test('rejects manual confirmation without an active uncertain attempt', async (context) => {
  let updateCount = 0
  context.mock.method(pool, 'execute', async (sql: string) => {
    if (sql.includes('UPDATE disputes AS dp')) updateCount += 1
    return [{ affectedRows: 0 }, undefined]
  })

  const dispute = await confirmUncertainDisputeSentForUser(7, 42, 'gmail-message-1')

  assert.equal(dispute, null)
  assert.equal(updateCount, 1)
})
