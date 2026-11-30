export function disputeDeliveryDescription(
  status: string,
  sendAttemptedAt?: string | null,
): string {
  switch (status.toLowerCase()) {
    case 'sent':
      return 'Delivered to Gmail and recorded with a verified message receipt.'
    case 'sending':
      return 'Automatic delivery is in progress.'
    case 'send_failed':
      return sendAttemptedAt
        ? 'Delivery failed before Gmail confirmed a message. This attempt is not safe to repeat automatically; check the n8n execution before taking further action.'
        : 'Delivery failed before Gmail accepted a message. No email was sent, so you can safely retry after correcting the issue.'
    case 'send_uncertain':
      return 'Delivery could not be confirmed. Automatic resend is blocked to prevent a duplicate email. Check Gmail Sent or the n8n execution before confirming delivery.'
    case 'draft':
      return sendAttemptedAt
        ? 'A delivery attempt was recorded, but no Gmail message ID is available. Automatic resend is blocked; check the n8n execution before taking further action.'
        : 'No delivery attempt or Gmail message ID is recorded. Send the dispute when delivery configuration is ready.'
    default:
      return `Delivery status: ${status}.`
  }
}
