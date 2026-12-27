import Link from "next/link";
import { Icon } from "./icons";

const TABS = [
  { id: "clientes", href: "/", label: "Clientes" },
  { id: "hospedagens", href: "/hospedagens", label: "Hospedagens" },
  { id: "financeiro", href: "/financeiro", label: "Financeiro" },
  { id: "mais", href: "/mais", label: "Mais" },
] as const;

/** Topo da tela: voltar (opcional), título no centro e uma ação (opcional). */
export function Header({ title, back, action }: {
  title: string;
  back?: { href: string; label: string };
  action?: React.ReactNode;
}) {
  return (
    <header className="topbar">
      <div className="topbar-in">
        {back ? <Link href={back.href} className="icon-button" aria-label={`Voltar para ${back.label}`}><Icon name="voltar" /></Link> : <span />}
        <h1>{title}</h1>
        {action ?? <span />}
      </div>
    </header>
  );
}

/** Abas fixas embaixo. */
export function TabBar({ active }: { active: (typeof TABS)[number]["id"] }) {
  return (
    <nav className="tabbar" aria-label="Principal">
      <div className="tabbar-in">
        {TABS.map((t) => (
          <Link key={t.id} href={t.href} className="tab" aria-current={t.id === active ? "page" : undefined}>
            <Icon name={t.id} />
            {t.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}

export function Avatar({ name }: { name: string }) {
  return <span className="avatar" aria-hidden="true">{[...name.trim()][0]?.toUpperCase()}</span>;
}

export function ErrorBanner({ message }: { message?: string }) {
  return message ? <p className="error">{message}</p> : null;
}
