// Keep deferred public flows closed unless a build explicitly enables them.
export const enabledWhenExplicit = (value: string | undefined) => value === 'true'
export const registrationEnabled = enabledWhenExplicit(import.meta.env.VITE_REGISTRATION_ENABLED)
export const onlinePaymentsEnabled = enabledWhenExplicit(import.meta.env.VITE_ONLINE_PAYMENTS_ENABLED)
export const emailDeliveryEnabled = enabledWhenExplicit(import.meta.env.VITE_EMAIL_DELIVERY_ENABLED)
