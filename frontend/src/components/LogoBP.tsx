type LogoBPProps = {
  /** Altura do logo (classe Tailwind). A largura acompanha automaticamente. */
  className?: string;
};

/**
 * Logo BP para fundos escuros/verdes:
 * - "BP" mantém o verde original
 * - "Beneficente Portuguesa do Pará" fica em branco
 * Usa o mesmo /logo-bp.png (transparente), sem caixa branca.
 */
export function LogoBP({ className = 'h-9' }: LogoBPProps) {
  return (
    <div
      role="img"
      aria-label="Beneficente Portuguesa do Pará"
      className={`relative shrink-0 select-none ${className}`}
      style={{ aspectRatio: '600 / 155' }}
    >
      {/* Parte esquerda: "BP" verde original */}
      <img
        src="/logo-bp.png"
        alt=""
        draggable={false}
        className="absolute inset-0 h-full w-full"
        style={{ clipPath: 'inset(0 52% 0 0)' }}
      />
      {/* Parte direita: divisória + escrita em branco */}
      <img
        src="/logo-bp.png"
        alt=""
        draggable={false}
        className="absolute inset-0 h-full w-full"
        style={{ clipPath: 'inset(0 0 0 48%)', filter: 'brightness(0) invert(1)' }}
      />
    </div>
  );
}

export default LogoBP;
