// Сценарии — снимки одной заявки. Финальные этапы моделируют частичное согласование.
export const stages = {
  received: {step:0, state:'Принята', title:'Заявка принята', payment:'none'},
  matching: {step:1, state:'Подбор', title:'Подбираем товары', payment:'unpaid'},
  offer: {step:2, state:'Согласование', title:'Проверьте предложение', payment:'unpaid'},
  packing: {step:3, state:'Сборка', title:'Собираем заказ', payment:'paid'},
  shipped: {step:4, state:'Отгрузка', title:'Заказ отгружен', payment:'paid'}
};

export function snapshot(order, key) {
  const phase = stages[key];
  const items = order.items.map(row => {
    if (key === 'received') {
      const {id, clientName, quantity, unit} = row;
      return {id, clientName, quantity, unit, status:'pending'};
    }
    if (phase.payment === 'paid' && row.status === 'pending') {
      return {...row, status:'excluded'};
    }
    return row;
  });
  const matched = items.filter(i => i.status === 'matched');
  const total = matched.reduce((sum, i) => sum + i.quantity * i.unitPriceKopecks, 0);
  return {...phase, items, count:matched.length, total:matched.length ? total : null};
}

export function validate(order) {
  const {items, count, total} = snapshot(order, 'matching');
  if (order.currency !== 'RUB' || order.paymentStatus !== 'unpaid' ||
      count !== order.processedCount || items.length !== order.totalCount ||
      total !== order.totalKopecks || new Set(items.map(i => i.id)).size !== items.length)
    throw Error('Несоответствие сводных данных');
  for (const i of items) {
    if (!(i.quantity > 0) || !i.clientName || !i.unit) throw Error('Неверная строка');
    if (i.status === 'matched') {
      if (!Number.isSafeInteger(i.unitPriceKopecks) || i.unitPriceKopecks < 0 ||
          !i.supplierName || i.quantity * i.unitPriceKopecks !== i.lineTotalKopecks)
        throw Error('Проверьте предложение ' + i.id);
    } else if (i.status !== 'pending' || i.lineTotalKopecks != null || i.unitPriceKopecks != null) {
      throw Error('Проверьте статус ' + i.id);
    }
  }
}

export function selectItems(items, filter, term) {
  const words = term.trim().toLowerCase().split(/\s+/);
  return items.filter(i => {
    const text = [i.clientName, i.supplierName, i.supplierSku].join(' ').toLowerCase();
    return (filter === 'all' || filter === i.status) && words.every(w => text.includes(w));
  });
}
