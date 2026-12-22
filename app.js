import {stages, snapshot, validate, selectItems} from './model.js';

const $ = id => document.getElementById(id);
const icons = {
  building:'M3 21h18M5 21V4h10v17M15 10h5v11M9 8h2m-2 4h2m-2 4h2',
  demo:'M3 7h3m5 0h10M3 17h10m5 0h3M6 5h5v4H6zM13 15h5v4h-5z',
  down:'m6 9 6 6 6-6', right:'m9 6 6 6-6 6', close:'M6 6l12 12M6 18 18 6',
  copy:'M9 9h11v12H9zM5 15H3V3h11v2',
  download:'M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5',
  search:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0Zm-2 6 6 6',
  check:'m4 12 5 5L20 6', arrow:'m4 12 16 0m-6-6 6 6-6 6',
  turn:'M5 4v7q0 3 3 3h12m-5-5 5 5-5 5',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Zm-9-5v5l3 2'
};
const icon = key => '<svg aria-hidden="true" class="ico" viewBox="0 0 24 24"><path d="'+icons[key]+'"/></svg>';
document.querySelectorAll('[data-icon]').forEach(i => i.outerHTML = icon(i.dataset.icon));
const money = v => v == null ? '—' : (v/100).toLocaleString('ru-RU', {
  minimumFractionDigits:v%100 ? 2 : 0, maximumFractionDigits:2
}).replace(/^(\d)(\d{3})(?=,|$)/, '$1 $2') + ' ₽';
const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const qty = i => i.quantity + ' ' + i.unit;
const status = {matched:'Подобрано', pending:'Ожидает подбора', excluded:'Вне заказа'};
const types = ['tube','tube','bend','bend','tee','short','cap','tube','valve','tee'];
const thumb = i => '<svg aria-hidden="true" class="thumb"><use href="pipes.svg#'+types[i.id-1]+'"/></svg>';
const field = (label, value) => '<div><dt>'+label+'</dt><dd>'+esc(value)+'</dd></div>';
let order, view, filter = 'all', toastId;

