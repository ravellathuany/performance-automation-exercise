# Relatório de bônus: endpoints fora do SLO

**API testada:** E-commerce Performance Lab API (`http://localhost:3000`, código em `src/` deste repositório)
**Ferramenta:** k6 v1.2.3
**Data da execução:** 12/12/2026, das 15:09:43 às 15:12:22
**Comando:** `k6 run --out web-dashboard=export=reports/dashboard.html test/k6/ecommerce.test.js`

## SLO esperado (todos os endpoints)

- Latência/duração **média** das requests de até **400 ms**
- No máximo **1% de erros da aplicação** (5xx). Erros causados por requisição inválida do teste (4xx) não entram nessa conta.

## Resumo

Sob a carga combinada dos dois cenários (até 10 VUs no modelo fechado + até 30 iterações/s no modelo aberto, com picos acima de 100 requisições/s na API), os dois endpoints abaixo violaram o SLO, um por latência e outro por taxa de erros:

| # | Endpoint | Problema | Valor medido | SLO |
|---|---|---|---|---|
| 1 | `GET /search/products` | Latência | média **1,77 s** (p95 2,01 s) | ≤ 400 ms |
| 2 | `POST /orders` | Erros | **72,34%** de HTTP 503 (68 de 94) | ≤ 1% |

Sob a mesma carga, endpoints como `POST /auth/register` (15 ms), `POST /auth/login` (15 ms), `GET /products/:id`, `GET /products/:id/stock` e `POST /cart/items` (média abaixo de 1 ms) responderam com 0% de erros. Isso mostra que **o problema está nos endpoints específicos**, e não na máquina, na rede ou no gerador de carga.

---

## Como o problema foi detectado

O teste aplica o SLO **separadamente em cada endpoint**. Toda request recebe a tag `endpoint`, e os thresholds são criados por tag ([`test/k6/config.js`](../test/k6/config.js)):

```js
for (const endpoint of ENDPOINTS) {
  thresholds[`http_req_duration{endpoint:${endpoint}}`] = ['avg<400'];   // latência média
  thresholds[`erros_aplicacao{endpoint:${endpoint}}`] = ['rate<0.01'];   // erros 5xx
}
```

`erros_aplicacao` é uma métrica customizada que só conta respostas **5xx**, para separar erros da aplicação de erros do próprio teste ([`test/k6/utils.js`](../test/k6/utils.js)):

```js
export function registrarErroAplicacao(res, endpoint) {
  errosAplicacao.add(res.status >= 500, { endpoint });
}
```

### Saída do k6: thresholds violados (trecho de [`reports/resumo-execucao.txt`](../reports/resumo-execucao.txt))

```
erros_aplicacao
✗ 'rate<0.01' rate=14.99%
  {endpoint:orders_create}
  ✗ 'rate<0.01' rate=72.34%

http_req_duration
✗ 'avg<400' avg=796.54ms
  {endpoint:search_products}
  ✗ 'avg<400' avg=1.77s
```

### Saída do k6: métricas por endpoint

```
erros_aplicacao..................: 14.99% 1572 out of 10483
  { endpoint:auth_login }........: 0.00%  0 out of 95
  { endpoint:auth_register }.....: 0.00%  0 out of 94
  { endpoint:cart_add_item }.....: 0.00%  0 out of 94
  { endpoint:orders_create }.....: 72.34% 68 out of 94
  { endpoint:product_detail }....: 0.00%  0 out of 94
  { endpoint:product_stock }.....: 0.00%  0 out of 2456
  { endpoint:search_products }...: 0.00%  0 out of 2456

http_req_duration................: avg=796.54ms min=0s      med=62.21ms  max=2.52s   p(90)=2.49s   p(95)=2.5s    p(99)=2.51s
  { endpoint:orders_create }.....: avg=57.39ms  min=49.87ms med=56.77ms  max=77.53ms p(90)=63.68ms p(95)=64.89ms p(99)=68.18ms
  { endpoint:search_products }...: avg=1.77s    min=49.42ms med=2s       max=2.02s   p(90)=2.01s   p(95)=2.01s   p(99)=2.01s

✗ orders create: status 201
  ↳  27% — ✓ 26 / ✗ 68
```

---

## Detalhe por endpoint

### 1. `GET /search/products`: latência acima do SLO

**Request realizada** (`buscarProdutos`, com dados da massa `massa-catalogo.json`):

```js
http.get(`${env.baseUrl}/search/products?q=notebook&category=Computers&minPrice=500&maxPrice=5000&limit=10`,
         params('search_products', 'GET /search/products'));
```

| Métrica | Valor |
|---|---|
| Requests | 2456 |
| Duração média | **1,77 s** (4,4× o SLO) |
| Mediana | 2,00 s |
| p90 / p95 / p99 | 2,01 s / 2,01 s / 2,01 s |
| Mínimo | 49,42 ms |
| Erros 5xx | 0% |

**Análise:** a degradação é **abrupta**. Não há valores intermediários: ou a busca responde em ~50 ms (carga baixa), ou em ~2 s (mediana, p90 e p99 praticamente iguais). Ao passar de um certo volume de requisições, a busca "trava" num patamar de 2 s.

**Reprodução isolada:** a mesma chamada, primeiro com a API ociosa e depois logo após uma rajada de 120 requisições:

```
sem carga:   GET /search/products -> HTTP 200 duracao_total=0.101s
sob rajada:  GET /search/products -> HTTP 200 duracao_total=2.020s
```

