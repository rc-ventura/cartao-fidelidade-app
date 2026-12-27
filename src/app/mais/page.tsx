import Link from "next/link";
import { logout } from "../actions";
import { Icon, type IconName } from "../icons";
import { Header, TabBar } from "../nav";

const ITEMS: { href: string; icon: IconName; title: string; text: string }[] = [
  { href: "/configuracoes", icon: "ajustes", title: "Ajustes", text: "Valor da diária, regra da grátis e nome no cartão." },
  { href: "/financeiro/petlove", icon: "importar", title: "Importar do Petlove", text: "Envie prints das reservas ou digite os valores." },
];

export default function MorePage() {
  return (
    <>
      <Header title="Mais" />
      <main className="page">
        <ul className="card menu">
          {ITEMS.map((i) => (
            <li key={i.href}>
              <Link href={i.href} className="menu-item">
                <Icon name={i.icon} />
                <span className="item-main"><strong>{i.title}</strong><span className="muted small">{i.text}</span></span>
                <Icon name="abrir" size={18} />
              </Link>
            </li>
          ))}
          <li>
            <form action={logout}>
              <button className="menu-item"><Icon name="sair" /><strong className="item-main">Sair</strong></button>
            </form>
          </li>
        </ul>
      </main>
      <TabBar active="mais" />
    </>
  );
}
