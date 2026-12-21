/** Every business-rule failure is an AppError with a stable machine-readable code. */
export type ErrorCode =
  | 'UNAUTHORIZED' | 'FORBIDDEN' | 'NOT_FOUND' | 'VALIDATION' | 'CONFLICT' | 'RATE_LIMITED'
  | 'RESTAURANT_CLOSED' | 'DIET_VIOLATION' | 'ALLERGEN_BLOCKED'
  | 'CART_EMPTY' | 'CART_RESTAURANT_CONFLICT' | 'QUANTITY_LIMIT'
  | 'BUDGET_EXCEEDED' | 'ETA_EXCEEDED'
  | 'CONFIRMATION_REQUIRED' | 'CONFIRMATION_INVALID' | 'CONFIRMATION_EXPIRED' | 'CONFIRMATION_USED'
  | 'CART_CHANGED' | 'RECONFIRMATION_REQUIRED'
  | 'ORDER_NOT_CANCELLABLE' | 'LLM_UNAVAILABLE';

const STATUS: Partial<Record<ErrorCode, number>> = {
  UNAUTHORIZED: 401, FORBIDDEN: 403, NOT_FOUND: 404, VALIDATION: 400, CONFLICT: 409, RATE_LIMITED: 429, LLM_UNAVAILABLE: 503,
};

export class AppError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
    public hint?: string,
    public details?: Record<string, unknown>,
  ) {
    super(message);
  }
  get status(): number { return STATUS[this.code] ?? 422; }
  toJSON() {
    return { code: this.code, message: this.message, ...(this.hint ? { hint: this.hint } : {}), ...(this.details ? { details: this.details } : {}) };
  }
}
