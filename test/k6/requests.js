// Uma função por endpoint: faz a request, registra erros 5xx e valida com checks
import http from 'k6/http';
import { check } from 'k6';
import { env } from './config.js';
import { pedidosCriados } from './metrics.js';
import { campoJson, params, registrarErroAplicacao } from './utils.js';

function queryString(filtro) {
  return Object.entries(filtro)
    .filter(([, valor]) => valor !== undefined && valor !== null && valor !== '')
    .map(([chave, valor]) => `${encodeURIComponent(chave)}=${encodeURIComponent(valor)}`)
    .join('&');
}

// --- Autenticação ---

export function cadastrarUsuario(usuario) {
  const res = http.post(
    `${env.baseUrl}/auth/register`,
    JSON.stringify(usuario),
    params('auth_register', 'POST /auth/register'),
  );
  registrarErroAplicacao(res, 'auth_register');
  check(res, {
    'register: status 201': (r) => r.status === 201,
    'register: retorna id do usuário': (r) => campoJson(r, 'user.id') !== undefined,
  });
  return res;
}

// Devolve o token para ser reaproveitado nas próximas requests (ou null se falhar)
export function login(email, password) {
  const res = http.post(
    `${env.baseUrl}/auth/login`,
    JSON.stringify({ email, password }),
    params('auth_login', 'POST /auth/login'),
  );
  registrarErroAplicacao(res, 'auth_login');
  const ok = check(res, {
    'login: status 200': (r) => r.status === 200,
    'login: retorna token': (r) => typeof campoJson(r, 'token') === 'string',
  });
  return ok ? campoJson(res, 'token') : null;
}

// --- Produtos ---

export function listarProdutos(filtro = {}) {
  const res = http.get(
    `${env.baseUrl}/products?${queryString(filtro)}`,
    params('products_list', 'GET /products'),
  );
  registrarErroAplicacao(res, 'products_list');
  check(res, {
    'products: status 200': (r) => r.status === 200,
    'products: retorna lista de itens': (r) => Array.isArray(campoJson(r, 'items')),
  });
  return res;
}

export function buscarProdutos(filtro = {}) {
  const res = http.get(
    `${env.baseUrl}/search/products?${queryString(filtro)}`,
    params('search_products', 'GET /search/products'),
  );
  registrarErroAplicacao(res, 'search_products');
  check(res, {
    'search: status 200': (r) => r.status === 200,
    'search: retorna lista de itens': (r) => Array.isArray(campoJson(r, 'items')),
  });
  return res;
}

export function consultarProduto(id) {
  const res = http.get(
    `${env.baseUrl}/products/${id}`,
    params('product_detail', 'GET /products/:id'),
  );
  registrarErroAplicacao(res, 'product_detail');
  check(res, {
    'product detail: status 200': (r) => r.status === 200,
    'product detail: id correto': (r) => campoJson(r, 'id') === id,
  });
  return res;
}

export function consultarEstoque(id) {
  const res = http.get(
    `${env.baseUrl}/products/${id}/stock`,
    params('product_stock', 'GET /products/:id/stock'),
  );
  registrarErroAplicacao(res, 'product_stock');
  check(res, {
    'stock: status 200': (r) => r.status === 200,
  });
  return res;
}

// --- Carrinho e pedidos (autenticados) ---

export function adicionarItemCarrinho(token, productId, quantity = 1) {
  const res = http.post(
    `${env.baseUrl}/cart/items`,
    JSON.stringify({ productId, quantity }),
    params('cart_add_item', 'POST /cart/items', token),
  );
  registrarErroAplicacao(res, 'cart_add_item');
  check(res, {
    'cart: status 201': (r) => r.status === 201,
  });
  return res;
}

export function criarPedido(token) {
  const res = http.post(
    `${env.baseUrl}/orders`,
    null,
    params('orders_create', 'POST /orders', token),
  );
  registrarErroAplicacao(res, 'orders_create');
  const ok = check(res, {
    'orders create: status 201': (r) => r.status === 201,
    'orders create: status PENDING': (r) => campoJson(r, 'status') === 'PENDING',
  });
  if (ok) pedidosCriados.add(1);
  return res;
}

export function listarPedidos(token) {
  const res = http.get(
    `${env.baseUrl}/orders`,
    params('orders_list', 'GET /orders', token),
  );
  registrarErroAplicacao(res, 'orders_list');
  check(res, {
    'orders list: status 200': (r) => r.status === 200,
  });
  return res;
}
