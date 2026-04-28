const http = require('http');
const https = require('https');

// PUT YOUR STRIPE SECRET KEY HERE
const STRIPE_SECRET_KEY = 'YOUR_STRIPE_SECRET_KEY_HERE';

function getWeekBounds() {
  const now = new Date();
  const day = now.getDay(); // 0 = Sunday
  const monday = new Date(now);
  monday.setDate(now.getDate() - (day === 0 ? 6 : day - 1));
  monday.setHours(0, 0, 0, 0);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  sunday.setHours(23, 59, 59, 999);
  return { start: Math.floor(monday.getTime() / 1000), end: Math.floor(sunday.getTime() / 1000) };
}

function stripeRequest(path) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'api.stripe.com',
      path,
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${STRIPE_SECRET_KEY}`,
        'Content-Type': 'application/json'
      }
    };
    let data = '';
    const req = https.request(options, res => {
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(JSON.parse(data)));
    });
    req.on('error', reject);
    req.end();
  });
}

async function getWeeklyMRR() {
  const { start, end } = getWeekBounds();
  let allSubs = [];
  let hasMore = true;
  let startingAfter = null;

  while (hasMore) {
    let path = `/v1/subscriptions?status=active&created[gte]=${start}&created[lte]=${end}&limit=100`;
    if (startingAfter) path += `&starting_after=${startingAfter}`;
    const result = await stripeRequest(path);
    allSubs = allSubs.concat(result.data || []);
    hasMore = result.has_more;
    if (result.data && result.data.length > 0) {
      startingAfter = result.data[result.data.length - 1].id;
    } else {
      hasMore = false;
    }
  }

  let mrrAdded = 0;
  for (const sub of allSubs) {
    for (const item of (sub.items?.data || [])) {
      const amount = item.price?.unit_amount || 0;
      const currency = item.price?.currency || 'cad';
      const interval = item.price?.recurring?.interval;
      const intervalCount = item.price?.recurring?.interval_count || 1;
      let monthly = 0;
      if (interval === 'month') monthly = (amount / intervalCount) / 100;
      else if (interval === 'year') monthly = (amount / intervalCount / 12) / 100;
      mrrAdded += monthly;
    }
  }

  return { mrrAdded: Math.round(mrrAdded), count: allSubs.length, weekStart: new Date(start * 1000), weekEnd: new Date(end * 1000) };
}

const HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Weekly MRR</title>
<link href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Space+Mono:wght@400;700&display=swap" rel="stylesheet">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  
  body {
    background: #0a0a0a;
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    font-family: 'Space Mono', monospace;
    overflow: hidden;
  }

  .bg-grid {
    position: fixed;
    inset: 0;
    background-image: 
      linear-gradient(rgba(0,255,100,0.03) 1px, transparent 1px),
      linear-gradient(90deg, rgba(0,255,100,0.03) 1px, transparent 1px);
    background-size: 40px 40px;
    pointer-events: none;
  }

  .container {
    position: relative;
    z-index: 1;
    text-align: center;
    padding: 40px;
  }

  .label {
    font-family: 'Space Mono', monospace;
    font-size: 11px;
    letter-spacing: 6px;
    color: #00ff64;
    text-transform: uppercase;
    margin-bottom: 20px;
    opacity: 0.7;
  }

  .counter-row {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    margin: 20px 0;
  }

  .currency {
    font-family: 'Bebas Neue', sans-serif;
    font-size: 80px;
    color: #00ff64;
    opacity: 0.6;
    line-height: 1;
    margin-top: 8px;
  }

  .flip-container {
    display: flex;
    gap: 6px;
  }

  .flip-digit {
    width: 90px;
    height: 120px;
    background: #111;
    border: 1px solid #1a1a1a;
    border-radius: 8px;
    display: flex;
    align-items: center;
    justify-content: center;
    position: relative;
    overflow: hidden;
    box-shadow: 
      0 4px 20px rgba(0,0,0,0.5),
      inset 0 1px 0 rgba(255,255,255,0.05);
  }

  .flip-digit::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    top: 50%;
    height: 1px;
    background: rgba(0,255,100,0.1);
  }

  .flip-digit span {
    font-family: 'Bebas Neue', sans-serif;
    font-size: 90px;
    color: #fff;
    line-height: 1;
    text-shadow: 0 0 20px rgba(0,255,100,0.3);
    transition: all 0.3s ease;
  }

  .separator {
    font-family: 'Bebas Neue', sans-serif;
    font-size: 80px;
    color: #333;
    line-height: 1.1;
  }

  .week-label {
    font-size: 10px;
    letter-spacing: 4px;
    color: #333;
    text-transform: uppercase;
    margin-top: 24px;
  }

  .week-label span {
    color: #00ff64;
    opacity: 0.5;
  }

  .client-count {
    margin-top: 16px;
    font-size: 11px;
    letter-spacing: 3px;
    color: #222;
    text-transform: uppercase;
  }

  .client-count span {
    color: #00ff64;
    opacity: 0.4;
  }

  .pulse {
    position: fixed;
    top: 20px;
    right: 20px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #00ff64;
    animation: pulse 2s infinite;
  }

  @keyframes pulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.3; transform: scale(0.8); }
  }

  .goal-bar {
    margin-top: 32px;
    width: 400px;
    max-width: 100%;
  }

  .goal-text {
    display: flex;
    justify-content: space-between;
    font-size: 10px;
    letter-spacing: 3px;
    color: #222;
    text-transform: uppercase;
    margin-bottom: 8px;
  }

  .goal-text span { color: #00ff64; opacity: 0.4; }

  .bar-track {
    height: 3px;
    background: #111;
    border-radius: 2px;
    overflow: hidden;
  }

  .bar-fill {
    height: 100%;
    background: linear-gradient(90deg, #00ff64, #00cc50);
    border-radius: 2px;
    transition: width 1s ease;
    box-shadow: 0 0 10px rgba(0,255,100,0.5);
  }
</style>
</head>
<body>
<div class="bg-grid"></div>
<div class="pulse"></div>

<div class="container">
  <div class="label">Weekly MRR Added</div>
  
  <div class="counter-row">
    <div class="currency">$</div>
    <div class="flip-container" id="digits"></div>
  </div>

  <div class="goal-bar">
    <div class="goal-text">
      <span>Progress</span>
      <span id="goal-pct">0%</span>
    </div>
    <div class="bar-track">
      <div class="bar-fill" id="bar" style="width:0%"></div>
    </div>
  </div>

  <div class="week-label" id="week-label">Loading...</div>
  <div class="client-count" id="client-count"></div>
</div>

<script>
const GOAL = 1000;

function formatDigits(num) {
  return String(num).padStart(4, '0').split('');
}

function renderDigits(num) {
  const container = document.getElementById('digits');
  const digits = formatDigits(num);
  
  if (container.children.length === 0) {
    digits.forEach((d, i) => {
      if (i === 2) {
        const sep = document.createElement('div');
        sep.className = 'separator';
        sep.textContent = ',';
        container.appendChild(sep);
      }
      const el = document.createElement('div');
      el.className = 'flip-digit';
      el.innerHTML = '<span>' + d + '</span>';
      container.appendChild(el);
    });
  } else {
    let digitEls = container.querySelectorAll('.flip-digit span');
    digits.forEach((d, i) => {
      if (digitEls[i] && digitEls[i].textContent !== d) {
        digitEls[i].textContent = d;
      }
    });
  }
}

async function update() {
  try {
    const res = await fetch('/data');
    const data = await res.json();
    
    renderDigits(data.mrrAdded);
    
    const pct = Math.min(100, Math.round((data.mrrAdded / GOAL) * 100));
    document.getElementById('bar').style.width = pct + '%';
    document.getElementById('goal-pct').textContent = pct + '% of $1,000 goal';
    
    const start = new Date(data.weekStart);
    const end = new Date(data.weekEnd);
    const fmt = d => d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });
    document.getElementById('week-label').innerHTML = 
      'Week of <span>' + fmt(start) + ' — ' + fmt(end) + '</span>';
    
    document.getElementById('client-count').innerHTML = 
      '<span>' + data.count + '</span> new subscriptions this week';
      
  } catch(e) {
    console.error(e);
  }
}

update();
setInterval(update, 30000);
</script>
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  if (req.url === '/data') {
    try {
      const data = await getWeeklyMRR();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    } catch(e) {
      res.writeHead(500);
      res.end(JSON.stringify({ error: e.message }));
    }
  } else {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(HTML);
  }
});

server.listen(3000, () => {
  console.log('MRR Counter running at http://localhost:3000');
});
