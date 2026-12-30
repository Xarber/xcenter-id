// SPDX-License-Identifier: AGPL-3.0-only
// A live statement must finish before the same connection writes. The
// transaction protects each stable rowid range against concurrent writers.
// Callers may not delete, insert or change the scan's ordering keys.
export function* mutationPages(db,select,anchor,where='',args=[],size=32){
  if(!db.isTransaction)throw Error('An exclusive write transaction is required.');
  if(!/^[a-z_]+$/i.test(anchor)||!Number.isInteger(size)||size<1||size>256)
    throw Error('Invalid migration page.');
  const field=anchor+'.rowid';
  // CAST to text keeps signed 64-bit cursors lossless across JS calls.
  const cursor='CAST('+field+' AS TEXT) AS xid_cursor,';
  const sql='SELECT '+cursor+select+' WHERE '+(where?'('+where+') AND ':'')+field+'>=CAST(? AS INTEGER) ORDER BY '+field+' LIMIT '+size;
  const page=db.prepare(sql);
  let next='-9223372036854775808';
  for(;;){
    const rows=page.all(...args,next);
    for(const row of rows){
      next=String(BigInt(row.xid_cursor)+1n);
      delete row.xid_cursor;
      yield row;
    }
    if(rows.length<size||next==='9223372036854775808')return;
  }
}
