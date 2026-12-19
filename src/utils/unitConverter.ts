/**
 * Unit conversion and standardization utility for SU & I MAIZARE
 */

import { ProductConversionSettings } from '../types';

export const QUANTITY_UNIT_OPTIONS = [
  'Pcs',
  'Dozen (12 Pcs)',
  'Pack',
  'Roll',
  'Carton',
  'Yard',
  'Meter',
  'Grams',
] as const;

export type QuantityUnit = (typeof QUANTITY_UNIT_OPTIONS)[number] | string;

/**
 * Checks if a unit string represents "Dozen"
 */
export function isDozenUnit(unit?: string): boolean {
  if (!unit) return false;
  const lower = unit.trim().toLowerCase();
  return lower.includes('dozen') || lower.includes('doz');
}

/**
 * Checks if a unit string represents "Pcs"
 */
export function isPcsUnit(unit?: string): boolean {
  if (!unit) return false;
  const lower = unit.trim().toLowerCase();
  return lower === 'pcs' || lower === 'piece' || lower === 'pieces' || lower === 'pc';
}

/**
 * Returns the conversion multiplier considering custom product conversion settings or defaults.
 */
export function getUnitMultiplier(
  selectedUnit?: string,
  baseProductUnit?: string,
  conversionSettings?: ProductConversionSettings
): number {
  const sel = formatUnitLabel(selectedUnit || baseProductUnit || 'Pcs');
  const base = formatUnitLabel(baseProductUnit || selectedUnit || 'Pcs');

  if (sel.toLowerCase() === base.toLowerCase()) {
    return 1;
  }

  if (conversionSettings?.enabled && conversionSettings.factor > 0) {
    const convStock = formatUnitLabel(conversionSettings.stockUnit);
    const convSell = formatUnitLabel(conversionSettings.sellingUnit);
    const factor = conversionSettings.factor;

    if (base.toLowerCase() === convStock.toLowerCase() && sel.toLowerCase() === convSell.toLowerCase()) {
      return 1 / factor;
    }
    if (base.toLowerCase() === convSell.toLowerCase() && sel.toLowerCase() === convStock.toLowerCase()) {
      return factor;
    }
  }

  const isSelectedDozen = isDozenUnit(selectedUnit);
  const isBaseDozen = isDozenUnit(baseProductUnit);

  if (isSelectedDozen && !isBaseDozen) {
    return 12;
  }
  if (!isSelectedDozen && isPcsUnit(selectedUnit) && isBaseDozen) {
    return 1 / 12;
  }
  return 1;
}

/**
 * Converts input quantity into the catalog product's base stock quantity.
 */
export function toBaseStockQuantity(
  inputQuantity: number,
  selectedUnit?: string,
  productBaseUnit?: string,
  conversionSettings?: ProductConversionSettings
): number {
  if (isNaN(inputQuantity) || inputQuantity <= 0) return 0;
  const multiplier = getUnitMultiplier(selectedUnit, productBaseUnit, conversionSettings);
  return inputQuantity * multiplier;
}

/**
 * Formats a unit display label cleanly
 */
export function formatUnitLabel(unit?: string): string {
  if (!unit) return 'Pcs';
  if (isDozenUnit(unit)) return 'Dozen (12 Pcs)';
  const lower = unit.trim().toLowerCase();
  if (lower === 'pc' || lower === 'pcs' || lower === 'piece' || lower === 'pieces') return 'Pcs';
  if (lower === 'pack' || lower === 'packs' || lower === 'pkt' || lower === 'pkts' || lower === 'packet' || lower === 'packets') return 'Pack';
  if (lower === 'roll' || lower === 'rolls') return 'Roll';
  if (lower === 'carton' || lower === 'cartons' || lower === 'ctn' || lower === 'ctns') return 'Carton';
  if (lower === 'yard' || lower === 'yards' || lower === 'yd' || lower === 'yds') return 'Yard';
  if (lower === 'meter' || lower === 'meters' || lower === 'metre' || lower === 'metres' || lower === 'm') return 'Meter';
  if (lower === 'gram' || lower === 'grams' || lower === 'g' || lower === 'gm' || lower === 'gms') return 'Grams';
  return unit.trim();
}

export interface UnitValidationResult {
  isValid: boolean;
  multiplier: number;
  canonicalSelectedUnit: string;
  canonicalBaseUnit: string;
  errorMessage?: string;
}

/**
 * Strictly validates whether `selectedUnit` can convert into `baseProductUnit` using custom conversion settings.
 */
export function validateUnitConversion(
  selectedUnit?: string,
  baseProductUnit?: string,
  conversionSettings?: ProductConversionSettings
): UnitValidationResult {
  const canonicalSelectedUnit = formatUnitLabel(selectedUnit || baseProductUnit || 'Pcs');
  const canonicalBaseUnit = formatUnitLabel(baseProductUnit || selectedUnit || 'Pcs');

  if (!baseProductUnit || !baseProductUnit.trim()) {
    return {
      isValid: true,
      multiplier: 1,
      canonicalSelectedUnit,
      canonicalBaseUnit: canonicalSelectedUnit,
    };
  }

  if (canonicalSelectedUnit.toLowerCase() === canonicalBaseUnit.toLowerCase()) {
    return {
      isValid: true,
      multiplier: 1,
      canonicalSelectedUnit,
      canonicalBaseUnit,
    };
  }

  if (conversionSettings?.enabled && conversionSettings.factor > 0) {
    const convStock = formatUnitLabel(conversionSettings.stockUnit);
    const convSell = formatUnitLabel(conversionSettings.sellingUnit);
    const factor = conversionSettings.factor;

    if (canonicalBaseUnit.toLowerCase() === convStock.toLowerCase() && canonicalSelectedUnit.toLowerCase() === convSell.toLowerCase()) {
      return {
        isValid: true,
        multiplier: 1 / factor,
        canonicalSelectedUnit,
        canonicalBaseUnit,
      };
    }
    if (canonicalBaseUnit.toLowerCase() === convSell.toLowerCase() && canonicalSelectedUnit.toLowerCase() === convStock.toLowerCase()) {
      return {
        isValid: true,
        multiplier: factor,
        canonicalSelectedUnit,
        canonicalBaseUnit,
      };
    }
  }

  if (canonicalSelectedUnit === 'Dozen (12 Pcs)' && canonicalBaseUnit === 'Pcs') {
    return {
      isValid: true,
      multiplier: 12,
      canonicalSelectedUnit,
      canonicalBaseUnit,
    };
  }

  if (canonicalSelectedUnit === 'Pcs' && canonicalBaseUnit === 'Dozen (12 Pcs)') {
    return {
      isValid: true,
      multiplier: 1 / 12,
      canonicalSelectedUnit,
      canonicalBaseUnit,
    };
  }

  if (conversionSettings && conversionSettings.enabled) {
    return {
      isValid: false,
      multiplier: 0,
      canonicalSelectedUnit,
      canonicalBaseUnit,
      errorMessage: `Incompatible unit: ordered "${selectedUnit || canonicalSelectedUnit}", inventory tracks "${baseProductUnit}". Configured conversion: 1 ${conversionSettings.stockUnit} = ${conversionSettings.factor} ${conversionSettings.sellingUnit}.`,
    };
  }

  return {
    isValid: false,
    multiplier: 0,
    canonicalSelectedUnit,
    canonicalBaseUnit,
    errorMessage: `Unit conversion not configured for "${baseProductUnit}" to "${selectedUnit || canonicalSelectedUnit}". Please click "Configure Unit Conversion" in product settings.`,
  };
}
