const feed = document.querySelector('#feed');
const notice = document.querySelector('#notice');
const connection = document.querySelector('#connection');
const orderId = document.querySelector('#order-id');
const wsUrl = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
let retryDelay = 500;

function setNotice(message, type = '') { notice.textContent = message; notice.className = `hint ${type}`; }
function addEvent(event, replay = false) {
  feed.querySelector('.hint')?.remove();
  const order = event.payload.order;
  const item = document.createElement('article');
  item.className = `event ${event.type === 'OrderCreated' ? 'created' : event.type === 'OrderDeleted' ? 'deleted' : ''}`;
  const top = document.createElement('div'); top.className = 'top';
  const type = document.createElement('strong'); type.textContent = `${replay ? 'REPLAY · ' : ''}${event.type}`;
  const time = document.createElement('span'); time.textContent = new Date(event.timestamp).toLocaleTimeString();
  top.append(type, time);
  const summary = document.createElement('p'); summary.textContent = `${order.customerName} · ${order.productName} · ${order.status}`;
  const id = document.createElement('code'); id.textContent = order.id;
  item.append(top, summary, id); feed.prepend(item);
  if (feed.children.length > 100) feed.lastElementChild.remove();
}
function connect() {
  const socket = new WebSocket(wsUrl);
  socket.onopen = () => { retryDelay = 500; connection.textContent = '● WebSocket connected'; connection.className = 'pill connected'; };
  socket.onmessage = ({ data }) => { const message = JSON.parse(data); if (message.type === 'event' || message.type === 'replay') addEvent(message.event, message.type === 'replay'); };
  socket.onclose = () => { connection.textContent = `● reconnecting in ${retryDelay}ms`; connection.className = 'pill'; setTimeout(connect, retryDelay); retryDelay = Math.min(retryDelay * 2, 10000); };
  socket.onerror = () => socket.close();
}
async function request(path, options) {
  const response = await fetch(path, { headers: { 'content-type': 'application/json' }, ...options });
  const payload = response.status === 204 ? null : await response.json();
  if (!response.ok) throw new Error(payload?.error ?? `Request failed (${response.status})`);
  return payload;
}
document.querySelector('#create-form').addEventListener('submit', async (event) => {
  event.preventDefault(); const values = Object.fromEntries(new FormData(event.currentTarget));
  try { const result = await request('/orders', { method:'POST', body:JSON.stringify(values) }); orderId.value = result.data.id; setNotice(`Created ${result.data.id}`, 'ok'); }
  catch (error) { setNotice(error.message, 'error'); }
});
document.querySelector('#update-form').addEventListener('submit', async (event) => {
  event.preventDefault(); const values = Object.fromEntries(new FormData(event.currentTarget));
  try { await request(`/orders/${values.id}`, { method:'PATCH', body:JSON.stringify({ status:values.status }) }); setNotice('Status update accepted; wait for the event feed.', 'ok'); }
  catch (error) { setNotice(error.message, 'error'); }
});
document.querySelector('#delete-order').addEventListener('click', async () => {
  if (!orderId.value) return setNotice('Enter an order ID first.', 'error');
  try { await request(`/orders/${orderId.value}`, { method:'DELETE' }); setNotice('Delete accepted; wait for the event feed.', 'ok'); }
  catch (error) { setNotice(error.message, 'error'); }
});
connect();
