// Evidência do bônus: latência de GET /search/products com carga baixa (20/s) e depois alta (90/s)
import { SharedArray } from 'k6/data';
import { buscarProdutos } from '../requests.js';
import { sortear } from '../utils.js';

const massaCatalogo = new SharedArray('massa-catalogo', function () {
  return JSON.parse(open('../data/massa-catalogo.json'));
});

export const options = {
  scenarios: {
    busca_carga_crescente: {
      executor: 'ramping-arrival-rate',
      startRate: 20,
      timeUnit: '1s',
      preAllocatedVUs: 50,
      maxVUs: 300,
      stages: [
        { duration: '30s', target: 20 }, // fase 1: carga baixa
        { duration: '10s', target: 90 }, // ramp-up
        { duration: '40s', target: 90 }, // fase 2: carga alta
        { duration: '10s', target: 0 },  // ramp-down
      ],
    },
  },
  thresholds: {
    'http_req_duration{endpoint:search_products}': ['avg<400'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
};

export default function () {
  const filtro = sortear(massaCatalogo);
  buscarProdutos({
    q: filtro.termo,
    category: filtro.categoria,
    minPrice: filtro.minPrice,
    maxPrice: filtro.maxPrice,
    limit: 10,
  });
}
