// Entwurf für Bringness POS #373.
// Der Aufrufer liefert eine abgeschlossene Schicht mit konsistentem Datenstand.
// forecast und sales sind auf Konto, Standort und Schichtzeitraum eingegrenzt.
// sales.items enthält Nettomengen nach Stornos, aggregiert nach Artikel-ID.
// complete setzt eine belegte Abdeckung des ganzen Zeitraums voraus.
// Bei Fremdkassen setzt mapped eindeutige Schicht- und Artikelzuordnungen voraus.
export function reconcileShift({shift, forecast, sales, earlySelloutItemIds = []}) {
  if (!shift.closedAt || !forecast || !sales?.complete) return null;
  if (sales.external && !sales.mapped) return null;

  const start = Date.parse(shift.startsAt);
  const end = Date.parse(shift.closedAt);
  const captured = Date.parse(forecast.capturedAt);
  if (!(start < end && captured < start)) return null;
  if (Date.parse(sales.startsAt) !== start || Date.parse(sales.endsAt) !== end) return null;
  if (!Number.isSafeInteger(sales.revision) || sales.revision < 1) return null;

  const sold = new Map(sales.items.map(({itemId, netQuantity}) => [itemId, netQuantity]));
  const earlySellouts = new Set(earlySelloutItemIds);
  const items = [];

  for (const {itemId, expectedQuantity} of forecast.items) {
    // Bei belegter Vollständigkeit steht ein fehlender Eintrag für null Verkäufe.
    const netQuantity = sold.has(itemId) ? sold.get(itemId) : 0;
    if (!Number.isFinite(expectedQuantity) || expectedQuantity < 0 ||
        !Number.isFinite(netQuantity) || netQuantity < 0) continue;

    const lowerBound = earlySellouts.has(itemId);
    items.push({
      itemId,
      expectedQuantity,
      netQuantity,
      demandEvidence: lowerBound ? 'lower_bound' : 'observed',
      // Ein Ausverkauf belegt nur eine Unterschätzung, wenn die Prognose
      // unter der verkauften Menge liegt. Er belegt keine Überschätzung.
      correctionEvidence: lowerBound
        ? Math.max(0, netQuantity - expectedQuantity)
        : netQuantity - expectedQuantity,
    });
  }

  return {
    accountId: shift.accountId,
    locationId: shift.locationId,
    shiftId: shift.id,
    salesRevision: sales.revision,
    forecastCapturedAt: forecast.capturedAt,
    items,
  };
}

// Vertrag für die spätere Anbindung: atomar pro Konto, Standort und Schicht
// speichern, ältere oder gleiche Revisionen ignorieren und den Vergleich bei
// Nachmeldungen ersetzen. Das Lernmodell liest nur den jeweils aktuellen
// Vergleich vergleichbarer Schichten und behandelt Untergrenzen entsprechend.
export async function saveShiftReconciliation(input, repository) {
  const reconciliation = reconcileShift(input);
  if (reconciliation === null) return {status: 'skipped'};

  const updated = await repository.upsertIfNewer(reconciliation);
  return {status: updated ? 'saved' : 'unchanged'};
}

export async function migrateShiftReconciliations(db) {
  await db.query(`
    CREATE TABLE IF NOT EXISTS ai_shift_reconciliations (
      account_id uuid NOT NULL REFERENCES ai_accounts(id),
      location_id uuid NOT NULL REFERENCES ai_locations(id),
      shift_id text NOT NULL,
      sales_revision bigint NOT NULL CHECK (sales_revision > 0),
      forecast_captured_at timestamptz NOT NULL,
      items jsonb NOT NULL CHECK (jsonb_typeof(items) = 'array'),
      PRIMARY KEY (account_id, location_id, shift_id)
    )
  `);
}

export function shiftReconciliationRepository(db) {
  return {
    async upsertIfNewer(record) {
      const result = await db.query(`
        INSERT INTO ai_shift_reconciliations
          (account_id, location_id, shift_id, sales_revision, forecast_captured_at, items)
        VALUES ($1, $2, $3, $4, $5, $6::jsonb)
        ON CONFLICT (account_id, location_id, shift_id) DO UPDATE SET
          sales_revision = EXCLUDED.sales_revision,
          forecast_captured_at = EXCLUDED.forecast_captured_at,
          items = EXCLUDED.items
        WHERE ai_shift_reconciliations.sales_revision < EXCLUDED.sales_revision
      `, [
        record.accountId,
        record.locationId,
        record.shiftId,
        record.salesRevision,
        record.forecastCapturedAt,
        JSON.stringify(record.items),
      ]);
      return result.rowCount === 1;
    },
  };
}
