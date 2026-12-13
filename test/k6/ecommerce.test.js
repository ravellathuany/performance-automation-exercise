// Teste de performance da API de eCommerce. Como rodar: veja o README.
import http from 'k6/http';
import { check, fail, group } from 'k6';
import { SharedArray } from 'k6/data';
import { env } from './config.js';
import { duracaoJornadaCompra, usuariosCadastrados } from './metrics.js';
import {
  adicionarItemCarrinho,
  buscarProdutos,
  cadastrarUsuario,
  consultarEstoque,
  consultarProduto,
  criarPedido,
  listarPedidos,
  listarProdutos,
  login,
} from './requests.js';
import { campoJson, gerarUsuarioUnico, inteiroEntre, pensar, sortear } from './utils.js';

export { options } from './config.js';

// Massa de dados externa, carregada uma vez e compartilhada entre os VUs
const massaCatalogo = new SharedArray('massa-catalogo', function () {
  return JSON.parse(open('./data/massa-catalogo.json'));
});

// Roda uma vez antes dos VUs: confere a API, obtém o token do admin e as categorias
export function setup() {
  const status = http.get(`${env.baseUrl}/status`, { tags: { name: 'GET /status (setup)' } });
  if (!check(status, { 'setup: API disponível': (r) => r.status === 200 })) {
    fail(`API indisponível em ${env.baseUrl} (status ${status.status})`);
  }

  const adminToken = login(env.adminEmail, env.adminPassword);
  if (!adminToken) fail('Não foi possível autenticar o usuário administrador no setup');

  const resCategorias = http.get(`${env.baseUrl}/categories`, {
    tags: { name: 'GET /categories (setup)' },
  });
  const categorias = (campoJson(resCategorias, 'items') || []).slice(0, 10).map((c) => c.name);

  console.log(`setup: tipo de teste=${env.testType}, ${categorias.length} categorias carregadas, token obtido`);
  return { adminToken, categorias: categorias.length ? categorias : ['Computers'] };
}

// Modelo fechado: jornada de compra de um cliente novo, com think time
export function jornadaCompra(dadosSetup) {
  const inicio = Date.now();
  let token = null;
  let produtoId = null;

  group('01. Cadastro e login', () => {
    const usuario = gerarUsuarioUnico();
    const cadastro = cadastrarUsuario(usuario);
    if (cadastro.status === 201) usuariosCadastrados.add(1);
    pensar(1, 2);

    // Login com o usuário recém-cadastrado; o token autentica as próximas requests
    token = login(usuario.email, usuario.password);
  });

  if (!token) return;
  pensar(1, 3);

  group('02. Navegação no catálogo', () => {
    const filtro = sortear(massaCatalogo);
    const lista = listarProdutos({
      category: sortear(dadosSetup.categorias),
      page: inteiroEntre(1, 3),
      limit: 10,
      minPrice: filtro.minPrice,
      maxPrice: filtro.maxPrice,
    });

    const itens = campoJson(lista, 'items') || [];
    produtoId = itens.length ? sortear(itens).id : inteiroEntre(1, 5000);
    pensar(1, 3);

    consultarProduto(produtoId);
  });
  pensar(1, 3);

  group('03. Carrinho e pedido', () => {
    adicionarItemCarrinho(token, produtoId, 1);
    pensar(1, 2);
    criarPedido(token);
    pensar(1, 2);
    listarPedidos(token);
  });

  duracaoJornadaCompra.add(Date.now() - inicio);
  pensar(1, 2);
}

// Modelo aberto: navegação no catálogo, sem think time (o ritmo vem da taxa de chegada)
export function navegacaoCatalogo(dadosSetup) {
  const filtro = sortear(massaCatalogo);

  group('Busca e catálogo', () => {
    buscarProdutos({
      q: filtro.termo,
      category: filtro.categoria,
      minPrice: filtro.minPrice,
      maxPrice: filtro.maxPrice,
      limit: 10,
    });

    listarProdutos({
      category: sortear(dadosSetup.categorias),
      page: inteiroEntre(1, 5),
      limit: 20,
    });

    consultarEstoque(inteiroEntre(1, 5000));
  });

  group('Acompanhamento de pedidos', () => {
    // Token do admin obtido no setup()
    listarPedidos(dadosSetup.adminToken);
  });
}
