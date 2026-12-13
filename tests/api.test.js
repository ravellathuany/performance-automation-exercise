const request=require('supertest');
const {app,seed,db}=require('../src/app');
let token;
beforeAll(async()=>{await seed();const r=await request(app).post('/auth/login').send({email:'admin@ecommerce.local',password:'123456'});token=r.body.token;});
describe('fluxos principais',()=>{
 test('registra e autentica usuário; protege /auth/me por JWT',async()=>{const created=await request(app).post('/auth/register').send({name:'Teste',email:'teste@example.local',password:'123456'});expect(created.status).toBe(201);const login=await request(app).post('/auth/login').send({email:'teste@example.local',password:'123456'});expect(login.status).toBe(200);expect(login.body.token).toBeTruthy();expect((await request(app).get('/auth/me').set('Authorization',`Bearer ${login.body.token}`)).body.user.email).toBe('teste@example.local');expect((await request(app).get('/auth/me')).status).toBe(401);});
 test('cria produto protegido e consulta produto',async()=>{const r=await request(app).post('/products').set('Authorization',`Bearer ${token}`).send({name:'Produto de teste',categoryId:1,price:15,stock:8});expect(r.status).toBe(201);expect((await request(app).get(`/products/${r.body.id}`)).body.name).toBe('Produto de teste');});
 test('busca produtos por texto e filtro',async()=>{const r=await request(app).get('/search/products?q=Notebook&category=Electronics&limit=2');expect(r.status).toBe(200);expect(r.body.items.length).toBeGreaterThan(0);expect(r.body.items.length).toBeLessThanOrEqual(2);});
 test('adiciona item ao carrinho, cria pedido e atualiza estoque',async()=>{const user=await request(app).post('/auth/register').send({name:'Comprador',email:'comprador@example.local',password:'123456'});const login=await request(app).post('/auth/login').send({email:'comprador@example.local',password:'123456'});const t=login.body.token;const product=db.products[0],starting=product.stock;expect((await request(app).post('/cart/items').set('Authorization',`Bearer ${t}`).send({productId:product.id,quantity:2})).status).toBe(201);const order=await request(app).post('/orders').set('Authorization',`Bearer ${t}`);expect(order.status).toBe(201);expect(order.body.total).toBe(Number((product.price*2).toFixed(2)));expect(product.stock).toBe(starting-2);const lookup=await request(app).get(`/orders/${order.body.id}`).set('Authorization',`Bearer ${t}`);expect(lookup.body.id).toBe(order.body.id);});
});

describe('autenticação obrigatória',()=>{
 const rotasProtegidas=[
  ['GET','/auth/me'],
  ['POST','/categories'],
  ['POST','/products'],
  ['PATCH','/products/1'],
  ['DELETE','/products/1'],
  ['GET','/cart'],
  ['POST','/cart/items'],
  ['PATCH','/cart/items/1'],
  ['DELETE','/cart/items/1'],
  ['DELETE','/cart'],
  ['POST','/orders'],
  ['GET','/orders'],
  ['GET','/orders/1'],
  ['PATCH','/orders/1/status'],
  ['GET','/users/me'],
  ['PATCH','/users/me'],
 ];

 test.each(rotasProtegidas)('%s %s rejeita requisição sem token',async(method,path)=>{
  const response=await request(app)[method.toLowerCase()](path);
  expect(response.status).toBe(401);
 });

 test('rejeita token inválido em uma rota protegida',async()=>{
  const response=await request(app).get('/users/me').set('Authorization','Bearer token-invalido');
  expect(response.status).toBe(401);
 });
});
