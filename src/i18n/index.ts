import {
  DEFAULT_LANGUAGE,
  LANGUAGE_CONFIGS,
  LanguageCode,
  LanguageConfig,
  TextDirection,
  TranslationDictionary,
} from './types';
import { en } from './translations/en';
import { ha } from './translations/ha';
import { ar } from './translations/ar';
import { fr } from './translations/fr';

export * from './types';

export const DICTIONARIES: Record<LanguageCode, TranslationDictionary> = {
  en,
  ha,
  ar,
  fr,
};

export function getDictionary(lang: LanguageCode): TranslationDictionary {
  return DICTIONARIES[lang] || DICTIONARIES[DEFAULT_LANGUAGE];
}

export function getLanguageConfig(lang: LanguageCode): LanguageConfig {
  return (
    LANGUAGE_CONFIGS.find((cfg) => cfg.code === lang) ||
    LANGUAGE_CONFIGS.find((cfg) => cfg.code === DEFAULT_LANGUAGE)!
  );
}

export function getLanguageDirection(lang: LanguageCode): TextDirection {
  return getLanguageConfig(lang).dir;
}

export function getIntlLocale(lang: LanguageCode): string {
  switch (lang) {
    case 'ha':
      return 'ha-NG';
    case 'ar':
      return 'ar-SA';
    case 'fr':
      return 'fr-FR';
    case 'en':
    default:
      return 'en-NG';
  }
}

/**
 * Resolves a dot-separated translation key path with optional `{param}` interpolation
 * and guaranteed English fallback so missing keys never render blank.
 */
export function translate(
  dict: TranslationDictionary,
  path: string,
  params?: Record<string, string | number>
): string {
  const resolvePath = (source: unknown, dotted: string): string | undefined => {
    const parts = dotted.split('.');
    let current: any = source;
    for (const part of parts) {
      if (current && typeof current === 'object' && part in current) {
        current = current[part];
      } else {
        return undefined;
      }
    }
    return typeof current === 'string' ? current : undefined;
  };

  let raw = resolvePath(dict, path) ?? resolvePath(DICTIONARIES.en, path) ?? path;
  if (params) {
    for (const [key, val] of Object.entries(params)) {
      raw = raw.replace(new RegExp(`\\{${key}\\}`, 'g'), String(val));
    }
  }
  return raw;
}

/**
 * Helper to interpolate `{var}` tokens in an already-selected dictionary string.
 */
export function formatTemplate(
  template: string,
  params?: Record<string, string | number>
): string {
  if (!params) return template;
  let result = template;
  for (const [key, val] of Object.entries(params)) {
    result = result.replace(new RegExp(`\\{${key}\\}`, 'g'), String(val));
  }
  return result;
}

/**
 * Translates canonical stored payment method enums purely at display time.
 * Stored database values ('Cash', 'Transfer', 'POS', 'Credit', 'Part Payment')
 * are never altered.
 */
export function translatePaymentMethod(t: TranslationDictionary, method?: string): string {
  if (!method) return t.common.cash;
  const normalized = method.trim().toLowerCase();
  if (normalized === 'cash') return t.common.cash;
  if (normalized === 'transfer' || normalized === 'bank transfer') return t.common.transfer;
  if (normalized === 'pos' || normalized === 'pos terminal') return t.common.pos;
  if (normalized === 'credit') return t.common.credit;
  if (normalized === 'part payment') return t.common.partPayment;
  if (normalized === 'pay on delivery') return t.storefront.payOnDelivery;
  if (normalized === 'cash on pickup') return t.storefront.cashOnPickup;
  return method;
}

/**
 * Translates canonical stored stock movement types at display time.
 */
export function translateMovementType(t: TranslationDictionary, type?: string): string {
  if (!type) return t.common.sale;
  const normalized = type.trim().toLowerCase();
  if (normalized === 'sale') return t.common.sale;
  if (normalized === 'restock' || normalized === 'purchase') return t.common.restock;
  if (normalized === 'adjustment') return t.common.adjustment;
  if (normalized === 'return') return t.common.returnType;
  return type;
}

/**
 * Translates canonical payment status enums at display time.
 */
export function translatePaymentStatus(t: TranslationDictionary, status?: string): string {
  if (!status) return t.common.paid;
  const normalized = status.trim().toLowerCase();
  if (normalized === 'paid') return t.common.paid;
  if (normalized === 'credit') return t.common.credit;
  if (normalized === 'part payment' || normalized === 'partial') return t.common.partPayment;
  return status;
}

/**
 * Translates canonical online order status enums at display time.
 */
export function translateOrderStatus(t: TranslationDictionary, status?: string): string {
  if (!status) return t.storefront.orderStatusReceived;
  const normalized = status.trim().toLowerCase();
  if (normalized === 'received' || normalized === 'pending') return t.storefront.orderStatusReceived;
  if (normalized === 'processing') return t.storefront.orderStatusProcessing;
  if (normalized === 'ready for pickup' || normalized === 'ready') return t.storefront.orderStatusReady;
  if (normalized === 'out for delivery') return t.storefront.orderStatusDelivery;
  if (normalized === 'completed' || normalized === 'delivered') return t.storefront.orderStatusCompleted;
  if (normalized === 'cancelled') return t.storefront.orderStatusCancelled;
  return status;
}
