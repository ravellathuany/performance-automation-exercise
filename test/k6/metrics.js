import { Counter, Rate, Trend } from 'k6/metrics';

// Duração total da jornada de compra, think time incluso (`true` = valor em ms)
export const duracaoJornadaCompra = new Trend('duracao_jornada_compra', true);

export const usuariosCadastrados = new Counter('usuarios_cadastrados');

export const pedidosCriados = new Counter('pedidos_criados');

// Só erros da aplicação (5xx): o SLO não conta erros 4xx causados pelo teste
export const errosAplicacao = new Rate('erros_aplicacao');
