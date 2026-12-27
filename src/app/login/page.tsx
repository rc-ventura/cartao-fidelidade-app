import { login } from "../actions";
import { ErrorBanner } from "../nav";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { erro } = await searchParams;
  return (
    <main className="page narrow login">
      <h1 className="center">🐾 Entrar</h1>
      <ErrorBanner message={erro as string | undefined} />
      <form action={login} className="card form">
        <label>
          E-mail
          <input name="email" type="email" required autoComplete="email" />
        </label>
        <label>
          Senha
          <input name="password" type="password" required autoComplete="current-password" />
        </label>
        <button className="primary">Entrar</button>
      </form>
    </main>
  );
}
