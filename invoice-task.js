// Shared by the posting form and the provider. All arithmetic is in cents.
export function invoiceResult(brief) {
  if (typeof brief !== 'string' || brief.length > 1024) return null
  let task
  try {
    task = JSON.parse(brief)
  } catch {
    return null
  }
  if (!task || task.type !== 'invoice.sum.v1' || Object.keys(task).length !== 2 ||
      !Array.isArray(task.amounts) || task.amounts.length < 1 || task.amounts.length > 32) return null
  let cents = 0n
  for (const amount of task.amounts) {
    if (typeof amount !== 'string' || !/^(?:0|[1-9]\d{0,8})(?:\.\d{1,2})?$/.test(amount)) return null
    const [whole, fraction = ''] = amount.split('.')
    cents += BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))
  }
  return JSON.stringify({
    type: task.type,
    amounts: task.amounts,
    total: `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`
  })
}