function showDialog(title, html) {
  $('dialog-title').textContent = title;
  $('content').innerHTML = html;
  $('dialog').showModal();
}
function payer() {
  const p = order.payer;
  showDialog('Реквизиты плательщика', '<h3>'+esc(p.name)+'</h3><dl>'+
    field('ИНН',p.inn)+field('КПП',p.kpp)+field('Адрес',p.address)+
    field('Эл. почта',p.email)+field('Заявка','№ '+order.number)+'</dl><p>'+esc(p.note)+'</p>');
}
function shipping(i) {
  if (i.status !== 'matched') return '—';
  if (view.state === 'Отгрузка') return 'Отгружено';
  return i.shippingEta?.replace(/(\d)-(\d)/,'$1–$2') || 'Уточняем срок';
}
function product(i) {
  const available = i.status === 'matched';
  showDialog('Позиция № '+i.id, '<div class="detailname">'+thumb(i)+'<div><small>Ваш запрос</small><h3>'+
    esc(i.clientName)+'</h3></div></div><dl>'+field('Предложение',i.supplierName ?? status[i.status])+
    (available ? field('Артикул',i.supplierSku) : '')+field('Количество',qty(i))+
    (available ? field('Цена за единицу',money(i.unitPriceKopecks))+field('Сумма',money(i.lineTotalKopecks))+
      field('Отгрузка',shipping(i)) : field('Сумма',i.status === 'pending' ? 'Цена пока неизвестна' : 'Не входит в счёт'))+
    '</dl><p>'+(available ? 'Сроки указаны для отгрузки со склада. Время доставки не учитывается.' :
    i.status === 'excluded' ? 'В этом сценарии согласованы только 9 подобранных товаров.' :
    'Эта позиция не включена в итог. Стоимость и срок появятся после подбора.')+'</p>');
}
function describe(key) {
  const texts = {
    received:'Получили список из 10 позиций. Дальше проверим наличие и цены у поставщиков. От вас пока ничего не требуется.',
    matching:'Подобрали 9 из 10 позиций. Для тройника ещё уточняем цену и срок отгрузки. Пока от вас ничего не требуется.',
    offer:'Сверьте 9 предложенных товаров с заявкой. Сообщите менеджеру, можно ли собрать заказ без тройника или стоит дождаться подбора.',
    packing:'В сборке 9 согласованных позиций. Тройник оставили вне заказа. Дальше передадим товары на отгрузку. Действий не требуется.',
    shipped:'Все 9 согласованных позиций отгружены со склада. При получении сверьте товары со счётом.'
  };
  $('phase').textContent = view.title;
  $('description').textContent = texts[key];
  const waiting = key === 'matching';
  $('locate').innerHTML = (waiting ? 'Что ещё в подборе' : key === 'offer' ? 'Сверить товары' : 'Посмотреть состав') + icon('arrow');
  $('locate').onclick = () => {
    applyFilter(waiting ? 'pending' : 'all', true);
    $('products').scrollIntoView({block:'start'});
    $('filters').querySelector('[aria-pressed=true]').focus({preventScroll:true});
  };
  $('progress').innerHTML = Object.values(stages).map(({step,state}) => {
    const done = step < view.step || key === 'shipped';
    const current = step === view.step;
    return '<li class="'+(done ? 'done' : current ? 'active' : '')+'"'+(current ? ' aria-current="step"' : '')+
      '><span>'+(done ? icon('check') : step+1)+'</span>'+(done ? '<b class="sr">Пройдено. </b>' : '')+state+'</li>';
  }).join('');
}
function bill() {
  const paid = view.payment === 'paid', noBill = view.payment === 'none';
  $('balance').textContent = noBill ? 'Стоимость заявки' : paid ? 'Сумма заказа' : 'Сумма по счёту';
  $('paid').textContent = paid ? 'Оплачено' : noBill ? 'Счёт не выставлен' : 'Не оплачено';
  $('paid').className = view.payment;
  $('amount').textContent = noBill ? 'На расчёте' : money(view.total);
  $('explainer').textContent = noBill ? 'Сумма появится, когда поставщики подтвердят цены и наличие товаров.' :
    paid ? 'За 9 согласованных позиций. Тройник в эту сумму не входит.' :
    'За 9 позиций. После подбора оставшейся позиции итог может измениться.';
  $('download').hidden = noBill;
  $('notice').textContent = noBill ? 'Скачать счёт можно будет после подбора.' : 'Учебный счёт · Не для оплаты';
  $('download').title = 'Учебный счёт № '+order.invoice.number;
}
function row(i) {
  const found = i.status === 'matched', pending = i.status === 'pending';
  const sub = found ? icon('turn') + esc(i.supplierName) :
    '<span class="tag">'+ icon('clock')+status[i.status]+'</span>';
  const td = (label,value) => '<td data-label="'+label+'">'+value+'</td>';
  return '<tr data-id="'+i.id+'"><td><div class="product">'+thumb(i)+
    '<div><button class="item" aria-haspopup="dialog">'+esc(i.clientName)+'</button><div class="offer">'+sub+'</div></div></div></td>'+
    td('Количество',esc(qty(i)))+td('Цена за ед.',found ? money(i.unitPriceKopecks) : pending ? 'Уточняется' : '—')+
    td('Сумма',found ? '<b>'+money(i.lineTotalKopecks)+'</b>' : 'Не учтено')+
    td('Отгрузка',esc(shipping(i)).replace(' после оплаты','<small>после оплаты</small>'))+
    '<td>'+icon('right')+'</td></tr>';
}
function renderList() {
  const visible = selectItems(view.items,filter,$('query').value);
  $('lines').innerHTML = visible.map(row).join('');
  $('empty').hidden = !!visible.length;
  $('result').textContent = 'Показано позиций — '+visible.length;
  $('summary').innerHTML = view.total === null ? 'Сумма уточняется' :
    '<span>Итого по всей заявке · '+view.count+' из '+view.items.length+' позиций</span><strong>'+money(view.total)+'</strong>';
}
function applyFilter(next, clear=false) {
  filter = next;
  if(clear) $('query').value = '';
  for (const button of $('filters').children) button.setAttribute('aria-pressed',String(button.dataset.filter === filter));
  renderList();
}
function render() {
  const key = $('demo').value;
  view = snapshot(order,key);
  describe(key);
  bill();
  const options = {all:'Все',matched:'Подобраны',pending:'В подборе',excluded:'Вне заказа'};
  $('filters').innerHTML = Object.entries(options).map(([v,label]) => {
    const n = selectItems(view.items,v,'').length;
    return n ? '<button data-filter="'+v+'">'+label+' <span>'+n+'</span></button>' : '';
  }).join('');
  applyFilter('all',true);
}

async function start() {
  const response = await fetch('./order.json');
  if (!response.ok) throw Error('Заявка недоступна');
  order = await response.json();
  validate(order);
  $('heading').textContent = 'Заявка № '+order.number;
  document.title = $('heading').textContent+' · Поток';
  $('name').textContent = order.payer.name;
  $('company').disabled = false;
  $('company').onclick = $('details').onclick = payer;
  $('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(order.number);
      $('toast').textContent = 'Номер заявки скопирован';
      clearTimeout(toastId);
      toastId = setTimeout(()=> $('toast').textContent = '',2200);
    } catch { showDialog('Номер заявки','<p>Выделите и скопируйте номер</p><input readonly value="'+esc(order.number)+'">'); }
  };
  $('close').onclick = () => $('dialog').close();
  $('dialog').onclick = e => { if(e.target === $('dialog')) $('dialog').close(); };
  $('demo').onchange = render;
  $('query').oninput = renderList;
  $('clear').onclick = () => {applyFilter('all',true); $('query').focus();};
  $('filters').onclick = e => {
    const button = e.target.closest('button');
    if(button) applyFilter(button.dataset.filter);
  };
  $('lines').onclick = e => {
    const tr = e.target.closest('tr');
    if(tr && !getSelection().toString()) product(view.items.find(i => i.id === Number(tr.dataset.id)));
  };
  $('demo').value = 'matching';
  render();
  $('loading').hidden = true;
  document.querySelector('main').hidden = false;
}
start().catch(e => {
  console.error(e);
  $('loading').innerHTML = 'Не удалось проверить данные заявки. <button>Повторить загрузку</button>';
  $('loading').querySelector('button').onclick = () => location.reload();
});

