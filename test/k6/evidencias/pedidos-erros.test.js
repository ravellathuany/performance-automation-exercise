// Evidência do bônus: erros de POST /orders com carga baixa (1 VU) e depois alta (20 VUs)
import { fail, sleep } from 'k6';
import exec from 'k6/execution';
import { adicionarItemCarrinho, cadastrarUsuario, criarPedido, login } from '../requests.js';
import { inteiroEntre } from '../utils.js';

const MAX_VUS = 20;

export const options = {
  scenarios: {
    pedidos_carga_crescente: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '30s', target: 1 },       // fase 1: carga baixa
        { duration: '10s', target: MAX_VUS }, // ramp-up
        { duration: '40s', target: MAX_VUS }, // fase 2: carga alta
        { duration: '10s', target: 0 },       // ramp-down
      ],
      gracefulRampDown: '5s',
    },
  },
  thresholds: {
    'erros_aplicacao{endpoint:orders_create}': ['rate<0.01'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
};

// Um usuário por VU, para um VU nunca esvaziar o carrinho de outro
export function setup() {
  const tokens = [];
  for (let i = 0; i < MAX_VUS; i++) {
    const usuario = {
      name: `Cliente Evidencia ${i}`,
      email: `k6.evidencia.${Date.now()}.${i}@perf.test`,
      password: 'Senha123456',
    };
    cadastrarUsuario(usuario);
    const token = login(usuario.email, usuario.password);
    if (!token) fail('setup: não foi possível autenticar os usuários do teste');
    tokens.push(token);
    sleep(0.2); // não degradar a API antes do teste
  }
  sleep(2); // esvazia a janela de 1s que a API usa para medir a carga
  return { tokens };
}

export default function (data) {
  const token = data.tokens[(exec.vu.idInTest - 1) % MAX_VUS];
  adicionarItemCarrinho(token, inteiroEntre(1, 5000), 1);
  criarPedido(token);
  sleep(1);
}
