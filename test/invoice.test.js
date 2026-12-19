var test = require('node:test');
var assert = require('node:assert/strict');

var invoice = require('../lib/invoice');
var pricing = require('../lib/pricing');

function assertClose(actual, expected, label) {
  assert.ok(
    Math.abs(actual - expected) < 0.01,
    label + ': expected ' + expected + ', got ' + actual
  );
}

test('Order #1001 model (5% and 12% HSN items, no coupon): invoice matches checkout pricing', function () {
  var items = [
    { id: 2, sku: 'GRN-002', name: 'Unpolished Toor Dal 1kg', hsn: '0713', price: 165, qty: 2 },
    { id: 7, sku: 'DRY-001', name: 'Desi Cow Ghee 500ml', hsn: '0405', price: 280, qty: 1 }
  ];
  var order = { id: 1001, items: items, coupon: '' };

  var inv = invoice.computeInvoiceFigures(order);
  var billed = pricing.computeTotals(items, '');

  assertClose(inv.subtotal, billed.subtotal, 'subtotal');
  assertClose(inv.discount, billed.discount, 'discount');
  assertClose(inv.tax, billed.tax, 'tax');
  assertClose(inv.cgst, billed.cgst, 'cgst');
  assertClose(inv.sgst, billed.sgst, 'sgst');
  assertClose(inv.total, billed.total, 'total');
  assert.deepEqual(
    inv.rows.map(function (r) { return r.gstPercent; }),
    [5, 12]
  );
});

test('Order #1002 model (SAVE10 coupon): coupon discount is applied before tax with HSN slabs', function () {
  var items = [
    { id: 1, sku: 'GRN-001', name: 'Indrayani Basmati Rice 5kg', hsn: '1006', price: 640, qty: 1 },
    { id: 4, sku: 'OIL-001', name: 'Cold-Pressed Sunflower Oil 1L', hsn: '1512', price: 190, qty: 2 }
  ];
  var order = { id: 1002, items: items, coupon: 'SAVE10' };

  var inv = invoice.computeInvoiceFigures(order);
  var billed = pricing.computeTotals(items, 'SAVE10');

  assertClose(inv.subtotal, 1020, 'subtotal');
  assertClose(inv.discount, 102, 'discount');
  assertClose(inv.tax, billed.tax, 'tax');
  assertClose(inv.cgst, billed.cgst, 'cgst');
  assertClose(inv.sgst, billed.sgst, 'sgst');
  assertClose(inv.total, billed.total, 'total');
});

test('Order #1004 model (SAVE10 on ₹2,240 with ₹150 cap): invoice respects maxDiscount cap before tax', function () {
  var items = [
    { id: 5, sku: 'OIL-002', name: 'Cold-Pressed Groundnut Oil 5L', hsn: '1508', price: 1120, qty: 2 }
  ];
  var order = { id: 1004, items: items, coupon: 'SAVE10' };

  var inv = invoice.computeInvoiceFigures(order);
  var billed = pricing.computeTotals(items, 'SAVE10');

  assertClose(inv.subtotal, 2240, 'subtotal');
  assertClose(inv.discount, 150, 'discount');
  assertClose(inv.tax, billed.tax, 'tax');
  assertClose(inv.cgst, billed.cgst, 'cgst');
  assertClose(inv.sgst, billed.sgst, 'sgst');
  assertClose(inv.total, billed.total, 'total');
});

test('Order #1008 model (all 18% HSN items, no coupon): invoice matches checkout pricing', function () {
  var items = [
    { id: 9, sku: 'BEV-001', name: 'Assam CTC Leaf Tea 500g', hsn: '0902', price: 250, qty: 2 }
  ];
  var order = { id: 1008, items: items, coupon: '' };

  var inv = invoice.computeInvoiceFigures(order);
  var billed = pricing.computeTotals(items, '');

  assertClose(inv.subtotal, 500, 'subtotal');
  assertClose(inv.discount, 0, 'discount');
  assertClose(inv.tax, 90, 'tax');
  assertClose(inv.cgst, 45, 'cgst');
  assertClose(inv.sgst, 45, 'sgst');
  assertClose(inv.total, 590, 'total');
});
