// Run with a dedicated PostgreSQL client. Leave keepCents unset until the owner confirms the price.
export async function repairTestCatalog(client, keepCents) {
  const shop = '8acc9c2b-3bfe-4d8d-94c2-c2cc6c8f1da8';
  const burger = '8a9640f8-e545-4e91-8a84-dac51610e669';
  const variants = new Map([[595,'6f60cfd9-bb29-4ed9-ad4f-a926cc7bc199'],[750,'eb77847e-566f-4ff6-bd7a-4926d838e334']]);
  if (keepCents !== undefined && !variants.has(keepCents)) throw Error('Unbekannter Preis');
  await client.query('BEGIN');
  try {
    const {rows:[catalog]} = await client.query('SELECT settings FROM pos_delivery_catalog WHERE restaurant_id=$1 FOR UPDATE',[shop]);
    const settings = catalog.settings;
    const {rows:categories} = await client.query("SELECT id FROM categories WHERE restaurant_id=$1 AND active AND name='Burger' FOR SHARE",[shop]);
    if (categories.length !== 1) throw Error('Burger-Kategorie nicht eindeutig');
    const {rows:[product]} = await client.query(`SELECT p.category_id FROM products p JOIN categories c ON c.id=p.category_id AND c.restaurant_id=p.restaurant_id
      WHERE p.restaurant_id=$1 AND p.id=$2 AND p.name='HAMBURGER' AND c.name IN ('Alkohol freie Getränke','Burger') FOR UPDATE OF p`,[shop,burger]);
    const mode = settings.items[burger] ?? settings.groups[product.category_id];
    if (!mode) throw Error('Bestellart fehlt');
    settings.items[burger] = mode;
    await client.query('UPDATE products SET category_id=$3 WHERE restaurant_id=$1 AND id=$2',[shop,burger,categories[0].id]);
    for (const [id,oldName,name] of [
      ['cdd9d833-0247-438d-b97e-3fb129f03f90','Coka-Cola','Coca-Cola'],
      ['e0133aa3-1cc4-4f32-9b0f-ce91d15547ad','Pizza Margariter','Pizza Margherita']
    ]) {
      const result = await client.query('UPDATE products SET name=$4 WHERE restaurant_id=$1 AND id=$2 AND name IN ($3,$4) RETURNING id',[shop,id,oldName,name]);
      if (!result.rows.length) throw Error('Produkt geändert: '+id);
    }
    if (keepCents !== undefined) {
      for (const [price,id] of variants) {
        const {rows:[item]} = await client.query("SELECT category_id FROM products WHERE restaurant_id=$1 AND id=$2 AND name='CHILI-CHEESEBURGER' AND price_cents=$3 AND active AND ai_stock_available FOR SHARE",[shop,id,price]);
        if (!item || item.category_id !== categories[0].id) throw Error('Variante geändert');
        if (price !== keepCents) settings.items[id]='off';
        else if (!['both','delivery'].includes(settings.items[id] ?? settings.groups[item.category_id])) throw Error('Variante nicht lieferbar');
      }
    }
    await client.query('UPDATE pos_delivery_catalog SET settings=$2,version=version+1 WHERE restaurant_id=$1 AND settings<>$2::jsonb',[shop,JSON.stringify(settings)]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}
