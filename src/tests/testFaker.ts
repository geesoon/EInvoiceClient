import { randomUUID } from "node:crypto";

export const faker = {
  string: { uuid: randomUUID },
  number: { int: () => Math.floor(Math.random() * 1_000_000) },
  date: {
    past: () => new Date(Date.now() - Math.random() * 365 * 24 * 60 * 60 * 1000),
    future: () => new Date(Date.now() + Math.random() * 365 * 24 * 60 * 60 * 1000),
    anytime: () => new Date(Date.now() - (Math.random() - 0.5) * 2 * 365 * 24 * 60 * 60 * 1000),
  },
  datatype: { boolean: () => Math.random() >= 0.5 },
  helpers: {
    enumValue<T extends object>(enumeration: T): Extract<T[keyof T], string | number> {
      const values = Object.values(enumeration).filter((value): value is string | number =>
        typeof value === "number" || (typeof value === "string" && Number.isNaN(Number(value))),
      );
      if (values.length === 0) throw new Error("Cannot select from an empty enum");
      return values[Math.floor(Math.random() * values.length)] as Extract<T[keyof T], string | number>;
    },
  },
};
