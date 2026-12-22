// Event supplies the advertised price. After booking, use the immutable Booking amount.
export function isFreeVenue(method: string, amount?: string) {
  return method === 'AT_VENUE' && amount !== undefined && /^0(?:\.0{1,2})?$/.test(amount)
}
