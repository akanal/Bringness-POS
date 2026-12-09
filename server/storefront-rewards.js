import {randomBytes} from 'node:crypto';
import {readJsonObject} from './http-body.js';

export const earnedStamps = `(SELECT count(*)::int FROM storefront_customer_orders link JOIN orders o ON o.id=link.order_id
  WHERE link.email=card.email AND o.restaurant_id=card.restaurant_id AND o.status='paid'
    AND o.source<>'shop_pickup_test' AND o.created_at>=card.joined_at)`;

export async function migrateStorefrontRewards(db) {
  await db.query(`CREATE TABLE IF NOT EXISTS storefront_rewards (
    code text PRIMARY KEY, email text NOT NULL, restaurant_id uuid NOT NULL,
    redeemed_at timestamptz, FOREIGN KEY(email,restaurant_id)
      REFERENCES storefront_stamp_cards(email,restaurant_id) ON DELETE CASCADE
  )`);
  await db.query(`ALTER TABLE storefront_rewards
    ADD COLUMN IF NOT EXISTS redeemed_reward text,
    ADD COLUMN IF NOT EXISTS redeemed_value_cents integer CHECK (redeemed_value_cents >= 0),
    ADD COLUMN IF NOT EXISTS redeemed_by uuid REFERENCES users(id) ON DELETE SET NULL`);
  await db.query(`CREATE INDEX IF NOT EXISTS storefront_rewards_redemption_report
    ON storefront_rewards(restaurant_id,redeemed_at) WHERE redeemed_at IS NOT NULL`);
  await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS storefront_rewards_pending
    ON storefront_rewards(email,restaurant_id) WHERE redeemed_at IS NULL`);
}

export const unusedStamps = `greatest(0,${earnedStamps} - card.target * (
  SELECT count(*)::int FROM storefront_rewards reward
  WHERE reward.email=card.email AND reward.restaurant_id=card.restaurant_id AND reward.redeemed_at IS NOT NULL))`;

async function transaction(db, work) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

export async function issueReward(db,email,restaurantId) {
  return transaction(db,async client => {
    const card = (await client.query('SELECT target FROM storefront_stamp_cards WHERE email=$1 AND restaurant_id=$2 FOR UPDATE',
      [email,restaurantId])).rows[0];
    if (!card) return null;
    const {stamps} = (await client.query(`SELECT ${unusedStamps} AS stamps FROM storefront_stamp_cards card
      WHERE email=$1 AND restaurant_id=$2`,[email,restaurantId])).rows[0];
    if (stamps < card.target) return null;
    const existing = (await client.query('SELECT code FROM storefront_rewards WHERE email=$1 AND restaurant_id=$2 AND redeemed_at IS NULL',
      [email,restaurantId])).rows[0];
    if (existing) return existing.code;
    const code = randomBytes(10).toString('hex').toUpperCase();
    await client.query('INSERT INTO storefront_rewards(code,email,restaurant_id) VALUES($1,$2,$3)',[code,email,restaurantId]);
    return code;
  });
}

export async function redeemReward(req,res,db,actor,json) {
  if (req.method !== 'POST') return json(res,405,{error:'Methode nicht erlaubt.'});
  const data = await readJsonObject(req,{maxBytes:2000});
  const code = typeof data.code === 'string' ? data.code.trim().toUpperCase() : '';
  const restaurantId = data.restaurantId;
  const valueCents = data.valueCents ?? null;
  if (valueCents !== null && (!Number.isInteger(valueCents) || valueCents < 0 || valueCents > 999999999)) {
    return json(res,400,{error:'Ungültiger Prämienwert.'});
  }
  if (!/^[A-F0-9]{20}$/.test(code) ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(restaurantId ?? '')) {
    return json(res,400,{error:'Gib einen gültigen Prämiencode ein.'});
  }
  const result = await transaction(db,async client => {
    const match = (await client.query(`SELECT card.email,card.target,card.reward
      FROM storefront_rewards reward JOIN storefront_stamp_cards card USING(email,restaurant_id)
      JOIN restaurants r ON r.id=card.restaurant_id
      JOIN users u ON u.company_id=r.company_id JOIN sessions s ON s.user_id=u.id
      WHERE reward.code=$1 AND r.id=$2 AND u.company_id=$3 AND u.id=$4
        AND s.token_hash=$5 AND s.expires_at>now() AND u.status='active'
        AND NOT coalesce(u.must_change_password,false) AND u.role IN ('owner','admin')
      FOR UPDATE OF card FOR SHARE OF r,u,s`,[code,restaurantId,actor.company_id,actor.id,actor.sessionHash])).rows[0];
    if (!match) return null;
    const entry = (await client.query('SELECT redeemed_at,redeemed_reward FROM storefront_rewards WHERE code=$1',[code])).rows[0];
    if (entry.redeemed_at) return {reward:entry.redeemed_reward??match.reward,alreadyRedeemed:true};
    const {stamps} = (await client.query(`SELECT ${unusedStamps} AS stamps FROM storefront_stamp_cards card
      WHERE email=$1 AND restaurant_id=$2`,[match.email,restaurantId])).rows[0];
    if (stamps < match.target) return null;
    await client.query(`UPDATE storefront_rewards
      SET redeemed_at=clock_timestamp(),redeemed_reward=$2,redeemed_by=$3,redeemed_value_cents=$4 WHERE code=$1`,
    [code,match.reward,actor.id,valueCents]);
    return {reward:match.reward,alreadyRedeemed:false};
  });
  return result ? json(res,200,result) : json(res,409,{error:'Dieser Code kann in diesem Betrieb nicht eingelöst werden.'});
}
