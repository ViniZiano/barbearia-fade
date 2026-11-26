export const relayConfigured = () =>
  !!(
    process.env.WHATSAPP_RELAY_URL?.startsWith("https://") &&
    process.env.WHATSAPP_RELAY_TOKEN
  );
export const twilioConfigured = () =>
  !!(
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_WHATSAPP_FROM &&
    process.env.TWILIO_REMINDER_CONTENT_SID &&
    process.env.TWILIO_WAITLIST_CONTENT_SID
  );
export const whatsappConfigured = () => relayConfigured() || twilioConfigured();
