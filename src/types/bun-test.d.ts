/**
 * Minimal ambient types for Bun's built-in test runner so `bun test` files
 * typecheck under `tsc` without adding @types/bun as a dependency.
 */
declare module "bun:test" {
  type Fn = () => void | Promise<void>;
  export function test(name: string, fn: Fn): void;
  export function it(name: string, fn: Fn): void;
  export function describe(name: string, fn: () => void): void;
  export function beforeAll(fn: Fn): void;
  export function afterAll(fn: Fn): void;
  export function beforeEach(fn: Fn): void;
  export function afterEach(fn: Fn): void;
  export function expect(actual: unknown): {
    toBe(expected: unknown): void;
    toEqual(expected: unknown): void;
    toBeNull(): void;
    toBeTruthy(): void;
    toBeFalsy(): void;
    toBeGreaterThan(expected: number | bigint): void;
    toBeGreaterThanOrEqual(expected: number | bigint): void;
    toBeLessThan(expected: number | bigint): void;
    toBeLessThanOrEqual(expected: number | bigint): void;
    toHaveLength(expected: number): void;
    toThrow(expected?: string | RegExp): void;
    not: {
      toBe(expected: unknown): void;
      toThrow(expected?: string | RegExp): void;
    };
  };
}
