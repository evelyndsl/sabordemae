# API — Sabor de Mãe (delivery de mini salgados)

API REST do app de pedidos. O front fica em [`../web`](../web/README.md); a visão geral do projeto está no [README da raiz](../README.md).

- **Stack:** Node.js 24, Fastify 5, TypeScript, Prisma 7 (PostgreSQL / Neon), Zod, JWT, Vitest.
- **Regras de negócio** (preços, quantidades, entrega, Pix, status): [`APP.md`](APP.md).
- Bebidas: com a venda ligada e ao menos uma bebida ativa, o `POST /pedido` exige o campo `bebidas` (lista de `{ bebidaId, quantidade }`; `[]` = "não quero bebida"). O valor entra no total, calculado no servidor.
- O preço é sempre calculado no servidor; nada que o cliente envia sobre valores é usado.

## Requisitos

- Node.js 24 e npm.
- Um banco PostgreSQL. Usamos o [Neon](https://neon.tech) (plano gratuito basta).
- Para rodar os testes: um **segundo banco, separado** (por exemplo uma branch do Neon).

## Rodar localmente

```bash
git clone <url-do-repositorio>
cd deliveryapp/api

npm install                 # também gera o cliente do Prisma (postinstall)
cp .env.example .env        # no Windows (PowerShell): Copy-Item .env.example .env
# edite o .env (veja "Variáveis de ambiente" abaixo)

npm run db:deploy           # cria as tabelas (aplica as migrations existentes)
npm run db:seed             # sabores, tabela de preços, configuração e o usuário admin
npm run dev                 # http://localhost:3333
```

Confira em `GET http://localhost:3333/health` → `{ "status": "ok" }`.

O front espera a API em `http://localhost:3333` e o CORS só aceita a origem `WEB_URL` (padrão `http://localhost:5173`).

## Variáveis de ambiente

Copie `.env.example` para `.env` (o `.env` nunca vai para o git).

| Variável | Obrigatória | Descrição |
|---|---|---|
| `DATABASE_URL` | sim | Connection string do PostgreSQL. |
| `JWT_SECRET` | sim | Segredo do token do admin, mínimo de 32 caracteres. Gere com `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. |
| `CRON_SECRET` | em produção | Segredo (mínimo de 16 caracteres) de `GET /cron/finalizar-pedidos`. Sem ele a rota responde 401 e os pedidos não são finalizados automaticamente. |
| `WEB_URL` | não | Origem do front liberada no CORS (uma só, sem barra no final). Padrão `http://localhost:5173`. **Em produção, use a URL do front.** |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | não | Chaves do aviso de novo pedido no app do painel (Web Push). Gere uma vez com `npx web-push generate-vapid-keys` e não troque depois (os aparelhos inscritos precisariam ativar de novo). Sem elas o push fica desligado. |
| `VAPID_SUBJECT` | não | Contato exigido pelos serviços de push: `mailto:seu@email` ou a URL do site. Padrão: `WEB_URL`. |
| `PORT` | não | Porta local (padrão `3333`). |
| `NODE_ENV` | não | `development`, `production` ou `test`. |
| `ADMIN_USER`, `ADMIN_PASSWORD` | só no seed | Login do admin criado/atualizado por `npm run db:seed`. |
| `DATABASE_TESTS_URL` | só nos testes | Banco **separado** usado por `npm test`. |

> Neon: para migrations use a string **direta** (sem `-pooler`). Para a API rodando na Vercel (serverless) a string **com** `-pooler` é a mais indicada.

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | Sobe a API com recarga automática. |
| `npm run build` / `npm start` | Gera o cliente do Prisma, compila para `dist/` e roda o build. |
| `npm run typecheck` | Confere os tipos (sem gerar arquivos). |
| `npm test` / `npm run test:watch` | Testes automatizados (Vitest). |
| `npm run db:deploy` | Aplica as migrations que ainda não rodaram no banco. **É o comando para clonar o projeto e para produção.** |
| `npm run db:migrate` | `prisma migrate dev`: cria uma **nova** migration a partir de mudanças no `schema.prisma` (só em desenvolvimento). |
| `npm run db:generate` | Regenera o cliente do Prisma (`src/generated`, fora do git). |
| `npm run db:seed` | Cria/atualiza sabores, preços, configuração e o admin. Preserva o que o admin já editou; a senha do admin é sempre atualizada com o `.env`. |

## Estrutura

```
api/
├── prisma/            schema.prisma, migrations/ e seed.ts
├── src/
│   ├── index.ts       entrada da Vercel: exporta o handler serverless (default)
│   ├── server.ts      entrada local (npm run dev / npm start): faz o listen
│   ├── buildApp.ts    monta o Fastify (CORS, rate limit, JWT, rotas)
│   ├── routes/        rotas públicas, auth e admin/
│   ├── schemas/       validação de entrada/saída (Zod)
│   ├── services/      regras de negócio (preço, pedidos, prazo do Pix, catálogo)
│   ├── plugins/       autenticação e tratamento de erros
│   └── lib/           env, prisma, códigos de pedido, validação de chave Pix
└── tests/             testes (Vitest)
```

## Testes automatizados

```bash
npm test
```

- Usam o banco de `DATABASE_TESTS_URL` e **se recusam a rodar** se ele for igual ao `DATABASE_URL`.
- A cada execução o banco de testes recebe as migrations e volta aos dados base, com um admin próprio (`admin_teste`).
- Regras puras (preço, prazo do Pix, validações) não usam o banco; as rotas são chamadas em memória com `app.inject`.
- No GitHub, o workflow `.github/workflows/api-tests.yml` roda typecheck + testes a cada push/PR que mexa em `api/` (precisa do secret `DATABASE_TESTS_URL`, criado em *Settings → Secrets and variables → Actions* do repositório, com a string de um banco de testes separado).

## Deploy (Vercel)

A API roda na Vercel como função serverless (a entrada é `src/index.ts`, que exporta o handler; o `vercel.json` só desliga o deploy automático da `main` e agenda o cron). Resumo:

1. Crie um projeto na Vercel apontando para este repositório com **Root Directory = `api`**.
2. Configure `DATABASE_URL`, `JWT_SECRET`, `CRON_SECRET` e `WEB_URL` (URL do front em produção). Para o aviso de novo pedido no painel, também `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT`.
3. Aplique as migrations e o seed no banco de produção (a Vercel não faz isso):
   ```bash
   # bash
   DATABASE_URL="<string direta do Neon>" npm run db:deploy
   DATABASE_URL="<string direta do Neon>" ADMIN_USER="<usuario>" ADMIN_PASSWORD="<senha forte>" npm run db:seed
   ```
   ```powershell
   # PowerShell
   $env:DATABASE_URL="<string direta do Neon>"; npm run db:deploy
   $env:ADMIN_USER="<usuario>"; $env:ADMIN_PASSWORD="<senha forte>"; npm run db:seed
   ```
4. Teste `GET <url-da-api>/health`.

Observações de produção:
- O rate limit (`/pedido`: 10/min, `/auth/login`: 5/min) fica na memória de cada instância; em serverless ele é aproximado.
- O CORS aceita **uma** origem (`WEB_URL`). URLs de preview da Vercel (outro domínio) não funcionam com a API de produção.
- Sempre aplique a migration **antes** de publicar um código que dependa dela.

## Finalização automática dos pedidos

Todo dia às 22h (Brasília), os pedidos em `EM_ROTA_ENTREGA` ou `PRONTO_RETIRADA` passam para `FINALIZADO`. Quem dispara é o cron da Vercel (`vercel.json`, `0 1 * * *`, em UTC), que chama `GET /cron/finalizar-pedidos` com `Authorization: Bearer <CRON_SECRET>`. O cron só roda no deploy de produção; no plano Hobby a execução pode acontecer em qualquer momento dentro da hora (entre 22h00 e 22h59). Rodando localmente, chame a rota manualmente.

## Status automáticos

Todo pedido (agendado ou "assim que ficar pronto") começa em `PEDIDO_RECEBIDO`. Depois disso há duas mudanças sem clique:

- `PEDIDO_RECEBIDO` → `AGUARDANDO` (dinheiro ou cartão) ou `AGUARDANDO_PAGAMENTO` (Pix), 1 minuto depois de feito o pedido;
- `PAGAMENTO_APROVADO` → `AGUARDANDO`, 1 minuto depois de entrar nessa etapa (inclusive se o admin voltar para ela). Pedidos aprovados antes dessa regra, sem a data gravada, mudam na primeira consulta.

Não há cron nem processo em segundo plano: a mudança é gravada na primeira consulta depois do prazo (`GET /pedidos`, `GET /pedido/:codigo` ou `PUT /pedido/:codigo/status`).

## Cupons de desconto

O desconto vale sobre salgados + bebidas; a taxa de entrega não tem desconto. `POST /cupom/validar` `{ codigo, telefone? }` (público, 20/min) confere o cupom sem consumir o uso, e `POST /pedido` aceita o campo opcional `cupom`. A resposta do pedido traz `cupom` e `desconto`.

- `UNICO`: um único uso no total.
- `EXCLUSIVO` (uso exclusivo, para presentear um cliente): um único uso no total; o cupom é desativado junto com a criação do pedido e não pode ser reativado. Se o pedido for excluído, ele continua desativado, mas pode ser reativado no painel.
- `PERIODO`: vale de `inicio` a `fim` (`AAAA-MM-DD`, Brasília, inclusive, contados no dia em que o pedido é feito), com um uso por cliente (telefone).
- `tipoDesconto`: `PERCENTUAL` (`valor` 10 = 10%) ou `VALOR` (reais).
- `descontoMaximo` (reais): teto do desconto percentual. Obrigatório em `UNICO` e `PERIODO`, opcional em `EXCLUSIVO`, ignorado em `VALOR`. Cupons criados antes dessa regra seguem sem teto.

Excluir o pedido libera o uso do cupom.

**Limpeza automática:** o cron diário das 22h também apaga os cupons que não valem mais há 30 dias: desativados (contados da desativação; os que já estavam desativados contam da migration), `UNICO` e `EXCLUSIVO` já usados (contados do pedido) e `PERIODO` expirados (contados de `fim`). Os pedidos mantêm o código e o desconto. Reativar um cupom zera o prazo.

Cadastro pelo painel (**Cupons**), com as rotas do admin `GET /admin/cupons`, `POST /cupons` `{ codigo, tipo, tipoDesconto, valor, descontoMaximo?, inicio?, fim? }`, `PATCH /cupons/{id}` `{ ativo?, inicio?, fim? }` e `DELETE /cupons/{id}` (só cupom nunca usado; senão 409). Código e desconto não são editáveis depois de criado. Nos cupons por período, `fim` pode mudar sempre (sem ficar no passado) e `inicio` só enquanto o cupom nunca foi usado.

## Aviso de novo pedido (ntfy e Web Push)

Cada pedido novo dispara dois avisos em paralelo, ambos opcionais, com o mesmo texto (código, quantidade, entrega ou retirada e total, sem dados do cliente). Nenhum deles atrapalha o pedido se falhar (tempo limite de 3 s cada).

- **ntfy** (`NTFY_TOPIC`): publica no tópico; quem assina recebe no app do ntfy.
- **Web Push** (`VAPID_*`): vai para os aparelhos onde o lojista ativou os avisos em **Configurações** no painel (Android, computador e iPhone/iPad com iOS 16.4+ e o painel instalado na tela de início). Ao tocar, abre o pedido no painel. Aparelho que não existe mais (app desinstalado, permissão retirada) é removido no envio seguinte. Sair do painel desativa os avisos naquele aparelho.

## Avisos para o cliente (Web Push)

Usam as mesmas chaves `VAPID_*`. O cliente que ativou os avisos no app instalado é avisado quando o admin muda o pedido para **pagamento aprovado**, **em produção**, **em rota de entrega** ou **pronto para retirada**, e quando informa o tempo de preparo. As passagens automáticas de status não avisam. A mensagem leva só o código e o andamento. As inscrições ficam em `InscricaoPushCliente`, uma por pedido e aparelho (máximo de 5 aparelhos por pedido), e são apagadas quando o pedido é finalizado ou excluído. Como a rota é pública, só são aceitos endereços dos serviços de push do Google, Apple, Mozilla e Microsoft.

## Rotas

| Método | Rota | Acesso |
|---|---|---|
| GET | `/health` | público |
| GET | `/sabores`, `/bebidas`, `/valores`, `/tempo-preparo`, `/taxa-entrega`, `/pix`, `/funcionamento`, `/marca` | público |
| GET | `/marca/logo` (imagem PNG/SVG da logo; `?modo=escuro` para a do modo escuro; 404 se não houver) | público |
| GET | `/bebidas/:id/foto` (foto da bebida; `?v=` é a versão, 404 se não houver) | público |
| POST | `/pedido` (limite: 10/min) | público |
| GET | `/pedido/:codigo` | público |
| GET | `/push/chave` (chave pública VAPID; `null` se o push não estiver configurado) | público |
| POST | `/pedido/:codigo/push` (liga o aparelho aos avisos do pedido), `/push/cancelar` `{ endpoint }` (limite: 30/min) | público |
| POST | `/auth/login` (limite: 5/min) | público |
| GET | `/cron/finalizar-pedidos` (devolve `{ finalizados, cuponsApagados }`) | `CRON_SECRET` |
| GET | `/pedidos`, `/admin/sabores`, `/admin/bebidas` (todas, com `vendaAtiva`) | admin |
| PUT | `/pedido/:codigo/status`, `/pedido/:codigo/tempo-preparo` | admin |
| PUT | `/tempo-preparo`, `/taxa-entrega`, `/pix`, `/valores`, `/funcionamento`, `/ferias` | admin |
| GET | `/admin/push/chave` (chave pública VAPID; `null` se o push não estiver configurado) | admin |
| POST | `/admin/push/inscricao` (ativa os avisos no aparelho: `PushSubscription.toJSON()`), `/admin/push/cancelar` `{ endpoint }` | admin |
| PUT | `/marca` (nome e cores), `/marca/logo` (logo em base64; `modo`: `claro` ou `escuro`) | admin |
| DELETE | `/pedido/:codigo` (exclusão definitiva), `/marca/logo` (`?modo=escuro` remove só a logo do modo escuro) | admin |
| POST | `/sabores`, `/bebidas` | admin |
| PATCH | `/sabores/:id`, `/bebidas/:id` | admin |
| PUT | `/bebidas/venda` (liga/desliga a venda de bebidas), `/bebidas/:id/foto` (foto em base64, até 1 MB) | admin |
| DELETE | `/bebidas/:id`, `/bebidas/:id/foto` | admin |

Rotas de admin exigem `Authorization: Bearer <token>` (token do `POST /auth/login`, válido por 12 h). Erros de validação voltam como `400` com `{ "mensagem": "Dados inválidos.", "erros": [{ "campo", "mensagem" }] }`.

---

## Guia de testes manuais (Postman)

Roteiro para testar a API à mão no Postman. As regras de negócio completas estão em `APP.md`.

### Configurar o Postman

Crie um **Environment** "delivery-local" com:

| Variável | Valor inicial |
|---|---|
| `baseUrl` | `http://localhost:3333` |
| `token` | *(vazio, preenchido pelo login)* |
| `codigo` | *(vazio, preenchido ao criar pedido)* |

Nas requisições use `{{baseUrl}}/...`. Nas rotas do admin, aba **Authorization → Bearer Token → `{{token}}`**.

**Scripts úteis (aba Scripts/Tests):**

No `POST /auth/login`:
```js
pm.environment.set("token", pm.response.json().token);
```

No `POST /pedido`:
```js
pm.environment.set("codigo", pm.response.json().codigo);
```


### Testes manuais sugeridos

#### 4.1 Catálogo (público, sem token)

| # | Requisição | Esperado |
|---|---|---|
| 1 | `GET /health` | 200 `{ "status": "ok" }` |
| 2 | `GET /sabores` | 200, 8 sabores ativos (`id`, `nome`) |
| 3 | `GET /valores` | 200, faixas de 10 a 100 (R$ 13,00 … R$ 64,00), `acimaDe` com `0.64`, mínimo 10, máximo 1000, passo 10 |
| 4 | `GET /tempo-preparo` | 200 `{ minimoMin: 30, maximoMin: 60 }` (valores iniciais) |
| 5 | `GET /taxa-entrega` | 200 `taxaAte49: "7.00"`, `taxaDe50a199: "5.00"`, `entregaGratisAPartirDe: 200` |
| 6 | `GET /pix` | 200 com `configurada: false` enquanto a chave for o marcador `00000000000` |
| 6a | `GET /funcionamento` | 200 `aberto: true`, `estabelecimentoFechado: false`, `entregaHoje: true`, horários `null` (sem restrição) |

#### 4.2 Criar pedido — caminhos felizes

Body base:
```json
{
  "nomeCliente": "Maria Silva",
  "telefone": "(11) 91234-5678",
  "quantidade": 50,
  "tipoEntrega": "ENTREGA",
  "endereco": "Rua das Flores",
  "numero": "123",
  "bairro": "Centro",
  "formaPagamento": "PIX"
}
```

| # | Cenário | Ajuste no body | Esperado |
|---|---|---|---|
| 7 | Pedido misto, entrega | body base | 201, `status: PEDIDO_RECEBIDO`, `subtotal 39.00`, `taxaEntrega 5.00`, `total 44.00`, `itens: [{ sabor: "Misto", quantidade: 50 }]`, `codigo` com 8 caracteres |
| 8 | Com sabores | `"sabores": [{"saborId":1,"quantidade":20},{"saborId":4,"quantidade":30}]` | 201, dois itens com o nome do sabor |
| 9 | Retirada | `"tipoEntrega":"RETIRADA"`, remover `endereco`, `numero` e `bairro`, `"horarioAgendado":"<data futura ISO, ex.: 2026-12-01T15:00:00-03:00>"`, `quantidade: 10` | 201, `total 13.00`, `taxaEntrega 0.00` |
| 10 | Entrega até 49 un. | `quantidade: 10` | `subtotal 13.00` + `taxa 7.00` = `20.00` |
| 11 | Acima de 100 un. | retirada, `quantidade: 110` | `total 70.40` (110 × 0,64) |
| 12 | Faixa 50–199 | entrega, `quantidade: 190` | `total 126.60` (121,60 + 5,00) |
| 13 | Entrega grátis | entrega, `quantidade: 200` | `taxaEntrega 0.00`, `total 128.00` |
| 14 | Limite máximo | retirada, `quantidade: 1000` | 201 |
| 15 | Preço enviado pelo cliente é ignorado | adicionar `"total": 1` | 201 com total calculado pelo servidor |
| 16 | Formas de pagamento | trocar por `DINHEIRO` e `CARTAO` | 201 nos dois |
| 17 | Telefone sem máscara | `"telefone":"11912345678"` | 201 (só dígitos são guardados; celular com DDD e 9 na frente) |

#### 4.3 Criar pedido — validações (todas devem dar 400)

| # | Cenário | Ajuste |
|---|---|---|
| 18 | Quantidade não múltipla de 10 | `quantidade: 15` |
| 19 | Quantidade abaixo do mínimo | `quantidade: 0` |
| 20 | Quantidade acima do máximo | `quantidade: 1010` |
| 21 | Quantidade decimal | `quantidade: 10.5` |
| 22 | Entrega sem endereço | remover `endereco` (erro no campo `endereco`: "Informe o endereço de entrega.") |
| 23 | Endereço curto | `endereco: "Rua"` |
| 23a | Entrega sem número | remover `numero` ou `numero: "  "` (erro no campo `numero`: "Informe o número da residência.") |
| 23b | Entrega sem bairro | remover `bairro` ou `bairro: ""` (erro no campo `bairro`: "Informe o bairro.") |
| 23c | Entrega sem número e sem bairro | os dois em branco: 400 com os dois erros listados |
| 23d | Número ou bairro longos demais | `numero` com 21 caracteres ou `bairro` com 101 |
| 23e | Retirada com endereço, número e bairro | 201, mas os três voltam `null` (só valem na entrega) |
| 24 | Retirada ou entrega sem horário | omitir `horarioAgendado` | 201 (vale "para quando ficar pronto": `horarioAgendado: null`) |
| 25 | Retirada com horário no passado | `horarioAgendado: "2020-01-01T10:00:00-03:00"` |
| 26 | Horário sem fuso | `horarioAgendado: "2026-12-01T15:00:00"` |
| 27 | Soma dos sabores diferente da quantidade | `quantidade: 50` com sabores somando 40 |
| 28 | Sabor repetido | mesmo `saborId` duas vezes |
| 29 | Sabor inexistente | `saborId: 9999` (mensagem de sabor indisponível) |
| 30 | Sabor desativado | desative um sabor (teste 4.8) e use o id dele |
| 31 | Nome muito curto / ausente | `nomeCliente: "A"` ou remover |
| 32 | Telefone inválido | `"telefone":"123"`, fixo (`"(44) 3123-4567"`) ou sem o 9 (erro: "Informe um celular com DDD e o 9 na frente…") |
| 32a | Telefone com DDI | `"+55 44 99123-4567"` | 201, guardado como `44991234567` (o 55 é removido) |
| 33 | Forma de pagamento inválida | `"formaPagamento":"BOLETO"` |
| 34 | Tipo de entrega inválido | `"tipoEntrega":"DRONE"` |
| 35 | Body vazio / JSON malformado | `{}` e `{ quebrado` |

#### 4.4 Consultar pedido (público)

| # | Requisição | Esperado |
|---|---|---|
| 36 | `GET /pedido/{{codigo}}` | 200 com o pedido; **não** deve conter `telefone` |
| 37 | `GET /pedido/` + código em minúsculas | 200 (código é normalizado para maiúsculas) |
| 38 | `GET /pedido/ZZZZZZZZ` | 404 `Pedido não encontrado.` |
| 39 | `GET /pedido/ABC` | 400 (código precisa ter 8 caracteres) |

#### 4.5 Login do admin

| # | Requisição | Esperado |
|---|---|---|
| 40 | `POST /auth/login` com `ADMIN_USER`/`ADMIN_PASSWORD` do `.env` | 200 `{ token }` (válido por 12 h) |
| 41 | Senha errada | 401 `Usuário ou senha inválidos.` |
| 42 | Usuário inexistente | 401 com a mesma mensagem |
| 43 | Body sem `senha` | 400 |
| 44 | Enviar 6 logins errados em 1 minuto | do 6º em diante: **429** (rate limit). Aguarde 1 min para liberar |

#### 4.6 Proteção das rotas do admin

Repita sem token, com token inválido (`Bearer abc`) e com token adulterado (altere um caractere):

| # | Requisição | Esperado |
|---|---|---|
| 45 | `GET /pedidos`, `GET /admin/sabores` | 401 `Não autorizado.` |
| 46 | `PUT /tempo-preparo`, `/taxa-entrega`, `/pix`, `/valores`, `/funcionamento` | 401 |
| 47 | `POST /sabores`, `PATCH /sabores/1`, `PUT /pedido/{{codigo}}/status` | 401 |

#### 4.7 Pedidos no painel (admin, com token)

| # | Requisição | Esperado |
|---|---|---|
| 48 | `GET /pedidos` | 200, mais recentes primeiro, **com** `telefone` (máx. 200) |
| 49 | `GET /pedidos?status=AGUARDANDO` | só pedidos aguardando |
| 50 | `GET /pedidos?status=FOO` | 400 |
| 51 | `GET /pedidos?de=2026-10-31&ate=2026-10-31` | só pedidos do dia (horário de Brasília) |
| 52 | `GET /pedidos?de=31/10/2026` | 400 (use `AAAA-MM-DD`) |
| 53 | `GET /pedidos?de=2030-01-01` | 200 com lista vazia |

**Mudança de status** — `PUT /pedido/{{codigo}}/status` com `{ "status": "..." }`:

| # | Tipo do pedido | Status enviado | Esperado |
|---|---|---|---|
| 54 | Entrega | `EM_PRODUCAO` → `EM_ROTA_ENTREGA` → `FINALIZADO` | 200 em todos |
| 55 | Entrega | `PRONTO_RETIRADA` | 400 (etapa não existe para entrega) |
| 56 | Retirada | `EM_PRODUCAO` → `PRONTO_RETIRADA` → `FINALIZADO` | 200 em todos |
| 57 | Retirada | `EM_ROTA_ENTREGA` | 400 |
| 58 | Qualquer | voltar uma etapa (ex.: `FINALIZADO` → `EM_PRODUCAO`) | 200 (admin pode corrigir) |
| 59 | Qualquer | `"status": "CANCELADO"` | 400 |
| 60 | Código inexistente | `EM_PRODUCAO` | 404 |
| 61 | Conferir | `GET /pedido/{{codigo}}` | status atualizado, visível ao cliente |

#### 4.8 Sabores (admin)

| # | Requisição | Esperado |
|---|---|---|
| 62 | `GET /admin/sabores` | 200, todos com campo `ativo`, inclusive desativados |
| 63 | `POST /sabores` `{ "nome": "Empada de frango" }` | 201 `{ id, nome, ativo: true }` |
| 64 | Repetir o mesmo nome | erro de conflito (409) |
| 65 | `POST /sabores` `{ "nome": "A" }` | 400 (mín. 2 caracteres) |
| 66 | `PATCH /sabores/{id}` `{ "nome": "Empada de camarão" }` | 200, nome alterado |
| 67 | `PATCH /sabores/{id}` `{ "ativo": false }` | 200; some de `GET /sabores` e continua em `GET /admin/sabores` |
| 68 | `PATCH /sabores/{id}` `{ "ativo": true }` | volta a aparecer no público |
| 69 | `PATCH /sabores/{id}` `{}` | 400 (`Informe o nome e/ou o campo ativo.`) |
| 70 | `PATCH /sabores/9999` `{ "ativo": false }` | 404 |
| 71 | `PATCH /sabores/abc` | 400 |
| 72 | Pedido antigo com sabor desativado | `GET /pedido/{codigo}` continua mostrando o sabor |

#### 4.9 Configurações (admin)

**Tempo de preparo** — `PUT /tempo-preparo`

| # | Body | Esperado |
|---|---|---|
| 73 | `{ "minimoMin": 20, "maximoMin": 40 }` | 200; `GET /tempo-preparo` reflete |
| 74 | `{ "minimoMin": 60, "maximoMin": 30 }` | 400 (máximo menor que mínimo) |
| 75 | `{ "minimoMin": 0, "maximoMin": 10 }` e `{ "minimoMin": 10, "maximoMin": 2000 }` | 400 |
| 76 | `{ "minimoMin": 10.5, "maximoMin": 20 }` | 400 (inteiros) |

**Taxa de entrega** — `PUT /taxa-entrega`

| # | Body | Esperado |
|---|---|---|
| 77 | `{ "taxaAte49": 8, "taxaDe50a199": 6.5 }` | 200; criar pedido de entrega de 10 un. passa a cobrar 8,00 e de 50 un. 6,50 |
| 78 | `{ "taxaAte49": 7.123, "taxaDe50a199": 5 }` | 400 (máx. 2 casas decimais) |
| 79 | `{ "taxaAte49": -1, "taxaDe50a199": 5 }` | 400 |
| 80 | Restaurar `{ "taxaAte49": 7, "taxaDe50a199": 5 }` | 200 |

**Pix** — `PUT /pix`

| # | Body | Esperado |
|---|---|---|
| 81 | `{ "tipo": "CPF", "chave": "529.982.247-25" }` (CPF válido de teste) | 200, `configurada: true`, chave só com dígitos |
| 82 | `{ "tipo": "CPF", "chave": "111.111.111-11" }` | 400 (dígitos verificadores) |
| 83 | `{ "tipo": "CNPJ", "chave": "11.222.333/0001-81" }` | 200 (CNPJ válido) |
| 84 | `{ "tipo": "TELEFONE", "chave": "(11) 91234-5678" }` | 200; `chaveParaCopiar` começa com `+55` |
| 85 | `{ "tipo": "TELEFONE", "chave": "12345" }` | 400 |
| 86 | `{ "tipo": "ALEATORIA", "chave": "123e4567-e89b-12d3-a456-426614174000" }` | 200 |
| 87 | `{ "tipo": "ALEATORIA", "chave": "qualquer-coisa" }` | 400 |
| 88 | `GET /pix` (sem token) | reflete a última chave salva |

> Se não quiser deixar uma chave de teste, coloque a sua chave real no final.

**Valores** — `PUT /valores` (envie as 10 faixas de uma vez)

```json
{
  "faixas": [
    { "quantidade": 10, "valor": 14 },
    { "quantidade": 20, "valor": 21 },
    { "quantidade": 30, "valor": 30 },
    { "quantidade": 40, "valor": 36 },
    { "quantidade": 50, "valor": 40 },
    { "quantidade": 60, "valor": 45 },
    { "quantidade": 70, "valor": 50 },
    { "quantidade": 80, "valor": 56 },
    { "quantidade": 90, "valor": 60 },
    { "quantidade": 100, "valor": 65 }
  ],
  "valorUnidadeAcimaDe100": 0.65
}
```

| # | Cenário | Esperado |
|---|---|---|
| 89 | Body acima | 200; `GET /valores` e novos pedidos usam os novos preços |
| 90 | Faltando uma faixa (9 itens) | 400 (`Envie exatamente as faixas...`) |
| 91 | Faixa duplicada ou quantidade fora da lista (ex.: 15) | 400 |
| 92 | Valor `0` ou negativo | 400 |
| 93 | Valor com 3 casas decimais (`13.999`) | 400 |
| 94 | Restaurar os valores originais (13, 20, 29, 35, 39, 44, 49, 55, 59, 64 e `0.64`) | 200 |

#### 4.10 Fluxo completo (cenário de ponta a ponta)

1. `GET /pix` → anote `configurada`.
2. `POST /pedido` (misto, entrega) → guarda `codigo`.
3. `GET /pedido/{{codigo}}` → status `PEDIDO_RECEBIDO` (1 minuto depois, `AGUARDANDO_PAGAMENTO` no pedido com Pix).
4. `POST /auth/login` → guarda `token`.
5. `GET /pedidos` → o pedido aparece no topo, com telefone.
6. `PUT /pedido/{{codigo}}/status` → `EM_PRODUCAO`, depois `EM_ROTA_ENTREGA`, depois `FINALIZADO`.
7. `GET /pedido/{{codigo}}` → status `FINALIZADO`.

#### 4.11 Pix, status e horário

| # | Cenário | Esperado |
|---|---|---|
| 100 | `POST /pedido` com `"formaPagamento":"PIX"` | 201, `status: PEDIDO_RECEBIDO`, `instrucaoPix` presente |
| 101 | Pix sem `horarioAgendado` (ou para hoje) | `instrucaoPix.imediato: true` |
| 102 | Pix com `horarioAgendado` de um dia seguinte, 50 un. | `imediato: false`, `horasAntecedencia: 2`, `pagarAte` = horário − 2 h |
| 103 | Idem, 110 un. | `horasAntecedencia: 4` |
| 104 | `PUT /pedido/{{codigo}}/status` `PAGAMENTO_APROVADO` → `EM_PRODUCAO` | 200 (pedido Pix) |
| 105 | `PUT .../status` `AGUARDANDO_PAGAMENTO` ou `PAGAMENTO_APROVADO` em pedido com dinheiro | 400 |
| 106 | `PUT /pedido/{{codigo}}/tempo-preparo` `{ "minutos": 40 }` em pedido **sem** horário | 200, `tempoPreparoMin: 40` e `previsaoEm` |
| 107 | O mesmo em pedido **com** `horarioAgendado` | 400 |
| 108 | `PUT /pix` com `titular`, `banco`, `whatsapp`, `antecedenciaAteLimiteHoras`, `antecedenciaAcimaLimiteHoras` | 200; `GET /pix` reflete |

#### 4.12 Funcionamento (horário, fechado e entrega do dia)

`PUT /funcionamento` (admin) recebe sempre o estado completo: `{ horarioAbertura, horarioFechamento, estabelecimentoFechado, entregaHoje }`. Os horários são `"HH:MM"` no horário de Brasília, ou `null` nos dois (sem horário definido). Com `entregaHoje: false`, `pausaEntrega: { de, ate }` limita a pausa a um período (ausente = o dia todo).

| # | Cenário | Esperado |
|---|---|---|
| 109 | `PUT /funcionamento` `{ "horarioAbertura": "08:00", "horarioFechamento": "18:00", "estabelecimentoFechado": false, "entregaHoje": true }` | 200; `GET /funcionamento` (sem token) reflete e traz `aberto` conforme a hora atual |
| 110 | Só `horarioAbertura`, ou os dois iguais, ou `"8h"` / `"24:00"` | 400 |
| 111 | `estabelecimentoFechado: true` (mesmo dentro do horário) | `aberto: false`, `motivoFechado: "FECHADO_MANUAL"`; `POST /pedido` (agora ou agendado) retorna 400 `Estamos fechados...` |
| 112 | Voltar `estabelecimentoFechado: false` | `aberto` volta a seguir o horário |
| 113 | Horário que **não** cobre a hora atual | `motivoFechado: "FORA_DO_HORARIO"`; `POST /pedido` sem `horarioAgendado` retorna 400; com `horarioAgendado` dentro do atendimento, 201 |
| 114 | `horarioAgendado` fora do atendimento (ex.: 19:00 com atendimento 08:00–18:00) | 400 `O horário escolhido está fora do atendimento` |
| 115 | `entregaHoje: false` | `GET /funcionamento` com `entregaHoje: false` |
| 116 | Com `entregaHoje: false`: entrega sem `horarioAgendado`, ou agendada para hoje | 400 `Hoje estamos apenas com retirada...` / `Hoje não estamos fazendo entregas...` |
| 117 | Com `entregaHoje: false`: retirada, ou entrega agendada para outro dia | 201 |
| 118 | No dia seguinte, sem mexer em nada | `entregaHoje: true` de novo (a chave vale só para o dia em que foi desligada) |
| 118-1 | `pausaEntrega: { "de": null, "ate": "15:00" }`, antes das 15h | Entrega agendada para antes das 15h: 400; a partir das 15h: 201 |
| 118-2 | `pausaEntrega` começando dentro do tempo máximo de preparo | `entregaImediata: false`; entrega sem `horarioAgendado` retorna 400 |
| 118-3 | `ate` antes de `de`, ou `ate: "00:00"` | 400 |

**Férias** — `PUT /ferias` (admin) com `{ "inicio": "AAAA-MM-DD", "fim": "AAAA-MM-DD" }`; os dois `null` removem.

| # | Cenário | Esperado |
|---|---|---|
| 118a | Período futuro | 200; `GET /funcionamento` traz `ferias`, `aberto` segue o horário; `POST /pedido` agendado para dentro do período retorna 400 |
| 118b | Período que inclui hoje | `motivoFechado: "FERIAS"`; `POST /pedido` retorna 400 |
| 118c | Só uma das datas, `fim` antes de `inicio`, ou `fim` no passado | 400 |

> Ao terminar, volte tudo ao normal (`estabelecimentoFechado: false`, `entregaHoje: true`, horários `null`, sem férias).

#### 4.13 Outros

| # | Cenário | Esperado |
|---|---|---|
| 95 | Rate limit do pedido: enviar 11 `POST /pedido` válidos em 1 minuto | o 11º retorna 429 |
| 96 | Rota inexistente `GET /nada` | 404 |
| 97 | CORS: requisição com header `Origin: http://localhost:5173` | resposta com `access-control-allow-origin: http://localhost:5173` |
| 98 | CORS: `Origin: http://site-malicioso.com` | sem o header `access-control-allow-origin` |
| 99 | Token expirado | 401 (difícil de testar manualmente: expira em 12 h) |

### Dicas

- **Dados de teste ficam no banco** (Neon, o mesmo do `DATABASE_URL`). Anote os códigos dos pedidos que criar, ou ignore-os na lista do painel.
- **Testes automatizados:** `npm test` usa um banco separado (`DATABASE_TESTS_URL`) e não mexe nos dados da API de desenvolvimento.
- **Collection Runner:** com os scripts da seção 2, dá para rodar o fluxo 4.10 em sequência.
- **429 inesperado?** O rate limit é por IP e por minuto; é só esperar.
