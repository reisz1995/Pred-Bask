'use client';

import { Star } from 'lucide-react';
import type { FavoriteGame } from '@/types/favorite';

interface FavoriteButtonProps {
  game: FavoriteGame;
  active: boolean;
  onToggle: (game: FavoriteGame) => void | Promise<void>;
}

export function FavoriteButton({ game, active, onToggle }: FavoriteButtonProps) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        void onToggle(game);
      }}
      title={active ? 'Remover dos favoritos' : 'Favoritar para observar'}
      aria-label={active ? 'Remover dos favoritos' : 'Favoritar para observar'}
      className={`inline-flex shrink-0 items-center justify-center rounded-md border p-1.5 transition-colors cursor-pointer ${
        active
          ? 'border-[#EA580C] bg-[#EA580C]/10 text-[#EA580C]'
          : 'border-slate-200 bg-white text-slate-400 hover:border-[#EA580C]/50 hover:text-[#EA580C]'
      }`}
    >
      <Star className="h-4 w-4" fill={active ? 'currentColor' : 'none'} />
    </button>
  );
}
