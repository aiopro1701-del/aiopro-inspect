/* What changes when this app is cloned for another business: this file, and
   nothing else. The brand key decides which rows the backend hands back, so a
   second company is a new deploy of the same code against the same backend. */
window.CONFIG = {
  brand: 'aiopro-chimney',
  url:   'https://frxjedjcfzybflorlyvp.supabase.co',
  key:   'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZyeGplZGpjZnp5YmZsb3JseXZwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODYzMzUzNTAsImV4cCI6MjEwMTkxMTM1MH0.shcVYA8vhN8NzYl4KosH5Qn62r1loxSi3uITxOgjPR0',
  name:  'AIO Pro Chimney'
};

/* Every paper carries the prefix of what it is: EST- for an estimate, INS- for
   an inspection, INV- for an invoice or a receipt. The office database still
   hands some of them out as EST- whatever they are, so the number is put right
   here, in the one file every page loads, before anybody reads it. A number
   with no prefix at all is an old one a customer may already be holding, and
   it is left exactly as it is. */
window.DOC_PREFIX = { estimate: 'EST', inspection: 'INS', report: 'INS', invoice: 'INV', receipt: 'INV' };
window.docNo = function (kind, number) {
  var n = String(number == null ? '' : number).trim();
  var want = window.DOC_PREFIX[String(kind || '').toLowerCase()];
  if (!n || !want) return n;
  var m = /^(EST|INS|INV)-(.+)$/i.exec(n);
  if (!m) return n;
  return want + '-' + m[2];
};
