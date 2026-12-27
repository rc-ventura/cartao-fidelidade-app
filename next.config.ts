import type { NextConfig } from "next";

// Todas as telas dependem de sessão ou do token do cliente, então ficam
// dinâmicas. Cache Components desligado para manter o modelo simples.
const nextConfig: NextConfig = {
  // Prints do Petlove sobem por Server Action (o navegador já reduz a imagem; isto é a folga).
  experimental: { serverActions: { bodySizeLimit: "5mb" } },
};

export default nextConfig;
