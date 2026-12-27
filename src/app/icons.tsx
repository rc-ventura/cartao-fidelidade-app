// Ícones de linha (24x24, cor do texto). Sem biblioteca: são poucos.
const PATHS = {
  clientes: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 20c0-3.3 3.6-5.5 8-5.5s8 2.2 8 5.5",
  hospedagens: "M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19V7A1.5 1.5 0 0 1 5 5.5ZM3.5 10h17M8 3v4M16 3v4",
  financeiro: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM14.8 9c-.4-1-1.500-1.500-2.800-1.500-1.600 0-2.800.8-2.800 2.100 0 3 5.800 1.500 5.800 4.700 0 1.300-1.300 2.200-3 2.200-1.500 0-2.700-.6-3-1.700M12 6v1.500M12 16.500V18",
  mais: "M4 7h16M4 12h16M4 17h16",
  ajustes: "M4 7h9M17 7h3M4 17h3M11 17h9M15 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM9 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  importar: "M12 4v11M8 11l4 4 4-4M4.500 19.500h15",
  sair: "M14 4.500H6A1.500 1.500 0 0 0 4.500 6v12A1.500 1.500 0 0 0 6 19.500h8M10 12h10M17 9l3 3-3 3",
  voltar: "M15 5l-7 7 7 7",
  abrir: "M9 5l7 7-7 7",
  novo: "M12 5v14M5 12h14",
  buscar: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM16 16l4.500 4.500",
  apagar: "M5 7h14M10 7V4.500h4V7M7 7l.8 12.500h8.400L17 7",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
