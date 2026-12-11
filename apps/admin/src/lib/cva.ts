export type ClassValue =
  | string
  | number
  | bigint
  | boolean
  | null
  | undefined
  | Record<string, boolean | undefined>
  | ClassValue[];

export function cn(...inputs: ClassValue[]): string {
  const classes: string[] = [];

  const pushValue = (val: ClassValue) => {
    if (!val && val !== 0) return;
    if (typeof val === 'string' || typeof val === 'number' || typeof val === 'bigint') {
      classes.push(String(val));
    } else if (Array.isArray(val)) {
      for (const item of val) pushValue(item);
    } else if (typeof val === 'object') {
      for (const [k, v] of Object.entries(val)) {
        if (v) classes.push(k);
      }
    }
  };

  for (const input of inputs) {
    pushValue(input);
  }

  return classes.join(' ');
}

type VariantSchema = Record<string, Record<string, string>>;

type StringToBoolean<T> = T extends 'true' | 'false' ? boolean : T;

type VariantSelection<T extends VariantSchema> = {
  [K in keyof T]?: StringToBoolean<keyof T[K]> | null | undefined;
};

export interface CvaConfig<T extends VariantSchema> {
  variants?: T;
  defaultVariants?: VariantSelection<T>;
}

export function cva<T extends VariantSchema = Record<string, never>>(
  base: string,
  config?: CvaConfig<T>
) {
  return (props?: VariantSelection<T> & { className?: string }): string => {
    const { className, ...selected } = (props || {}) as Record<string, any>;
    const variantClasses: string[] = [];

    if (config?.variants) {
      for (const variantKey of Object.keys(config.variants)) {
        const variantMap = config.variants[variantKey];
        const chosen =
          selected[variantKey] !== undefined && selected[variantKey] !== null
            ? String(selected[variantKey])
            : config.defaultVariants?.[variantKey] !== undefined
              ? String(config.defaultVariants[variantKey])
              : undefined;
        if (chosen && variantMap[chosen]) {
          variantClasses.push(variantMap[chosen]);
        }
      }
    }

    return cn(base, ...variantClasses, className);
  };
}

export type VariantProps<T extends (...args: any) => any> = Omit<
  NonNullable<Parameters<T>[0]>,
  'className'
>;