**Teste focado** ([`test/k6/evidencias/busca-latencia.test.js`](../test/k6/evidencias/busca-latencia.test.js)):
- O teste chama **somente** `GET /search/products`, no modelo aberto.
- Primeiro roda 30 s a **20 buscas/s** e depois sobe para **90 buscas/s** e mantém essa taxa por 40 s.
- Dashboard: [`reports/evidencias/busca-latencia.html`](../reports/evidencias/busca-latencia.html). Resumo do console: [`reports/evidencias/busca-latencia-resumo.txt`](../reports/evidencias/busca-latencia-resumo.txt).

```
http_req_duration{endpoint:search_products}
✗ 'avg<400' avg=1.57s

http_req_duration................: avg=1.57s min=49.17ms med=2s max=2.01s p(90)=2s p(95)=2.01s p(99)=2.01s
http_req_failed..................: 0.00%  0 out of 5067
✓ search: status 200
```

No gráfico abaixo, a duração p95 (azul) fica perto de 0 enquanto a taxa (verde) está em 20 req/s. Quando a taxa ultrapassa ~60 req/s, a duração salta para o patamar de 2 s. A busca não retorna erro, apenas fica lenta: todas as respostas foram HTTP 200.

![Teste focado: latência da busca](evidencias/03-busca-latencia-dashboard.png)

### 2. `POST /orders`: taxa de erros acima do SLO

**Request realizada** (`criarPedido`, autenticada com o token do login do próprio VU e com um item adicionado ao carrinho na request anterior):

```js
http.post(`${env.baseUrl}/orders`, null, params('orders_create', 'POST /orders', token));
// headers: Content-Type: application/json, Authorization: Bearer <token do login>
```

| Métrica | Valor |
|---|---|
| Requests | 94 |
| Erros 5xx (HTTP 503) | **72,34%** (68 de 94), 72× o SLO de 1% |
| Pedidos criados com sucesso | 26 (`pedidos_criados`) |
| Duração média | 57,39 ms (dentro do SLO) |

**Por que é erro da aplicação, e não do teste:** antes de cada `POST /orders`, a mesma jornada executou com sucesso `POST /auth/register` (0% de erro), `POST /auth/login` (0%) e `POST /cart/items` (0%, status 201). Ou seja, o token era válido e o carrinho tinha item. No smoke test (carga mínima), **100%** dos pedidos foram criados com status 201. A falha só aparece sob carga e é um **503**, código de erro do servidor.

**Teste focado** ([`test/k6/evidencias/pedidos-erros.test.js`](../test/k6/evidencias/pedidos-erros.test.js)):
- Cada iteração adiciona um item ao carrinho e cria o pedido.
- No `setup()`, cada VU recebe um usuário próprio, já cadastrado e autenticado. Assim, um VU nunca esvazia o carrinho de outro.
- Primeiro roda 30 s com **1 VU** e depois sobe para **20 VUs** e mantém por 40 s.
- Dashboard: [`reports/evidencias/pedidos-erros.html`](../reports/evidencias/pedidos-erros.html). Resumo do console: [`reports/evidencias/pedidos-erros-resumo.txt`](../reports/evidencias/pedidos-erros-resumo.txt).

```
erros_aplicacao{endpoint:orders_create}
✗ 'rate<0.01' rate=85.46%

✓ register: status 201
✓ login: status 200
✓ cart: status 201
✗ orders create: status 201
  ↳  14% — ✓ 143 / ✗ 841
erros_aplicacao................: 41.88% 841 out of 2008
  { endpoint:orders_create }...: 85.46% 841 out of 984
```

Todos os `POST /cart/items` retornaram 201 (o item estava no carrinho), mas **841 de 984** pedidos falharam com 503.

No gráfico abaixo, a taxa de falhas (roxo) fica em **0%** enquanto há 1 VU (cerca de 2 req/s). Ela sobe quando os VUs aumentam e a taxa de requisições passa de ~10 req/s.

Esse gráfico mostra a taxa de falha de **todas** as requests do teste, por isso estabiliza perto de 45%. Esse total inclui os `POST /cart/items`, que sempre dão certo. Considerando só o `POST /orders`, a taxa é de 85%.

![Teste focado: erros na criação de pedido](evidencias/04-pedidos-erros-dashboard.png)

---

## Evidências visuais (web dashboard do teste de carga completo)

Dashboard completo: [`reports/dashboard.html`](../reports/dashboard.html). O web dashboard mostra os valores somados de todos os endpoints. Os prints específicos de cada endpoint estão nas seções de teste focado acima.

**Visão geral:** taxa de requisições, duração p95 e taxa de falhas ao longo do teste (todos os endpoints somados). A taxa de falhas (roxo) e a duração p95 (azul) sobem junto com a taxa de requisições (verde) e voltam a cair no ramp-down:

![Dashboard: visão geral](evidencias/01-dashboard-overview.png)

**Dashboard completo** (timings e tabelas de resumo; `http_req_failed` e `erros_aplicacao` em 15,0%, `checks` em 89,7%):

![Dashboard completo](evidencias/02-dashboard-completo.png)

---

## Conclusão

| Endpoint | Tipo de problema | Comportamento observado |
|---|---|---|
| `GET /search/products` | Latência | Degrada **abruptamente** acima de ~60 req/s (patamar fixo de ~2 s). Média de 1,77 s no teste completo e de 1,57 s no teste focado |
| `POST /orders` | Erros | 503 em **~72%** das chamadas no teste completo e em **~85%** no teste focado; 0% com carga baixa |
