# Cartão fidelidade de hospedagem pet

App web, mobile-first, para contar diárias de hospedagem por cliente e liberar diárias grátis
(padrão: 7 diárias = 1 grátis). Painel com login só para o cuidador e um link público por
cliente, para mandar no WhatsApp, que mostra os carimbos e quanto falta.

**Stack:** Next.js 16 (App Router, Server Actions) + Supabase (Postgres, Auth, RLS) + Vercel.

## Como funciona

- **Diárias** = noites entre entrada e saída. Padrão: **por pet** (1 noite com 2 pets = 2 diárias);
  em Ajustes dá para trocar para "por estadia". Mudar o modo recalcula todo o histórico.
- **Diária grátis automática:** depois de N diárias pagas (padrão 7), a seguinte é grátis. O ciclo é de N+1:
  as diárias 8, 16, 24... são grátis. Dentro de cada hospedagem o painel mostra quantas são grátis e
  quantas cobrar. Não há resgate manual nem acúmulo: acontece na própria hospedagem.
- Todas as hospedagens de clientes diretos contam. A contagem segue a data de entrada, então registrar
  uma hospedagem antiga recalcula tudo.
- **WhatsApp:** o botão abre o WhatsApp Web no computador (ou o app no celular) na conversa do cliente,
  com a mensagem e o link do cartão prontos. Precisa do WhatsApp cadastrado no cliente.
- **Link público** `/c/<token>`: token aleatório de 128 bits. Anônimos não leem nenhuma tabela;
  só a função `public_card(token)` devolve o cartão daquele cliente.
- Todo o cálculo está no banco (`loyalty_summary` em `supabase/schema.sql`), usado pelo painel e pelo link.

## Colocar no ar (≈15 min, tudo gratuito)

1. **Supabase**: crie um projeto em supabase.com. No *SQL Editor*, cole e rode `supabase/schema.sql`.
2. **Seu usuário**: *Authentication → Users → Add user* (e-mail e senha, marque *auto confirm*).
   Depois, em *Authentication → Sign In / Providers*, desligue **Allow new users to sign up**,
   para ninguém mais criar conta.
3. **Chaves**: *Project Settings → API*: copie a URL e a *publishable key* (ou a `anon` legada).
4. **GitHub + Vercel**: suba este código num repositório, importe na Vercel e configure as variáveis:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `NEXT_PUBLIC_SITE_URL` (opcional, ex.: `https://meu-cartao.vercel.app`; sem ela usa o domínio da requisição)
5. Abra o site, entre com seu e-mail e senha, e vá em **Ajustes** para pôr o nome do seu negócio.

## Rodar localmente

```bash
cp .env.example .env.local   # preencha com as chaves do Supabase
npm install
npm run dev
```

## Testes do banco

`supabase/test.sql` testa a contagem (ciclos, estadias que cruzam ciclos, modo por pet), RLS entre usuários e o link público.
Ele **grava dados**: rode só num banco de teste (com o schema `auth` do Supabase ou um stub).
