// Explicit synthetic licence for isolated payment regression fixtures.
export async function grantPosBaseFixture(query,company){
 await query("CREATE TABLE IF NOT EXISTS company_features(company_id uuid,feature_code text,status text,ends_at timestamptz,grace_until timestamptz)");
 await query("ALTER TABLE company_features ADD COLUMN IF NOT EXISTS payment_status text DEFAULT 'ok'");
 await query("CREATE TABLE IF NOT EXISTS billing_plans(id uuid,code text)");
 await query("CREATE TABLE IF NOT EXISTS company_entitlements(company_id uuid,plan_id uuid,status text,current_period_end timestamptz)");
 await query("INSERT INTO company_features(company_id,feature_code,status,ends_at,payment_status) VALUES($1,'pos_base','active',now()+interval '30 days','manual')",[company]);
}
