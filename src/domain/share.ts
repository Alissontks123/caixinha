import type { Cents, Share, Transaction } from './types';

/** Parte do usuário num valor (centavos, com sinal: estornos continuam negativos). */
export function shareOf(amount: Cents, share: Share | undefined): Cents {
  if (!share) return amount;
  const sign = amount < 0 ? -1 : 1;
  const abs = Math.abs(amount);
  switch (share.mode) {
    case 'fixed': return sign * Math.min(Math.max(share.cents, 0), abs);
    case 'percent': return sign * Math.round((abs * Math.min(Math.max(share.percent, 0), 100)) / 100);
    case 'people': return share.people >= 1 ? sign * Math.round(abs / share.people) : amount;
  }
}

/** Valor do lançamento antes da divisão, considerando compras parceladas tratadas à vista. */
export function effectiveAmount(t: Pick<Transaction, 'amount' | 'avista' | 'installment'>): Cents {
  if (t.avista === 'skip') return 0;
  if (t.avista === 'total' && t.installment) return t.amount * Number(t.installment.split('/')[1] || 1);
  return t.amount;
}

/** Quanto do lançamento conta para o usuário (limites, aportes, totais e relatórios). */
export const myAmount = (t: Pick<Transaction, 'amount' | 'share'> & Partial<Pick<Transaction, 'avista' | 'installment'>>): Cents =>
  shareOf(effectiveAmount(t), t.share);

/**
 * A mesma divisão expressa como proporção, para aplicar num estorno de valor diferente.
 * Ex.: R$ 100 fixos de uma compra de R$ 300 → 33,33…%.
 */
export function proportionalShare(original: Pick<Transaction, 'amount' | 'share'>): Share | undefined {
  const s = original.share;
  if (!s) return undefined;
  if (s.mode !== 'fixed') return s;
  const abs = Math.abs(original.amount);
  return abs > 0 ? { mode: 'percent', percent: (Math.min(s.cents, abs) / abs) * 100 } : undefined;
}

/** Texto curto da divisão, ex.: "1/3 (3 pessoas)", "50%", "R$ 100,00 fixos". */
export function describeShare(share: Share, format: (c: Cents) => string): string {
  switch (share.mode) {
    case 'fixed': return `${format(share.cents)} fixos`;
    case 'percent': return `${Number(share.percent.toFixed(2)).toLocaleString('pt-BR')}%`;
    case 'people': return `dividido por ${share.people} pessoas`;
  }
}

/**
 * Diferença aceita entre parcelas da mesma compra, em centavos. Na divisão do total, o banco joga os
 * centavos que sobram na 1ª ou na última parcela (ex.: R$ 100,00 em 3x = 33,34 + 33,33 + 33,33); a sobra
 * é sempre menor que o nº de parcelas, em centavos.
 */
export const installmentTolerance = (totalParcelas: number): Cents => Math.max(1, totalParcelas);

/**
 * Mesma compra parcelada: mesmo estabelecimento, mesmo cartão, mesmo total de parcelas e mesmo valor
 * por parcela (aceitando a diferença de arredondamento da 1ª ou da última).
 */
export function sameInstallmentPurchase(
  a: Pick<Transaction, 'matchKey' | 'amount' | 'cardLast4' | 'installment' | 'source'>,
  b: Pick<Transaction, 'matchKey' | 'amount' | 'cardLast4' | 'installment' | 'source'>,
): boolean {
  if (!a.installment || !b.installment || !a.matchKey || a.matchKey !== b.matchKey) return false;
  const [, ta] = a.installment.split('/');
  const [, tb] = b.installment.split('/');
  return ta === tb && Math.abs(a.amount - b.amount) <= installmentTolerance(Number(ta))
    && (a.cardLast4 ?? '') === (b.cardLast4 ?? '') && a.source === b.source;
}

export const installmentNumber = (installment: string | undefined): number => Number(installment?.split('/')[0] ?? 0);
