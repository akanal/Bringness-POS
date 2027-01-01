// Draft migration boundary: existing restaurants stay untouched until explicitly reviewed.
// A stored mode is never proof of a functioning, certified production TSE.
export async function migratePosOperatingMode(db){
 await db.query(`ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS pos_operating_mode text
  CHECK (pos_operating_mode IN ('call_only','fiscal_pending'));`);
}

export async function requireNewPosPayment(client,restaurantId,companyId){
 // Read the authoritative restaurant row under a lock in the caller's transaction.
 // Using to_jsonb also supports the legacy schema during a rolling upgrade.
 const row=(await client.query(`SELECT to_jsonb(r)->>'pos_operating_mode' AS mode
  FROM restaurants r WHERE r.id=$1 AND r.company_id=$2 FOR SHARE OF r`,[restaurantId,companyId])).rows[0];
 if(!row)throw Object.assign(Error('Betrieb nicht gefunden.'),{status:404});
 // NULL is an unreviewed existing installation, NOT a certification or permission
 // for a newly onboarded operator. This compatibility branch must be eliminated
 // before final rollout of the new operating-mode policy.
 if(row.mode===null)return;
 throw Object.assign(Error(row.mode==='call_only'
  ?'Rufbetrieb: Zahlungen und Kassenbelege sind gesperrt.'
  :'Kassenbetrieb: produktive TSE-Freigabe fehlt.'),{status:409,code:'POS_FISCAL_LOCKED'});
}
