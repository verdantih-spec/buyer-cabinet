import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validate,snapshot,selectItems,stages} from './model.js';
const source = JSON.parse(readFileSync(new URL('./order.json',import.meta.url),'utf8'));

test('Сверка с заявкой и суммой счёта в копейках',()=>{
  validate(source);
  const v = snapshot(source,'matching');
  assert.equal(v.items.length,10);
  assert.equal(v.count,9);
  assert.equal(v.total,13178600);
  assert.equal(v.payment,'unpaid');
  assert.equal(v.items[9].unitPriceKopecks,null);
  assert.equal(v.items[9].lineTotalKopecks,null);
});
test('До расчёта нет цены и предложения, после согласования десятая строка исключена',()=>{
  const v = snapshot(source,'received');
  assert.equal(v.total,null);
  assert.ok(v.items.every(i=>i.supplierName == null && i.unitPriceKopecks == null));
  for (const key of ['packing','shipped']) {
    const s = snapshot(source,key);
    assert.equal(s.items[9].status,'excluded');
    assert.equal(s.total,13178600);
    assert.equal(s.payment,'paid');
  }
  assert.equal(source.items[9].status,'pending');
});
test('Поиск по названию, артикулу и статусу',()=>{
  assert.equal(selectItems(source.items,'pending','тройник').length,1);
  assert.equal(selectItems(source.items,'matched','DEMO-010').length,0);
  assert.equal(selectItems(source.items,'all','sinikon demo-001')[0].id,1);
  assert.equal(selectItems(source.items,'all','ду110').length,2);
});
test('Ошибки данных останавливают вывод суммы',()=>{
  for (const patch of [{quantity:0},{unitPriceKopecks:2},{id:2},{lineTotalKopecks:null}]) {
    const copy=structuredClone(source);
    Object.assign(copy.items[0],patch);
    assert.throws(()=>validate(copy));
  }
});
test('Учебный PDF сохранён, порядок этапов не нарушен',()=>{
  assert.deepEqual(Object.values(stages).map(s=>s.step),[0,1,2,3,4]);
  const pdf=readFileSync(new URL('./invoice-demo.pdf',import.meta.url));
  assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
  assert.match(pdf.subarray(-30).toString(),/%%EOF/);
});

