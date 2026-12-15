// The stock bridge rejects direct paid inserts. Refuse before any provider write.
export async function requiresStockWorkflow(db,restaurantId){
 const installed=(await db.query("SELECT to_regclass('pos_stock_links') IS NOT NULL AS installed")).rows[0].installed;
 return installed&&(await db.query('SELECT 1 FROM pos_stock_links WHERE restaurant_id=$1 AND active',[restaurantId])).rows.length>0;
}
