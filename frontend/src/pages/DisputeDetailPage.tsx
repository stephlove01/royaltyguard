import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from '../components/PageComponents'
import { getApiErrorMessage } from '../services/apiClient'
import { confirmDisputeDelivery, getDispute, sendDispute } from '../services/royaltyguardApi'
import type { DisputeRecord } from '../services/royaltyguardApi'
import { disputeDeliveryDescription } from '../utils/disputeDelivery'
import { formatDate, formatDecimal } from '../utils/formatters'

function DisputeDetailPage() {
  const { id } = useParams()
  const disputeId = Number(id)
  const validId = Boolean(id && /^\d+$/.test(id) && Number.isSafeInteger(disputeId) && disputeId > 0)
  const [dispute, setDispute] = useState<DisputeRecord | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [deliveryMessageId, setDeliveryMessageId] = useState('')
  const [deliveryThreadId, setDeliveryThreadId] = useState('')
  const [deliveryConfirmationChecked, setDeliveryConfirmationChecked] = useState(false)
  const [isConfirmingDelivery, setIsConfirmingDelivery] = useState(false)
  const [isSending, setIsSending] = useState(false)
  const [deliveryError, setDeliveryError] = useState('')

  useEffect(() => {
    if (!validId) return
    let active = true
    getDispute(disputeId)
      .then((record) => { if (active) setDispute(record) })
      .catch((requestError: unknown) => { if (active) setError(getApiErrorMessage(requestError, 'We could not load this dispute.')) })
      .finally(() => { if (active) setIsLoading(false) })
    return () => { active = false }
  }, [disputeId, validId, reloadKey])

  async function handleConfirmDelivery(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setDeliveryError('')
    setIsConfirmingDelivery(true)
    try {
      const confirmed = await confirmDisputeDelivery(disputeId, {
        messageId: deliveryMessageId.trim(),
        ...(deliveryThreadId.trim() ? { threadId: deliveryThreadId.trim() } : {}),
      })
      setDispute(confirmed)
      setDeliveryMessageId('')
      setDeliveryThreadId('')
      setDeliveryConfirmationChecked(false)
    } catch (requestError) {
      setDeliveryError(getApiErrorMessage(requestError, 'We could not confirm this delivery.'))
    } finally {
      setIsConfirmingDelivery(false)
    }
  }

  async function handleSendDispute() {
    setDeliveryError('')
    setIsSending(true)
    try {
      const sent = await sendDispute(disputeId)
      setDispute(sent)
    } catch (requestError) {
      setDeliveryError(getApiErrorMessage(requestError, 'RoyaltyGuard could not confirm dispute delivery.'))
      try {
        setDispute(await getDispute(disputeId))
      } catch {
        // Keep the original send error visible; the dispute can be refreshed later.
      }
    } finally {
      setIsSending(false)
    }
  }

  async function handleRefreshDelivery() {
    setDeliveryError('')
    try {
      setDispute(await getDispute(disputeId))
    } catch (requestError) {
      setDeliveryError(getApiErrorMessage(requestError, 'We could not refresh the delivery status.'))
    }
  }

  if (!validId) return <div className="mx-auto max-w-7xl"><EmptyState title="Dispute not found" description="The dispute ID in this address is not valid." action={<Link className="font-semibold text-brand underline underline-offset-4" to="/disputes">Back to disputes</Link>} /></div>

  return <div className="page-enter mx-auto max-w-7xl">
    <Link className="mb-6 inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-brand underline underline-offset-4" to="/disputes"><span aria-hidden="true">←</span> Back to disputes</Link>
    {error ? <ErrorState title="Dispute unavailable" message={error} onRetry={() => { setError(''); setIsLoading(true); setDispute(null); setReloadKey((current) => current + 1) }} /> : isLoading ? <LoadingState label="Loading dispute..." /> : dispute ? <>
      <PageHeader eyebrow="Automated delivery" title={dispute.subject} description={`Created ${formatDate(dispute.createdAt)} for discrepancy #${dispute.discrepancyId}.`} action={<StatusBadge status={dispute.status} />} />
      <section className="grid gap-4 border-b border-line py-6 sm:grid-cols-2 lg:grid-cols-4" aria-label="Dispute metadata">
        <div><p className="text-xs font-semibold text-muted">Recipient</p><p className="mt-2 break-all text-sm font-semibold text-ink">{dispute.recipient}</p></div>
        <div><p className="text-xs font-semibold text-muted">Sent</p><p className="mt-2 text-sm font-semibold text-ink">{dispute.sentAt ? formatDate(dispute.sentAt) : 'Not sent'}</p></div>
        <div><p className="text-xs font-semibold text-muted">Gmail message ID</p><p className="mt-2 break-all text-sm font-semibold text-ink">{dispute.providerMessageId ?? 'Not recorded'}</p></div>
        <div><p className="text-xs font-semibold text-muted">Follow-up</p><p className="mt-2 text-sm font-semibold text-ink">{dispute.followUpAt ? formatDate(dispute.followUpAt) : 'Not scheduled'}</p></div>
      </section>
      <section className="border-b border-line py-7" aria-labelledby="message-heading">
        <p className="text-[0.62rem] font-bold uppercase tracking-[0.18em] text-muted">Dispute message</p>
        <h2 id="message-heading" className="mt-1 font-display text-2xl font-medium text-ink">Sent automatically when eligible</h2>
        <p className="mt-3 max-w-3xl border-l-2 border-brand bg-lavender px-4 py-3 text-sm leading-6 text-brand-deep" role="status">{disputeDeliveryDescription(dispute.status, dispute.sendAttemptedAt)}</p>
        {deliveryError && <p className="mt-3 max-w-3xl text-sm text-red-700" role="alert">{deliveryError}</p>}
        {(dispute.status === 'draft' && !dispute.sendAttemptedAt) ||
        (dispute.status === 'send_failed' && !dispute.sendAttemptedAt) ? (
          <button className="mt-4 min-h-11 rounded-lg bg-brand px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50" disabled={isSending} onClick={handleSendDispute} type="button">
            {isSending ? 'Sending dispute...' : dispute.status === 'send_failed' ? 'Retry delivery' : 'Send Dispute'}
          </button>
        ) : null}
        {dispute.status === 'send_uncertain' && <button className="mt-4 min-h-11 rounded-lg border border-brand px-4 text-sm font-semibold text-brand disabled:opacity-50" disabled={isSending || isConfirmingDelivery} onClick={handleRefreshDelivery} type="button">Refresh delivery status</button>}
        <div className="mt-5 max-w-3xl whitespace-pre-wrap border-l-2 border-brand bg-white px-4 py-4 text-sm leading-7 text-ink">{dispute.body}</div>
      </section>
      {dispute.status === 'send_uncertain' && <section className="border-b border-line py-7" aria-labelledby="confirm-delivery-heading">
        <h2 id="confirm-delivery-heading" className="font-display text-2xl font-medium text-ink">Confirm a verified Gmail delivery</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">Check Gmail Sent or the n8n execution first. If you find the original message, enter its Gmail message ID here. This only records the verified delivery; it never sends or retries the email.</p>
        <form className="mt-5 grid max-w-2xl gap-4" onSubmit={handleConfirmDelivery}>
          <label className="grid gap-2 text-sm font-semibold text-ink">
            Gmail message ID
            <input autoComplete="off" className="min-h-11 rounded-lg border border-line bg-white px-3 font-normal" maxLength={255} onChange={(event) => setDeliveryMessageId(event.target.value)} required value={deliveryMessageId} />
          </label>
          <label className="grid gap-2 text-sm font-semibold text-ink">
            Gmail thread ID <span className="font-normal text-muted">(optional)</span>
            <input autoComplete="off" className="min-h-11 rounded-lg border border-line bg-white px-3 font-normal" maxLength={255} onChange={(event) => setDeliveryThreadId(event.target.value)} value={deliveryThreadId} />
          </label>
          <label className="flex items-start gap-3 text-sm text-ink">
            <input className="mt-1 size-4" checked={deliveryConfirmationChecked} onChange={(event) => setDeliveryConfirmationChecked(event.target.checked)} type="checkbox" />
            <span>I checked the original message in Gmail or its n8n execution and verified this message ID.</span>
          </label>
          {deliveryError && <p className="text-sm text-red-700" role="alert">{deliveryError}</p>}
          <button className="min-h-11 w-fit rounded-lg bg-brand px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50" disabled={!deliveryConfirmationChecked || !deliveryMessageId.trim() || isConfirmingDelivery} type="submit">
            {isConfirmingDelivery ? 'Confirming delivery...' : 'Record verified delivery'}
          </button>
        </form>
      </section>}
      <section className="py-7" aria-labelledby="linked-evidence-heading"><div className="flex items-end justify-between gap-4 border-b border-line pb-4"><div><p className="text-[0.62rem] font-bold uppercase tracking-[0.18em] text-muted">Supporting context</p><h2 id="linked-evidence-heading" className="mt-1 font-display text-2xl font-medium text-ink">Linked discrepancy</h2></div><Link className="text-sm font-semibold text-brand underline underline-offset-4" to={`/discrepancies/${dispute.discrepancyId}`}>View discrepancy</Link></div><dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4 text-sm"><div><dt className="text-muted">Expected</dt><dd className="mt-1 font-semibold tabular-nums text-ink">{dispute.expectedAmount ? formatDecimal(dispute.expectedAmount) : 'Not returned'}</dd></div><div><dt className="text-muted">Actual</dt><dd className="mt-1 font-semibold tabular-nums text-ink">{dispute.actualAmount ? formatDecimal(dispute.actualAmount) : 'Not returned'}</dd></div><div><dt className="text-muted">Difference</dt><dd className="mt-1 font-semibold tabular-nums text-brand">{dispute.difference ? formatDecimal(dispute.difference) : 'Not returned'}</dd></div><div><dt className="text-muted">Statement</dt><dd className="mt-1 font-semibold text-ink">{dispute.platform ?? 'Not returned'}{dispute.statementPeriod ? ` · ${dispute.statementPeriod}` : ''}</dd></div></dl></section>
    </> : <EmptyState title="Dispute not found" description="This dispute is not available to your account." />}
  </div>
}

export default DisputeDetailPage
