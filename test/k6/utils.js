import { sleep } from 'k6';
import exec from 'k6/execution';
import { errosAplicacao } from './metrics.js';

// Dados únicos para cadastro: VU + iteração + timestamp + aleatório nunca se repetem
export function gerarUsuarioUnico() {
  const sufixo = [
    exec.vu.idInTest,
    exec.scenario.iterationInTest,
    Date.now(),
    Math.floor(Math.random() * 1e6),
  ].join('-');

  return {
    name: `Cliente Performance ${sufixo}`,
    email: `k6.${sufixo}@perf.test`,
    password: `Senha${Math.floor(100000 + Math.random() * 900000)}`,
  };
}

export function sortear(lista) {
  return lista[Math.floor(Math.random() * lista.length)];
}

export function inteiroEntre(min, max) {
  return Math.floor(min + Math.random() * (max - min + 1));
}

// Think time aleatório (segundos), para os VUs não ficarem sincronizados
export function pensar(min = 1, max = 3) {
  sleep(min + Math.random() * (max - min));
}

// Headers (com token, se houver) e tags: `endpoint` para os thresholds e `name` para agrupar URLs com ID
export function params(endpoint, name, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return { headers, tags: { endpoint, name } };
}

// Lê um campo do JSON sem quebrar se a resposta não for JSON
export function campoJson(res, caminho) {
  try {
    return res.json(caminho);
  } catch (e) {
    return undefined;
  }
}

export function registrarErroAplicacao(res, endpoint) {
  errosAplicacao.add(res.status >= 500, { endpoint });
}
