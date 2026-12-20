// A QR table can also be served by the restaurant's shared pickup screen.
// Keep the original table service and billing mode intact.
export const qrPickupEligible = `(o.qr_service_mode='pickup' OR
  (o.source='qr' AND o.qr_service_mode='restaurant' AND o.status NOT IN ('served','cancelled')
   AND to_jsonb(o)->>'pickup_display_hidden_at' IS NULL
   AND to_jsonb(o)->>'pickup_collected_at' IS NULL
   AND EXISTS (SELECT 1 FROM pos_displays screen WHERE screen.restaurant_id=o.restaurant_id AND screen.mode='pickup')))`;
