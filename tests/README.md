# Testes

Três camadas, da mais rápida para a mais completa. Todas em português para você ler o que cada teste garante.

| Camada | Onde | O que cobre | Precisa de |
|---|---|---|---|
| Lógica | `tests/unit` | normalização do WhatsApp, datas, plural, preço, contas do Financeiro | só Node 22.18+ |
| Banco | `supabase/tests/rules.test.sql` | regra da diária grátis, travas de dados, segurança (RLS, link público) | um Postgres de teste |
| Navegador | `tests/e2e` | o fluxo inteiro, na tela de celular: login, clientes, hospedagens, WhatsApp, cartão do cliente | o app rodando + um usuário |

## Rodar

```bash
npm test                      # lógica + banco
npm run test:unit             # só a lógica (1 segundo)
DATABASE_URL=postgres://... npm run test:db
E2E_EMAIL=... E2E_PASSWORD=... npm run test:e2e
```

### Banco (`test:db`)
Aponte `DATABASE_URL` para um Postgres **de teste** (local, ou um projeto Supabase descartável).
Se o banco não tiver o schema `auth` do Supabase ou o `schema.sql`, o script cria o que faltar.
Tudo roda numa transação que termina em `ROLLBACK`: não fica nenhum dado. Sai com erro se algum teste falhar.

### Navegador (`test:e2e`)
- `E2E_BASE_URL` (padrão `http://localhost:3000`): pode ser o site da Vercel.
- `E2E_EMAIL` / `E2E_PASSWORD`: o usuário do cuidador.
- Instale o navegador uma vez: `npx playwright install chromium`.
- **Roda com dados de verdade se apontar para o seu site:** os testes criam clientes chamados `E2E ...` e apagam no fim
  (sobras de uma execução interrompida são apagadas na próxima). As **Ajustes** são trocadas durante o teste
  (7 diárias, por pet) e **devolvidas ao valor original** no final. Prefira um projeto Supabase de teste.

### Navegador sem internet nem Supabase
`tests/support/mock-supabase.cjs` imita o Supabase em cima de um Postgres local com o `schema.sql` aplicado
(e o usuário em `auth.users`). Foi assim que a bateria foi validada. Não é seguro nem completo: só para testar.

## O que cada camada garante

**Banco (125 verificações)**
- Saldo: 1, 6, 7 (ganha 1), 8, 10 (saldo 1 + contador 3), 14, 24 diárias; o saldo só abate a próxima hospedagem.
- Por pet x por estadia; estadia que cruza ciclos; hospedagem antiga lançada depois; apagar recalcula; mudar o 7 recalcula.
- Travas: saída <= entrada, > 90 noites, 0 ou 11 pets, período sobreposto, nomes vazios; estadias coladas são aceitas.
- Apagar cliente leva pets e hospedagens.
- Link público: token certo/errado/vazio/injeção de SQL/parcial; não vaza telefone, observações, token nem dono.
- Financeiro: valores negativos e períodos inválidos recusados; o mesmo mês ou a mesma reserva do Petlove não entra duas vezes.
- Anônimo não lê nem escreve nada; um usuário não vê nem altera dados de outro, nem lança hospedagem no cliente alheio.

**Navegador (50 testes)**
- Visitante nas rotas do painel vai para o login; senha errada; e-mail inexistente (mesma mensagem); Sair.
- Cadastro mínimo e completo, editar, pets, excluir com confirmação.
- Diárias 6, 7, 8, estadia longa, apagar, ordem, por estadia, ciclo de 3; mensagens de erro das travas.
- Abas, busca e filtro de clientes, hospedagens em andamento, próximas e concluídas.
- Calculadora (com grátis e valor corrigido), Financeiro do mês e do ano, reservas e resumos do Petlove digitados.
- Botão do WhatsApp: com telefone (Web, número e mensagem), sem telefone, mensagem da próxima grátis, celular (`wa.me`).
- Cartão do cliente sem cookie de login: carimbos, pets, histórico, não vaza dados, atualiza com o mesmo link,
  nome do negócio, cliente apagado e tokens inválidos dão 404, link público não abre o painel.

## Como saber que os testes pegam erro
Quebrei o sistema de propósito e conferi que a bateria falha:
- ciclo de N em vez de N+1 → falhas nos testes do banco (7, 15, 28 diárias...) e no do navegador (estadia longa);
- painel sem proteção de login → 5 falhas no navegador;
- RLS desligado → falha nos testes de isolamento.

## Fora da bateria (verificar à mão no ar)
- A conversa real do WhatsApp (abre no seu WhatsApp Web ou celular).
- A leitura dos prints do Petlove pelo Claude (precisa de `ANTHROPIC_API_KEY`).
- O visual em aparelhos diferentes.
- O login no Supabase de verdade: o E2E contra o site da Vercel cobre isso.
