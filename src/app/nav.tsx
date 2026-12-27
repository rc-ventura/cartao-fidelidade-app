import Link from "next/link";
import { logout } from "./actions";

export function Nav() {
  return (
    <nav className="nav">
      <Link href="/" className="brand">🐾 Fidelidade</Link>
      <div className="nav-links">
        <Link href="/financeiro">Financeiro</Link>
        <Link href="/configuracoes">Ajustes</Link>
        <form action={logout}>
          <button className="link">Sair</button>
        </form>
      </div>
    </nav>
  );
}

export function ErrorBanner({ message }: { message?: string }) {
  return message ? <p className="error">{message}</p> : null;
}
