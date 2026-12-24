import { CardType } from '../types';

/** Accepts the CardType enum or its raw string value. */
export type TryalType = CardType | `${CardType}`;
export type Phase = 'lobby' | 'day' | 'night' | 'end';
