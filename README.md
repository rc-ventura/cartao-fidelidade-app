# Cartão fidelidade de hospedagem pet

App web, mobile-first, para contar diárias de hospedagem por cliente e liberar diárias grátis
(padrão: 7 diárias = 1 grátis). Painel com login só para o cuidador e um link público por
cliente, para mandar no WhatsApp, que mostra os carimbos e quanto falta.

**Stack:** Next.js 16 (App Router, Server Actions) + Supabase (Postgres, Auth, RLS) + Vercel.

## Como funciona

- **Diárias** = noites entre entrada e saída. Padrão: **por pet** (1 noite com 2 pets = 2 diárias);
  em Ajustes dá para trocar para "por estadia". Mudar o modo recalcula todo o histórico.
- **Diária grátis em saldo:** a cada N diárias pagas (padrão 7) o cliente ganha 1 diária grátis, que fica
  guardada no presente (com contador) e **acumula**, sem validade. Ela nunca sai na mesma hospedagem em que foi
  ganha: abate as primeiras diárias da **próxima**. Ex.: 10 diárias numa hospedagem = presente 1 + contador 3/7.
  Não há resgate manual: o painel mostra quantas são grátis e quantas cobrar em cada hospedagem.
- Todas as hospedagens de clientes diretos contam. A contagem segue a data de entrada, então registrar
  uma hospedagem antiga recalcula tudo.
- **WhatsApp:** o botão abre o WhatsApp Web no computador (ou o app no celular) na conversa do cliente,
  com a mensagem e o link do cartão prontos. Precisa do WhatsApp cadastrado no cliente.
- **Link público** `/c/<token>`: token aleatório de 128 bits. Anônimos não leem nenhuma tabela;
  só a função `public_card(token)` devolve o cartão daquele cliente.
- **Calculadora de preço:** com o valor da diária em Ajustes, o formulário mostra diárias, grátis e total antes de
  registrar. O valor pode ser corrigido à mão e fica gravado na hospedagem (mudar o preço depois não altera o passado).
- **Hospedagens:** lista do que está em andamento, das próximas e das concluídas, com valor. As abas ficam embaixo:
  Clientes, Hospedagens, Financeiro e Mais (Ajustes, importar do Petlove e sair).
- **Financeiro:** ganhos por mês e no ano, do app, do Petlove e o consolidado. Tudo entra no mês da **entrada**.
- **Petlove:** envie prints dos Detalhes de cada reserva (Reservas → reserva → Detalhes) ou digite os valores. Conta o
  "Total a receber" (já sem a taxa); o código da reserva evita contar duas vezes. A tela Financeiro do Petlove só mostra
  o total desde o início, então não serve para o mês a mês. O print não fica guardado, mas é enviado à API da Anthropic
  para leitura; nada é gravado antes de você conferir.
- Todo o cálculo da fidelidade está no banco (`loyalty_summary` em `supabase/schema.sql`), usado pelo painel e pelo link.

## Colocar no ar (≈15 min, tudo gratuito)

1. **Supabase**: crie um projeto em supabase.com. No *SQL Editor*, cole e rode `supabase/schema.sql`.
2. **Seu usuário**: *Authentication → Users → Add user* (e-mail e senha, marque *auto confirm*).
   Depois, em *Authentication → Sign In / Providers*, desligue **Allow new users to sign up**,
   para ninguém mais criar conta.
3. **Chaves**: *Project Settings → API*: copie a URL e a *publishable key* (ou a `anon` legada).
4. **GitHub + Vercel**: suba este código num repositório, importe na Vercel e configure as variáveis:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `NEXT_PUBLIC_SITE_URL` (opcional, ex.: `https://meu-cartao.vercel.app`; sem ela usa o domínio de produção da Vercel)
   - **Link do cartão sem login:** o cliente abre `/c/<token>` sem entrar no app, mas as **prévias** da Vercel
     (`…-git-…vercel.app`) pedem login da Vercel. Mande sempre o link do domínio de produção. Se até ele pedir
     login: Vercel → *Settings → Deployment Protection* → **Vercel Authentication: Disabled** (ou "Only Preview Deployments").
   - `ANTHROPIC_API_KEY` (opcional, paga por uso): liga a leitura automática dos prints do Petlove. Sem ela, digite os valores.
     Usa o Claude Opus 5.6, que exige retenção de dados de 30 dias na conta da Anthropic.
5. Abra o site, entre com seu e-mail e senha, e vá em **Ajustes** para pôr o nome do seu negócio.

### Atualizar um app que já está no ar

Antes de publicar a versão com o Financeiro, rode `supabase/migrations/2026-12-27_financeiro.sql` no *SQL Editor*.
Só acrescenta colunas e tabelas; pode rodar mais de uma vez.

## Rodar localmente

```bash
cp .env.example .env.local   # preencha com as chaves do Supabase
npm install
npm run dev
```

## Testes

`npm test` roda a lógica e as regras do banco; `npm run test:e2e` roda o fluxo completo no navegador.
Detalhes, variáveis e o que cada teste garante em [tests/README.md](tests/README.md).
