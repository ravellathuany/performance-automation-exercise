// Variáveis de ambiente (`k6 run -e NOME=valor`), com valores padrão
export const env = {
  baseUrl: __ENV.BASE_URL || 'http://localhost:3000',
  adminEmail: __ENV.ADMIN_EMAIL || 'admin@ecommerce.local',
  adminPassword: __ENV.ADMIN_PASSWORD || '123456',
  testType: (__ENV.TEST_TYPE || 'load').toLowerCase(), // smoke | load
  vus: Number(__ENV.VUS || 10), // pico do modelo fechado
  rate: Number(__ENV.RATE || 30), // pico do modelo aberto (iterações/s)
};

// SLO aplicado a cada endpoint (tag `endpoint`): média ≤ 400 ms e ≤ 1% de erros 5xx
const ENDPOINTS = [
  'auth_register',
  'auth_login',
  'products_list',
  'product_detail',
  'product_stock',
  'search_products',
  'cart_add_item',
  'orders_create',
  'orders_list',
];

const thresholds = {
  checks: ['rate>0.90'],
  http_req_duration: ['avg<400', 'p(95)<1500'],
  erros_aplicacao: ['rate<0.01'],
  duracao_jornada_compra: ['p(95)<20000'],
  pedidos_criados: ['count>0'],
};

for (const endpoint of ENDPOINTS) {
  thresholds[`http_req_duration{endpoint:${endpoint}}`] = ['avg<400'];
  thresholds[`erros_aplicacao{endpoint:${endpoint}}`] = ['rate<0.01'];
}

const cenariosCarga = {
  // Modelo fechado: carga definida pela quantidade de VUs
  compradores_modelo_fechado: {
    executor: 'ramping-vus',
    exec: 'jornadaCompra',
    startVUs: 0,
    stages: [
      { duration: '30s', target: env.vus }, // ramp-up
      { duration: '1m30s', target: env.vus }, // platô
      { duration: '30s', target: 0 }, // ramp-down
    ],
    gracefulRampDown: '10s',
    tags: { modelo: 'fechado' },
  },

  // Modelo aberto: carga definida pela taxa de chegada (throughput)
  catalogo_modelo_aberto: {
    executor: 'ramping-arrival-rate',
    exec: 'navegacaoCatalogo',
    startTime: '30s', // entra quando os compradores já estão no platô
    timeUnit: '1s',
    startRate: 1,
    preAllocatedVUs: 30,
    maxVUs: 300,
    stages: [
      { duration: '30s', target: env.rate }, // ramp-up da vazão
      { duration: '1m', target: env.rate }, // vazão constante
      { duration: '20s', target: 0 }, // ramp-down da vazão
    ],
    tags: { modelo: 'aberto' },
  },
};

// Smoke: poucas iterações, para validar o script antes da carga
const cenariosSmoke = {
  compradores_modelo_fechado: {
    executor: 'per-vu-iterations',
    exec: 'jornadaCompra',
    vus: 2,
    iterations: 2,
    maxDuration: '1m',
  },
  catalogo_modelo_aberto: {
    executor: 'constant-arrival-rate',
    exec: 'navegacaoCatalogo',
    rate: 1,
    timeUnit: '1s',
    duration: '10s',
    preAllocatedVUs: 2,
    maxVUs: 5,
  },
};

export const options = {
  scenarios: env.testType === 'smoke' ? cenariosSmoke : cenariosCarga,
  thresholds,
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
};
