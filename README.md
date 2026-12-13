# Testes de Performance com k6: API de eCommerce

Projeto de teste de performance em **k6** para a E-commerce Performance Lab API,
feito para a disciplina de Automação de Testes de Performance da pós-graduação PGATS.

O repositório contém o **código da API** (`src/`), copiado sem alterações da
[API original](https://github.com/tiagotaq/ecommerce_performance_lab_api) disponibilizada para a disciplina,
e, na pasta **`test/k6/`**, toda a estrutura dos testes de carga.
A documentação original da API está no final deste arquivo, em [Sobre a API](#sobre-a-api).

O teste simula **dois perfis de uso ao mesmo tempo**:

| Cenário | Modelo de carga | O que o usuário faz |
|---|---|---|
| `compradores_modelo_fechado` | **Fechado** (quantidade de VUs) | Cadastra-se, faz login, navega no catálogo, adiciona ao carrinho, cria e consulta pedidos, com think time entre as ações |
| `catalogo_modelo_aberto` | **Aberto** (throughput em iterações/s) | Busca produtos, lista o catálogo, consulta estoque e acompanha pedidos, sem think time |

---

## Como executar

### 1. Subir a API (terminal 1)

Pré-requisito: Node.js 18 ou superior.

Na raiz deste repositório:

```bash
npm install
npm start          # API em http://localhost:3000
```

### 2. Rodar os testes (terminal 2, na raiz do repositório)

Pré-requisito: [k6 instalado](https://grafana.com/docs/k6/latest/set-up/install-k6/) (testado com o k6 v1.2.3).

```bash
# Smoke test: valida o script com carga mínima (~25 s)
k6 run -e TEST_TYPE=smoke test/k6/ecommerce.test.js

# Teste de carga completo (~2m40s), exportando o web dashboard em HTML
k6 run --out web-dashboard=export=reports/dashboard.html test/k6/ecommerce.test.js

# Evidências do bônus: um teste focado em cada endpoint fora do SLO (~1m30s cada)
k6 run --out web-dashboard=export=reports/evidencias/busca-latencia.html test/k6/evidencias/busca-latencia.test.js
k6 run --out web-dashboard=export=reports/evidencias/pedidos-erros.html test/k6/evidencias/pedidos-erros.test.js
```

> **Atenção:** no teste de carga o k6 termina com **código de saída 99**. Isso é
> esperado: significa que **thresholds foram ultrapassados**, ou seja, o teste encontrou
> endpoints que violam o SLO da API (veja [Resultados](#resultados-e-bônus)).

### Variáveis de ambiente aceitas

| Variável | Padrão | Para que serve |
|---|---|---|
| `BASE_URL` | `http://localhost:3000` | Endereço da API |
| `ADMIN_EMAIL` | `admin@ecommerce.local` | Usuário do login feito no `setup()` |
| `ADMIN_PASSWORD` | `123456` | Senha desse usuário |
| `TEST_TYPE` | `load` | `smoke` (validação rápida) ou `load` (carga completa) |
| `VUS` | `10` | Pico de usuários virtuais do modelo fechado |
| `RATE` | `30` | Pico de iterações por segundo do modelo aberto |

Exemplo: `k6 run -e BASE_URL=http://localhost:3000 -e VUS=20 -e RATE=40 test/k6/ecommerce.test.js`

---

## Estrutura do projeto

```
src/                               # Código da API (Node.js + Express)
tests/                             # Testes funcionais da API (Jest), já existentes no projeto original
test/k6/
├── ecommerce.test.js              # Ponto de entrada: SharedArray, setup() e os 2 cenários (jornadas)
├── config.js                      # Variáveis de ambiente, cenários (fechado e aberto) e thresholds
├── requests.js                    # Uma função por endpoint, com seus checks
├── utils.js                       # Dados únicos, think time, headers/tags e registro de erros 5xx
├── metrics.js                     # Métricas customizadas (Trend, Counter, Rate)
├── data/
│   └── massa-catalogo.json        # Massa de dados externa (termos de busca, categorias, preços)
└── evidencias/                    # Testes focados do bônus (reutilizam requests.js e utils.js)
    ├── busca-latencia.test.js     # GET /search/products: carga baixa -> carga alta (latência)
    └── pedidos-erros.test.js      # POST /orders: carga baixa -> carga alta (erros 503)
reports/
├── dashboard.html                 # Web dashboard da execução de carga (entregável)
├── resumo-execucao.txt            # Resumo do console da mesma execução
└── evidencias/                    # Dashboard e resumo de cada teste focado do bônus
docs/
├── relatorio-bonus.md             # Evidências dos endpoints fora do SLO (bônus)
└── evidencias/                    # Prints dos dashboards
```

---

## Onde cada conceito foi aplicado

### 1. Ramp-up e ramp-down (stages)
**Arquivo:** [`test/k6/config.js`](test/k6/config.js), cenários `compradores_modelo_fechado` e `catalogo_modelo_aberto`.

Os dois cenários usam `stages`:
- **Modelo fechado** (`ramping-vus`): sobe de 0 a `VUS` usuários em **30 s** (ramp-up), mantém o platô por **1m30s** e desce a 0 em **30 s** (ramp-down). O `gracefulRampDown: '10s'` deixa as iterações em andamento terminarem durante a descida.
- **Modelo aberto** (`ramping-arrival-rate`): a vazão sobe de 1 a `RATE` iterações/s em **30 s**, fica constante por **1 min** e desce a 0 em **20 s**.

```js
stages: [
  { duration: '30s', target: env.vus },   // ramp-up
  { duration: '1m30s', target: env.vus }, // platô
  { duration: '30s', target: 0 },         // ramp-down
],
```

### 2. Think time (sleep)
**Arquivos:** função `pensar()` em [`test/k6/utils.js`](test/k6/utils.js), chamada na função `jornadaCompra()` de [`test/k6/ecommerce.test.js`](test/k6/ecommerce.test.js).

A função `pensar(min, max)` chama `sleep()` com um valor **aleatório** entre `min` e `max` segundos, simulando o tempo que o usuário leva lendo e decidindo. Como o valor varia, os VUs não ficam sincronizados. O think time aparece entre todas as etapas da jornada de compra (cadastro → login → catálogo → produto → carrinho → pedido).
Ele **não** é usado na jornada do modelo aberto, porque ali o ritmo é dado pela taxa de chegada (conceito visto em aula).

### 3. Checks
**Arquivos:** todas as funções de [`test/k6/requests.js`](test/k6/requests.js) e o `setup()` em [`test/k6/ecommerce.test.js`](test/k6/ecommerce.test.js).

Cada função de request valida a resposta com `check()`, sempre de forma **mínima**, como recomendado para teste de carga: status HTTP e um campo essencial. Exemplos:
- `register: status 201` e `register: retorna id do usuário`;
- `login: status 200` e `login: retorna token`;
- `orders create: status 201` e `orders create: status PENDING`;
- `setup: API disponível`.

O resultado de `check()` também decide o fluxo: se o login não devolve token, a jornada é interrompida (equivalente ao *If Controller* do JMeter).

### 4. Thresholds
**Arquivo:** [`test/k6/config.js`](test/k6/config.js), objeto `thresholds`.

- **SLO da API aplicado a cada endpoint:** um laço sobre a lista `ENDPOINTS` cria, para cada um,
  `http_req_duration{endpoint:<nome>}: ['avg<400']` (duração média de até 400 ms) e
  `erros_aplicacao{endpoint:<nome>}: ['rate<0.01']` (no máximo 1% de erros da aplicação).
  Assim o resumo final aponta **exatamente quais endpoints violaram o SLO**.
- **Thresholds globais:** `checks` (>90% de sucesso), `http_req_duration` (média <400 ms e p95 <1,5 s), `erros_aplicacao` (<1%).
- **Thresholds em métricas customizadas:** `duracao_jornada_compra: p(95)<20000` e `pedidos_criados: count>0`.

### 5. Geração dinâmica de dados únicos para cadastro
**Arquivo:** [`test/k6/utils.js`](test/k6/utils.js), função `gerarUsuarioUnico()`. É usada em `jornadaCompra()`, no grupo `01. Cadastro e login`.

O `POST /auth/register` recusa e-mails repetidos (HTTP 409). Para que nenhum cadastro se repita, nem dentro de uma execução nem entre execuções diferentes, o e-mail combina quatro fatores:

```js
const sufixo = [exec.vu.idInTest, exec.scenario.iterationInTest, Date.now(), Math.floor(Math.random() * 1e6)].join('-');
// ex.: k6.7-42-1797098937123-583920@perf.test
```

O ID do VU e o número da iteração garantem unicidade dentro do teste; o timestamp e o número aleatório garantem unicidade entre execuções e contra dois VUs no mesmo milissegundo. A senha também é gerada aleatoriamente. A métrica `usuarios_cadastrados` conta os cadastros feitos.

### 6. Reaproveitamento de dados de outra request
Aplicado em três pontos:
1. **Token do login → requests autenticadas** ([`requests.js`](test/k6/requests.js) e `jornadaCompra()` em [`ecommerce.test.js`](test/k6/ecommerce.test.js)): `login()` extrai `token` da resposta (`res.json('token')`). O token é enviado no header `Authorization: Bearer <token>` de `POST /cart/items`, `POST /orders` e `GET /orders`. O próprio login usa o e-mail e a senha **recém-cadastrados** na request anterior.
2. **ID do produto vindo da listagem** (`jornadaCompra()`): o `productId` adicionado ao carrinho é sorteado dos `items` retornados por `GET /products`.
3. **Token do `setup()` → todos os VUs** (`navegacaoCatalogo()`): o token do administrador, obtido uma única vez no `setup()`, chega em `dadosSetup.adminToken` e autentica o `GET /orders` do cenário aberto.

### 7. Variáveis de ambiente
**Arquivo:** [`test/k6/config.js`](test/k6/config.js), objeto `env`.

Todas as configurações variáveis são lidas de `__ENV` (informadas com `-e NOME=valor`), com valor padrão: `BASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `TEST_TYPE`, `VUS` e `RATE` (tabela em [Como executar](#variáveis-de-ambiente-aceitas)). `TEST_TYPE` escolhe entre os cenários de smoke e de carga; `VUS` e `RATE` definem o pico de cada modelo.

### 8. Massa de dados de arquivo externo com SharedArray (Data Driven Test)
**Arquivos:** [`test/k6/data/massa-catalogo.json`](test/k6/data/massa-catalogo.json), lido no início de [`test/k6/ecommerce.test.js`](test/k6/ecommerce.test.js).

O JSON tem 20 combinações de **termo de busca, categoria e faixa de preço**. O `SharedArray` lê e interpreta o arquivo **uma única vez** e compartilha a mesma cópia, somente leitura, entre todos os VUs, economizando memória:

```js
const massaCatalogo = new SharedArray('massa-catalogo', function () {
  return JSON.parse(open('./data/massa-catalogo.json'));
});
```

Cada iteração sorteia uma linha da massa:
- no **modelo aberto**, ela preenche os parâmetros `q`, `category`, `minPrice` e `maxPrice` de `GET /search/products`;
- no **modelo fechado**, ela define a faixa de preço de `GET /products`.

Para mudar os cenários de busca, basta editar o JSON, sem mexer no script.

### 9. Uso da função `setup`
**Arquivo:** [`test/k6/ecommerce.test.js`](test/k6/ecommerce.test.js), função `setup()`.

Roda **uma vez**, antes de qualquer VU, e prepara o teste:
1. confere `GET /status` e **aborta o teste** com `fail()` se a API estiver fora do ar, para não gerar carga à toa;
2. faz login com o usuário administrador (credenciais vindas das variáveis de ambiente) e guarda o token;
3. busca as categorias reais em `GET /categories`.

O objeto retornado (`{ adminToken, categorias }`) chega como parâmetro `dadosSetup` às funções dos dois cenários. Ele cumpre o papel do *setUp Thread Group* combinado com propriedades no JMeter.

### 10. Métricas customizadas
**Arquivo:** [`test/k6/metrics.js`](test/k6/metrics.js).

| Métrica | Tipo | Onde é registrada | O que mede |
|---|---|---|---|
| `duracao_jornada_compra` | `Trend` (tempo) | `jornadaCompra()` | Duração total da jornada de compra, do cadastro ao pedido |
| `usuarios_cadastrados` | `Counter` | `jornadaCompra()` | Usuários criados com sucesso |
| `pedidos_criados` | `Counter` | `criarPedido()` em `requests.js` | Pedidos criados com sucesso |
| `erros_aplicacao` | `Rate` (com a tag `endpoint`) | `registrarErroAplicacao()` em `utils.js`, chamado por toda request | Proporção de respostas **5xx** por endpoint |

A `erros_aplicacao` foi criada porque o SLO conta **apenas erros da aplicação**, e não erros causados por requisições inválidas do teste (4xx). A métrica nativa `http_req_failed` conta os dois tipos juntos.

### 11. Carga com modelo fechado (quantidade de VUs)
**Arquivos:** [`test/k6/config.js`](test/k6/config.js) (cenário `compradores_modelo_fechado`) e função `jornadaCompra()` em [`test/k6/ecommerce.test.js`](test/k6/ecommerce.test.js).

O executor `ramping-vus` define a carga pela **quantidade de usuários virtuais** (até `VUS`). Cada VU só começa uma nova iteração depois de terminar a anterior. Por isso, se a API ficar lenta, a vazão cai junto, exatamente o comportamento do modelo fechado. A jornada inclui think time, como um usuário humano.

### 12. Carga com modelo aberto (throughput)
**Arquivos:** [`test/k6/config.js`](test/k6/config.js) (cenário `catalogo_modelo_aberto`) e função `navegacaoCatalogo()` em [`test/k6/ecommerce.test.js`](test/k6/ecommerce.test.js).

O executor `ramping-arrival-rate` define a carga pela **taxa de chegada**, em iterações por segundo (`timeUnit: '1s'`, até `RATE`), independentemente do tempo de resposta. Quando a API fica lenta, o k6 aloca mais VUs para manter a taxa (`preAllocatedVUs: 30`, `maxVUs: 300`). É o equivalente, no k6, ao *Throughput Shaping Timer* / *Open Model Thread Group* do JMeter. A jornada não tem think time. O cenário começa aos 30 s (`startTime`), quando os compradores já estão no platô, para que as duas cargas se somem.

### 13. Modularização dos testes
**Pasta:** [`test/k6/`](test/k6/).

O código é dividido em módulos com responsabilidade única, todos usando ES Modules (`import`/`export`):

| Módulo | Conteúdo |
|---|---|
| `config.js` | Configuração do teste: variáveis de ambiente, cenários e thresholds |
| `requests.js` | Uma função por endpoint, com URL, headers, tags e checks, organizadas por domínio (autenticação, produtos, carrinho e pedidos) |
| `utils.js` | Utilitários reutilizáveis: geração de dados, think time, headers/tags e registro de erros 5xx |
| `metrics.js` | Métricas customizadas |
| `data/massa-catalogo.json` | Massa de dados |
| `ecommerce.test.js` | Junta as peças: carrega a massa, define `setup()` e as duas jornadas, que só **compõem** as funções de `requests.js` |

Os mesmos módulos são reaproveitados pelos testes focados do bônus em `test/k6/evidencias/`. Para incluir um endpoint novo, basta criar a função em `requests.js` e chamá-la numa jornada.

---

## Resultados e bônus

Execução de carga em 12/12/2026, das 15:09:43 às 15:12:22 (`VUS=10`, `RATE=30`, 10.485 requisições). Arquivos:
- web dashboard: [`reports/dashboard.html`](reports/dashboard.html)
- resumo do console: [`reports/resumo-execucao.txt`](reports/resumo-execucao.txt)

Endpoints fora do SLO (duração média ≤ 400 ms e erros da aplicação ≤ 1%):

| Endpoint | Duração média | Erros da aplicação (5xx) | Problema |
|---|---|---|---|
| `GET /search/products` | **1,77 s** | 0% | ❌ latência (4,4× o SLO) |
| `POST /orders` | 57 ms | **72,34%** | ❌ erros (HTTP 503) |

Cada um foi confirmado em um teste focado só nele, que roda uma fase de carga baixa e depois uma de carga alta:
- `GET /search/products`: média de **1,57 s**. A busca responde em ~50 ms a 20 req/s e passa a ~2 s a 90 req/s ([dashboard](reports/evidencias/busca-latencia.html)).
- `POST /orders`: **85,46%** de HTTP 503. Com 1 VU os pedidos são criados; com 20 VUs passam a falhar ([dashboard](reports/evidencias/pedidos-erros.html)).

A análise completa, com a request realizada, as métricas e as evidências, está em [`docs/relatorio-bonus.md`](docs/relatorio-bonus.md).

> Observação: o resumo registra `dropped_iterations` (108 iterações do cenário aberto
> não iniciadas, contra 2.550 executadas no teste todo). No modelo aberto, isso acontece quando a lentidão da API exige mais
> VUs do que os já alocados no momento de iniciar uma iteração; é mais um sinal da
> degradação da API.

---

## Sobre a API

> Documentação original da [E-commerce Performance Lab API](https://github.com/tiagotaq/ecommerce_performance_lab_api).


API REST local para aulas de testes de performance com k6 e JMeter. A aplicação usa Node.js, Express e armazenamento exclusivamente em memória; não depende de banco de dados nem de serviços externos. Os dados iniciais são criados novamente a cada inicialização.

### Requisitos e instalação

- Node.js 18 ou superior e npm.

Na pasta do projeto:

```bash
npm install
npm start
```

O serviço inicia em `http://localhost:3000`. Para desenvolvimento com reinício automático: `npm run dev`.

### Usuário de demonstração e autenticação

Credenciais: `admin@ecommerce.local` / `123456`.

```bash
curl -X POST http://localhost:3000/auth/login -H "Content-Type: application/json" -d '{"email":"admin@ecommerce.local","password":"123456"}'
```

A resposta inclui `token` e `user`. Envie o token nas rotas protegidas usando `Authorization: Bearer <token>`. Também é possível criar uma conta com `POST /auth/register`.

### Endpoints

| Método | Rota | Acesso |
|---|---|---|
| GET | `/status` | Público |
| POST | `/auth/register` | Público |
| POST | `/auth/login` | Público |
| GET | `/auth/me` | JWT |
| GET, POST | `/categories` | POST exige JWT |
| GET | `/categories/:id` | Público |
| GET, POST | `/products` | POST exige JWT |
| GET, PATCH, DELETE | `/products/:id` | PATCH/DELETE exigem JWT |
| GET | `/products/:id/stock` | Público |
| GET | `/search/products` | Público |
| GET, DELETE | `/cart` | JWT |
| POST | `/cart/items` | JWT |
| PATCH, DELETE | `/cart/items/:productId` | JWT |
| GET, POST | `/orders` | JWT |
| GET | `/orders/:id` | JWT |
| PATCH | `/orders/:id/status` | JWT |
| GET, PATCH | `/users/me` | JWT |

As listas de produtos aceitam `category`, `minPrice`, `maxPrice`, `search`, `page` e `limit`. A busca aceita `q`, `category`, `minPrice`, `maxPrice`, `page` e `limit`. `GET /orders` aceita filtro `status`.

### Exemplos

```bash
curl 'http://localhost:3000/products?category=Computers&minPrice=500&maxPrice=5000&page=1&limit=10'
curl 'http://localhost:3000/search/products?q=notebook&category=Computers&minPrice=1000&maxPrice=5000'
curl http://localhost:3000/status
curl http://localhost:3000/cart -H 'Authorization: Bearer SEU_TOKEN'
curl -X POST http://localhost:3000/cart/items -H 'Authorization: Bearer SEU_TOKEN' -H 'Content-Type: application/json' -d '{"productId":10,"quantity":2}'
curl -X POST http://localhost:3000/orders -H 'Authorization: Bearer SEU_TOKEN'
```

Exemplo de resposta paginada: `{"items":[{"id":1,"name":"Notebook Pro 15 1","categoryId":1,"price":49.9,"stock":20,"createdAt":"..."}],"page":1,"limit":10,"total":100,"totalPages":10}`. Um pedido contém `id`, `userId`, `items`, `total`, `status` e `createdAt`.

### Swagger / OpenAPI

Abra [http://localhost:3000/api-docs](http://localhost:3000/api-docs). A especificação JSON fica em `/api-docs/openapi.json`. No Swagger UI, use **Authorize** e informe o JWT para explorar rotas protegidas.

### Testes automatizados

```bash
npm test
```

Os testes usam Jest e Supertest e executam localmente sem serviços externos.

> **Observações sobre esta cópia:**
> - O único ajuste em relação ao original é a chave `jest.testPathIgnorePatterns` no `package.json`. Ela impede que o Jest tente executar os scripts k6 da pasta `test/k6/`, que têm o mesmo sufixo `.test.js`.
> - O teste *"adiciona item ao carrinho, cria pedido e atualiza estoque"* pode falhar com HTTP 503, e isso é esperado. Esse comportamento vem da API original, não do ajuste acima: `POST /orders` usa o perfil `abrupt-errors`, que passa a devolver 503 em 90% das chamadas quando a API recebe mais de 10 requisições/s. A suíte Jest dispara as chamadas em sequência rápida e ultrapassa esse limite. É a mesma degradação analisada no [relatório do bônus](docs/relatorio-bonus.md).
